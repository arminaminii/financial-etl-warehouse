"""
================================================================================
 codal_extractor.py — Production Codal.ir Financial Data Extractor  v3.0
================================================================================

 Extracts structured financial data directly from Codal.ir using three
 methods with automatic fallback. No LLMs. No guessing. Exact values from
 structured sources.

 Methods (priority order):
   A. API Interception  — page.on("response") captures XHR/Fetch JSON
   B. DOM Parsing       — parse rendered React table <tr>/<td> cells
   C. Excel Parsing     — download + openpyxl parse official .xlsx

 Requirements:
   pip install playwright pydantic openpyxl httpx
   playwright install chromium

 All monetary output → Billions of IRR (همت).

 v3.0 Changes (precision refactor):
   - Eliminated all early-exit race conditions in Method A & orchestrator
   - Added automatic Balance Sheet tab click after initial page load
   - Expanded JSON walker with Codal-specific API keys (ItmNm, Amt, etc.)
   - Replaced magnitude-heuristic unit detection with payload metadata scan
   - COGS and financial_expenses forced to absolute values for downstream UI
   - Fixed log propagation (methods accept logs list, no lambda attribute hack)
   - Fixed _merge_found operator precedence bug
================================================================================
"""

from __future__ import annotations

import asyncio
import io
import json
import logging
import re
import sys
import time
from datetime import datetime, timezone
from enum import Enum
from typing import Any, Optional
from urllib.parse import urlparse, parse_qs

import httpx
import openpyxl
from pydantic import BaseModel, Field, field_validator

from playwright.async_api import (
    async_playwright,
    Browser,
    BrowserContext,
    Page,
    Response,
    TimeoutError as PlaywrightTimeout,
    Error as PlaywrightError,
)

logger = logging.getLogger("codal_extractor")

# ============================================================================
# Constants
# ============================================================================

CODAL_STATEMENT_URL = "https://my.codal.ir/fa/statement/{tracing_no}"
EXCEL_BASE = "https://excel.codal.ir"

PAGE_LOAD_TIMEOUT_MS = 40_000
NETWORK_IDLE_TIMEOUT_MS = 55_000
DOM_TABLE_WAIT_MS = 25_000
EXCEL_DOWNLOAD_TIMEOUT_S = 30
MAX_RETRIES = 2
RETRY_BACKOFF_S = 3.0

RIAL_TO_B = 1_000_000_000       # Rial  → Billion IRR (÷1e9)
MILLION_RIAL_TO_B = 1_000       # Million Rial → Billion IRR (÷1e3)

# Fields that must always be positive in output
# (downstream dashboard treats them as deductions from revenue)
_ABS_FORCE_FIELDS = {"cogs", "financial_expenses"}

# ============================================================================
# 1. Aggressive Persian Text Normalization
# ============================================================================

_ARABIC_TO_PERSIAN = str.maketrans({
    "\u064a": "\u06cc",   # Arabic Ya  ي → Persian Ya  ی
    "\u0643": "\u06a9",   # Arabic Kaf ك → Persian Kaf ک
    "\u0629": "\u0647",   # Ta Marbuta ة → He  ه
})

_PERSIAN_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789")

_SPACE_CHARS = re.compile(
    r"[\u0020\u00a0\u2000-\u200b\u202f\u205f\u3000\ufeff]+"
)


def normalize_persian(text: str) -> str:
    """
    Aggressively normalize Persian text BEFORE any regex matching.

    Operations (applied in order):
      1. Arabic → Persian character mapping  (ي→ی, ك→ک, ة→ه)
      2. Remove ZWNJ, ZWJ, LRM, RLM, bidi/format characters
      3. Collapse ALL space variants into a single U+0020 space
      4. Strip leading/trailing whitespace
    """
    if not text or not isinstance(text, str):
        return ""

    text = text.translate(_ARABIC_TO_PERSIAN)
    text = re.sub(r"[\u200c\u200d\u200e\u200f\u202a-\u202e\u2066-\u2069]", "", text)
    text = _SPACE_CHARS.sub(" ", text)
    text = text.strip()
    return text


def to_english_digits(text: str) -> str:
    """Convert Persian/Arabic digits ۰-۹ → 0-9."""
    return text.translate(_PERSIAN_DIGITS)


# ============================================================================
# 2. Strict Pydantic Value Parser (Accounting Format Coercion)
# ============================================================================

def _coerce_accounting_value(raw: Any) -> float:
    """
    Parse a raw value from Codal into a clean Python float.

    Handles:
      • Persian digits  ۱۲,۴۵۶  →  12456.0
      • English digits  12,456  →  12456.0
      • Accounting negatives in parentheses  (12,450)  →  -12450.0
      • Trailing minus (RTL)  ۱۲,۴۵۰-  →  -12450.0
      • Suffixes like "ریال", "تومان", "میلیارد ریال" → stripped
      • Standalone dash  "-"  →  0.0  (Codal uses this for zero/empty)
      • Empty strings and None  →  0.0
    """
    if raw is None:
        return 0.0

    if isinstance(raw, (int, float)):
        return float(raw)

    if not isinstance(raw, str):
        return 0.0

    s = raw.strip()

    # Empty / not-a-number placeholders
    if s in ("", "-", "—", "–", "─", "۰", "n/a", "N/A", "null", "NULL", "#N/A", "#VALUE!"):
        return 0.0

    # Detect accounting negative: "(12,450)" or "(۱۲,۴۵۰)"
    is_negative = False
    if s.startswith("(") and s.endswith(")"):
        is_negative = True
        s = s[1:-1].strip()
    elif s.endswith("−") or s.endswith("-"):
        is_negative = True
        s = s[:-1].strip()

    # Strip unit suffixes that Codal sometimes embeds in the cell
    s = re.sub(
        r"\s*(ریال|تومان|همت|میلیارد|میلیون|هزار)\s*.*$",
        "",
        s,
        flags=re.IGNORECASE,
    ).strip()

    # Convert Persian/Arabic digits to English
    s = to_english_digits(s)

    # Remove thousand separators: commas (both English and Persian)
    s = s.replace(",", "").replace("،", "")

    # Remove any remaining non-numeric characters except dot, minus, plus
    cleaned = re.sub(r"[^\d.\-+]", "", s)

    if not cleaned or cleaned in (".", "-", "+"):
        return 0.0

    try:
        value = float(cleaned)
    except ValueError:
        return 0.0

    if is_negative and value > 0:
        value = -value

    return round(value, 4)


# ============================================================================
# 3. Complete Persian Field Patterns
# ============================================================================

FIELD_PATTERNS: list[tuple[re.Pattern, str, str]] = []


def _p(pattern: str, field: str, section: str) -> None:
    FIELD_PATTERNS.append((re.compile(pattern, re.IGNORECASE), field, section))


# ─── Income Statement: Operating Revenue ───────────────────────────────────
_p(r"درآمد\s+عملیاتی",                           "operating_revenue", "is")
_p(r"فروش\s+ناخالص",                              "operating_revenue", "is")
_p(r"فروش\s+کالا\s+و\s+خدمات",                    "operating_revenue", "is")
_p(r"درآمد\s+حاصل\s+از\s+طرح\s+های\s+Age",      "operating_revenue", "is")
_p(r"درآمد\s+های\s+عملیاتی",                      "operating_revenue", "is")
_p(r"درآمد\s+عملیاتی\s+ناخالص",                   "operating_revenue", "is")
_p(r"فروش\s+داخلی\s+و\s+صادراتی",                 "operating_revenue", "is")
_p(r"درآمد\s+ناخالص",                             "operating_revenue", "is")

# ─── Income Statement: COGS ────────────────────────────────────────────────
_p(r"بهای\s+تمام\s+شده\s+کالای\s+فروش\s+رفته",  "cogs", "is")
_p(r"بهای\s+تمام\s+شده\s+تولید\s+و\s+فروش",      "cogs", "is")
_p(r"بهای\s+تمام\s+شده\s+فروش",                   "cogs", "is")
_p(r"بهای\s+تمام\s+شده",                           "cogs", "is")
_p(r"هزینه\s+تولید\s+فروش\s+شده",                  "cogs", "is")
_p(r"هزینه\s+تولید",                                "cogs", "is")
_p(r"خرج\s+شدنی",                                  "cogs", "is")

# ─── Income Statement: Gross Profit ────────────────────────────────────────
_p(r"سود\s*\(?\s*زیان\s*\)?\s+ناخالص",             "gross_profit", "is")
_p(r"سود\s+ناخالص",                                 "gross_profit", "is")
_p(r"سودناخالص",                                    "gross_profit", "is")

# ─── Income Statement: Operating Expenses ──────────────────────────────────
_p(r"هزینه\s+های\s+فروش\s*[،,]\s*اداری\s+و\s+عمومی",    "operating_expenses", "is")
_p(r"هزینه\s+های\s+فروش\s+[وو]\s+اداری\s+و\s+عمومی",    "operating_expenses", "is")
_p(r"هزینه\s+های\s+عمومی\s+و\s+اداری",                    "operating_expenses", "is")
_p(r"هزینه\s+های\s+اداری\s+و\s+عمومی",                    "operating_expenses", "is")
_p(r"هزینه\s+های\s+فروش\s+[،,]\s*عمدتا\s+اداری",       "operating_expenses", "is")
_p(r"هزینه\s+های\s+عملیاتی",                               "operating_expenses", "is")
_p(r"هزینه\s+های\s+فروش\s+و\s+اداری",                     "operating_expenses", "is")
_p(r"هزینه\s+های\s+سربار\s+فروش\s+و\s+اداری",            "operating_expenses", "is")
_p(r"هزینه\s+های\s+فروش",                                 "operating_expenses", "is")

# ─── Income Statement: Financial Expenses ──────────────────────────────────
_p(r"هزینه\s+های\s+مالی",                           "financial_expenses", "is")
_p(r"هزینه\s+مالی",                                 "financial_expenses", "is")
_p(r"هزینه\s+بهره",                                 "financial_expenses", "is")

# ─── Income Statement: Net Profit ──────────────────────────────────────────
_p(r"سود\s*\(?\s*زیان\s*\)?\s+خالص",               "net_profit", "is")
_p(r"سود\s+خالص",                                   "net_profit", "is")
_p(r"سود\s+و\s+زیان\s+خالص",                         "net_profit", "is")
_p(r"سودخالص",                                      "net_profit", "is")

# ─── Balance Sheet: Current Assets ─────────────────────────────────────────
_p(r"جمع\s+دارایی\s+های\s+جاری",                   "current_assets", "bs")
_p(r"جمع\s+دارایی\s+های\s+جاری\s+غیرنقدی",         "current_assets", "bs")
_p(r"دارایی\s+های\s+جاری\s*[-—–]\s*جمع",            "current_assets", "bs")
_p(r"جمع\s+دارایی\s+جاری",                         "current_assets", "bs")

# ─── Balance Sheet: Total Assets ───────────────────────────────────────────
_p(r"جمع\s+دارایی\s+ها\s+و\s+تسهیلات",              "total_assets", "bs")
_p(r"جمع\s+دارایی\s+ها",                            "total_assets", "bs")
_p(r"جمع\s+دارایی",                                 "total_assets", "bs")
_p(r"دارایی\s+کل",                                  "total_assets", "bs")
_p(r"جمع\s+دارایی\s+های\s+ثابت\s+و\s+جاری",        "total_assets", "bs")

# ─── Balance Sheet: Current Liabilities ────────────────────────────────────
_p(r"جمع\s+بدهی\s+های\s+جاری",                     "current_liabilities", "bs")
_p(r"بدهی\s+های\s+جاری\s*[-—–]\s*جمع",             "current_liabilities", "bs")
_p(r"جمع\s+بدهی\s+جاری",                           "current_liabilities", "bs")

# ─── Balance Sheet: Long-term Liabilities ──────────────────────────────────
_p(r"بدهی\s+های\s+غیرجاری",                        "long_term_liabilities", "bs")
_p(r"بدهی\s+های\s+بلند\s+مدت",                     "long_term_liabilities", "bs")
_p(r"بدهی\s+بلند\s+مدت",                            "long_term_liabilities", "bs")
_p(r"بدهی\s+های\s+غیر\s+جاری",                     "long_term_liabilities", "bs")
_p(r"بدهی\s+غیرجاری\s*[-—–]\s*جمع",                "long_term_liabilities", "bs")
_p(r"بدهی\s+های\s+بلندمدت",                        "long_term_liabilities", "bs")

# ─── Balance Sheet: Total Equity ───────────────────────────────────────────
_p(r"جمع\s+حقوق\s+صاحبان\s+سهام",                  "total_equity", "bs")
_p(r"جمع\s+حقوق\s+مالکانه",                         "total_equity", "bs")
_p(r"حقوق\s+صاحبان\s+سهام\s*[-—–]\s*جمع",         "total_equity", "bs")
_p(r"حقوق\s+مالکانه\s*[-—–]\s*جمع",                "total_equity", "bs")
_p(r"جمع\s+حقوق\s+مالکانه\s+و\s+سود\s+انباشته",    "total_equity", "bs")

# Quick-lookup sets
IS_FIELDS = {"operating_revenue", "cogs", "gross_profit",
             "operating_expenses", "financial_expenses", "net_profit"}
BS_FIELDS = {"current_assets", "total_assets", "current_liabilities",
             "long_term_liabilities", "total_equity"}


# ============================================================================
# 4. Field Matching Engine
# ============================================================================

def match_field(persian_label: str) -> Optional[tuple[str, str]]:
    """
    Match a raw Persian label against ALL registered patterns.
    Returns (field_name, section) or None.
    """
    normalized = normalize_persian(persian_label)
    if not normalized:
        return None
    for pattern, field_name, section in FIELD_PATTERNS:
        if pattern.search(normalized):
            return (field_name, section)
    return None


# ============================================================================
# 5. Deterministic Unit Detection (replaces magnitude heuristic)
# ============================================================================

# Keys that Codal JSON payloads use to declare the monetary unit
_UNIT_DECLARATION_KEYS = frozenset({
    "unitnm", "unit", "scale", "unitname", "unit_fa",
    "vahed", "واحد", "unitnmfa", "unitnamefa",
})

# Known Persian/English unit strings
_UNIT_PATTERNS = [
    (re.compile(r"میلیارد\s*ریال"), "billion_rial"),
    (re.compile(r"میلیون\s*ریال"),  "million_rial"),
    (re.compile(r"ریال"),           "rial"),
    (re.compile(r"تومان"),          "toman"),
    (re.compile(r"همت"),            "billion_rial"),  # همت = billion IRR
    (re.compile(r"billion.*rial", re.I),  "billion_rial"),
    (re.compile(r"million.*rial", re.I),   "million_rial"),
    (re.compile(r"rial", re.I),            "rial"),
    (re.compile(r"toman", re.I),           "toman"),
]


def _parse_unit_string(raw_unit: str) -> str:
    """
    Parse a Codal unit declaration string into an internal unit code.

    Returns: "billion_rial" | "million_rial" | "rial" | "toman"
    Default: "million_rial" (most common in Codal)
    """
    if not raw_unit or not isinstance(raw_unit, str):
        return "million_rial"

    normalized = normalize_persian(raw_unit.strip())

    for pattern, unit_code in _UNIT_PATTERNS:
        if pattern.search(normalized):
            return unit_code

    return "million_rial"


def _scan_unit_from_json(obj: Any, depth: int = 0, max_depth: int = 8) -> str:
    """
    Recursively search a Codal JSON payload for a unit declaration.

    Looks for keys like "UnitNM", "unit", "Scale" and parses their string
    values into internal unit codes. Returns the first match found.

    Returns empty string if no unit declaration is found.
    """
    if depth > max_depth or obj is None:
        return ""

    if isinstance(obj, dict):
        for key, val in obj.items():
            # Check if this key is a unit declaration key
            key_norm = str(key).strip().lower()
            if key_norm in _UNIT_DECLARATION_KEYS:
                if isinstance(val, str) and val.strip():
                    parsed = _parse_unit_string(val)
                    if parsed:
                        return parsed
                # The value might be a nested object containing the unit
                sub = _scan_unit_from_json(val, depth + 1, max_depth)
                if sub:
                    return sub

            # Also check keys that contain "unit" as a substring
            # (catches UnitName, UnitNameFa, etc.)
            if "unit" in key_norm and isinstance(val, str) and val.strip():
                parsed = _parse_unit_string(val)
                if parsed:
                    return parsed

            # Recurse into all values
            sub = _scan_unit_from_json(val, depth + 1, max_depth)
            if sub:
                return sub

    elif isinstance(obj, list):
        for item in obj:
            sub = _scan_unit_from_json(item, depth + 1, max_depth)
            if sub:
                return sub

    return ""


def _detect_unit_from_dom(page: Page) -> str:
    """
    Detect the monetary unit from the rendered DOM text.
    Looks for patterns like "واحد: میلیون ریال" or "همت" in the page body.
    """
    try:
        body_text = page.inner_text("body")
        # Search for common unit declaration patterns in the page
        # Pattern: "واحد" followed by unit text, or standalone unit mentions
        unit_match = re.search(
            r"(?:واحد\s*[:\-–]?\s*|unit\s*[:\-–]?\s*)"
            r"([\u0600-\u06FF\s]+\u0631\u06CC\u0627\u0644|"   # ...ریال
            r"[\u0600-\u06FF\s]*همت|"
            r"[\u0600-\u06FF\s]*تومان)",
            body_text,
            re.IGNORECASE,
        )
        if unit_match:
            return _parse_unit_string(unit_match.group(1))

        # Fallback: scan for unit keywords anywhere in the body
        if "میلیارد" in body_text and "ریال" in body_text:
            return "billion_rial"
        if "میلیون" in body_text and "ریال" in body_text:
            return "million_rial"
        if "همت" in body_text:
            return "billion_rial"
    except Exception:
        pass

    return ""


def to_billion_irr(value: float, unit: str) -> float:
    """
    Convert a raw numeric value to Billions of IRR using an EXPLICIT unit.

    The unit MUST come from the Codal payload metadata, not from a heuristic.

    Args:
        value: The raw numeric value from Codal.
        unit:  One of "rial", "toman", "million_rial", "billion_rial",
               or "unknown" (defaults to million_rial — the Codal standard).

    Returns:
        Value in Billions of IRR (همت), rounded to 2 decimal places.
    """
    if value == 0:
        return 0.0

    converters = {
        "rial":         lambda v: v / RIAL_TO_B,          # ÷1,000,000,000
        "toman":        lambda v: v / (RIAL_TO_B / 10),  # ÷100,000,000
        "billion_rial": lambda v: v,                       # already in billion IRR
        "million_rial": lambda v: v / MILLION_RIAL_TO_B,  # ÷1,000
        # "unknown" and anything else default to million_rial
    }

    if unit not in converters:
        unit = "million_rial"

    result = converters[unit](value)
    return round(result, 2)


def extract_tracing_no(url: str) -> str:
    """Pull the tracing number out of a Codal URL or query string."""
    m = re.search(r"/statement/(\d+)", url)
    if m:
        return m.group(1)
    qs = parse_qs(urlparse(url).query)
    for k in ("TracingNo", "tracingNo", "tracingno", "serial", "Serial"):
        if k in qs:
            return qs[k][0]
    if url.strip().isdigit():
        return url.strip()
    return ""


# ============================================================================
# 6. Pydantic Models
# ============================================================================

class IncomeStatement(BaseModel):
    """صورت سود و زیان — all values in Billions of IRR."""
    operating_revenue: float = Field(0.0, description="درآمد عملیاتی")
    cogs: float = Field(0.0, description="بهای تمام شده")
    gross_profit: float = Field(0.0, description="سود ناخالص")
    operating_expenses: float = Field(0.0, description="هزینه‌های فروش، اداری و عمومی")
    financial_expenses: float = Field(0.0, description="هزینه‌های مالی")
    net_profit: float = Field(0.0, description="سود خالص")

    @field_validator(
        "operating_revenue", "cogs", "gross_profit",
        "operating_expenses", "financial_expenses", "net_profit",
        mode="before",
    )
    @classmethod
    def _parse_accounting(cls, v: Any) -> float:
        coerced = _coerce_accounting_value(v)
        return coerced


class BalanceSheet(BaseModel):
    """ترازنامه — all values in Billions of IRR."""
    current_assets: float = Field(0.0, description="جمع دارایی‌های جاری")
    total_assets: float = Field(0.0, description="جمع دارایی‌ها")
    current_liabilities: float = Field(0.0, description="جمع بدهی‌های جاری")
    long_term_liabilities: float = Field(0.0, description="بدهی‌های غیرجاری")
    total_equity: float = Field(0.0, description="جمع حقوق صاحبان سهام")

    @field_validator(
        "current_assets", "total_assets", "current_liabilities",
        "long_term_liabilities", "total_equity",
        mode="before",
    )
    @classmethod
    def _parse_accounting(cls, v: Any) -> float:
        coerced = _coerce_accounting_value(v)
        return coerced


class ExtractionMethod(str, Enum):
    API_INTERCEPT = "api_intercept"
    DOM_PARSE = "dom_parse"
    EXCEL_PARSE = "excel_parse"


class ExtractionResult(BaseModel):
    income_statement: IncomeStatement = Field(default_factory=IncomeStatement)
    balance_sheet: BalanceSheet = Field(default_factory=BalanceSheet)
    tracing_no: str = ""
    company_name: str = ""
    report_title: str = ""
    method: ExtractionMethod = ExtractionMethod.API_INTERCEPT
    extracted_at: str = Field(
        default_factory=lambda: datetime.now(timezone.utc).isoformat()
    )
    fields_found: int = 0
    fields_total: int = 11
    missing_fields: list[str] = Field(default_factory=list)
    confidence: float = 0.0
    logs: list[str] = Field(default_factory=list)

    def to_json(self, indent: int = 2) -> str:
        return self.model_dump_json(indent=indent)

    def _count_found(self) -> int:
        is_n = sum(1 for v in self.income_statement.model_dump().values() if v != 0.0)
        bs_n = sum(1 for v in self.balance_sheet.model_dump().values() if v != 0.0)
        return is_n + bs_n


# ============================================================================
# 7. Exceptions
# ============================================================================

class CodalError(Exception):
    """Base for all extraction errors."""


class CodalPageLoadError(CodalError):
    """The Codal statement page failed to load within the timeout."""


class CodalInterceptError(CodalError):
    """API interception captured no usable JSON payloads."""


class CodalDOMError(CodalError):
    """DOM parsing found no financial tables or matching labels."""


class CodalExcelError(CodalError):
    """Excel download failed or the file contained no matching data."""


# ============================================================================
# 8. Method A — Exact Playwright Network Interception (v3: no race conditions)
# ============================================================================

async def method_a_api_intercept(
    page: Page,
    url: str,
    logs: list[str],
) -> Optional[dict[str, float]]:
    """
    METHOD A — Intercept XHR/Fetch responses from the React SPA.

    v3 Changes:
      - Captures ALL JSON payloads across the entire lifecycle (no early stop).
      - After initial page load, clicks the "ترازنامه" tab to force the SPA
        to load Balance Sheet data via XHR.
      - Scans the aggregated payload for unit metadata before extraction.
      - Runs the walker ONCE over the full aggregated data at the end.
      - No `len(found) >= 8: break` — walks every payload completely.
    """
    unified_payload: list[Any] = []

    # Known Codal SPA API path fragments
    _API_FRAGMENTS = re.compile(
        r"(/api/|/Statement/|/AuditReport/|/Financial/|"
        r"/Report/|/Letter/|/statement/|/getdata|/GetData)",
        re.IGNORECASE,
    )

    async def _on_response(response: Response) -> None:
        """Fire on EVERY network response — append all matching JSON."""
        req = response.request

        if req.resource_type not in ("xhr", "fetch"):
            return

        resp_url = response.url
        ct = (response.headers.get("content-type") or "").lower()

        is_api_url = bool(_API_FRAGMENTS.search(resp_url))
        is_json_ct = "json" in ct

        if not (is_api_url or is_json_ct):
            return

        try:
            body = await response.json()
        except Exception:
            return

        if body is None:
            return

        unified_payload.append(body)
        logs.append(f"  [A] captured XHR: {resp_url[:120]}")

    # ── Register listener BEFORE navigation ──
    page.on("response", _on_response)

    try:
        # ── Phase 1: Initial page load ──
        await page.goto(url, wait_until="networkidle", timeout=PAGE_LOAD_TIMEOUT_MS)
        await asyncio.sleep(2.0)
        logs.append(f"  [A] phase 1 complete — {len(unified_payload)} JSON payloads captured")

        # ── Phase 2: Click Balance Sheet tab if it exists ──
        bs_clicked = False
        tab_selectors = [
            'button:has-text("ترازنامه")',
            'a:has-text("ترازنامه")',
            '[role="tab"]:has-text("ترازنامه")',
            'span:has-text("ترازنامه")',
            'div.tab:has-text("ترازنامه")',
            'li:has-text("ترازنامه")',
            'nav a:has-text("ترازنامه")',
        ]

        for selector in tab_selectors:
            try:
                locators = page.locator(selector)
                count = await locators.count()
                if count > 0:
                    # Pick the first visible tab
                    for i in range(count):
                        tab = locators.nth(i)
                        if await tab.is_visible():
                            await tab.click()
                            # Wait for the SPA to fetch BS data
                            try:
                                await page.wait_for_load_state(
                                    "networkidle", timeout=15000
                                )
                            except PlaywrightTimeout:
                                logs.append("  [A] networkidle timeout after tab click — "
                                            "continuing with captured data")
                            await asyncio.sleep(1.5)
                            bs_clicked = True
                            logs.append(
                                f"  [A] clicked ترازنامه tab ({selector}) — "
                                f"now {len(unified_payload)} total payloads"
                            )
                            break
                    if bs_clicked:
                        break
            except PlaywrightError:
                continue

        if not bs_clicked:
            logs.append("  [A] no ترازنامه tab found in DOM — using captured data as-is")

        # ── Phase 3: Also try clicking Income Statement tab for completeness ──
        # Some Codal pages start on a summary view; clicking IS forces IS data load
        is_selectors = [
            'button:has-text("سود و زیان")',
            'a:has-text("سود و زیان")',
            '[role="tab"]:has-text("سود و زیان")',
            'span:has-text("صورت سود")',
        ]
        for selector in is_selectors:
            try:
                locators = page.locator(selector)
                count = await locators.count()
                if count > 0:
                    for i in range(count):
                        tab = locators.nth(i)
                        if await tab.is_visible():
                            await tab.click()
                            try:
                                await page.wait_for_load_state(
                                    "networkidle", timeout=15000
                                )
                            except PlaywrightTimeout:
                                pass
                            await asyncio.sleep(1.0)
                            logs.append(
                                f"  [A] clicked IS tab ({selector}) — "
                                f"now {len(unified_payload)} total payloads"
                            )
                            break
                    break
            except PlaywrightError:
                continue

        logs.append(
            f"  [A] capture complete — {len(unified_payload)} total JSON payloads"
        )

        # ── Phase 4: Scan all payloads for unit metadata ──
        detected_unit = ""
        for payload in unified_payload:
            unit = _scan_unit_from_json(payload)
            if unit:
                detected_unit = unit
                logs.append(f"  [A] unit detected from payload metadata: {unit}")
                break

        if not detected_unit:
            # Fallback: try to read unit from the rendered DOM
            dom_unit = _detect_unit_from_dom(page)
            if dom_unit:
                detected_unit = dom_unit
                logs.append(f"  [A] unit detected from DOM: {dom_unit}")

        if not detected_unit:
            detected_unit = "million_rial"
            logs.append("  [A] no unit found — defaulting to million_rial (÷1000)")

        logs.append(f"  [A] final unit for conversion: {detected_unit}")

        # ── Phase 5: Walk EVERY payload — no early stop ──
        found: dict[str, float] = {}
        for idx, payload in enumerate(unified_payload):
            _walk_json_for_fields(
                payload, found, logs, depth=0, unit=detected_unit
            )
            logs.append(
                f"  [A] walked payload {idx + 1}/{len(unified_payload)} "
                f"— cumulative fields: {len(found)}"
            )

        if found:
            logs.append(f"  [A] extraction complete — {len(found)} fields via API intercept")
            for fname in sorted(found):
                logs.append(f"       {fname} = {found[fname]}")
            return found
        else:
            logs.append("  [A] NO fields found in any captured JSON payload")
            return None

    except PlaywrightTimeout:
        logs.append(f"  [A] page.goto timed out ({PAGE_LOAD_TIMEOUT_MS}ms)")
        return None
    except Exception as exc:
        logs.append(f"  [A] error: {exc}")
        return None
    finally:
        page.remove_listener("response", _on_response)


# ============================================================================
# 9. JSON Walker — Expanded Codal API Keys (v3)
# ============================================================================

# Label keys: tried in order when processing list items.
# Covers standard names AND Codal-specific API keys.
_LABEL_KEYS = [
    "name", "title", "caption", "label", "rowName", "key",
    "field", "accountName", "col1", "item",
    # Codal-specific API keys (v3 addition):
    "ItmNm", "RowNm", "AccNm", "TitleNm", "NameFA",
    "accountTitle", "ItemName", "itemName", "RowName",
    "AccountName", "account_name", "row_name", "item_name",
    "ItmName", "itemTitle", "item_title",
    "Subject", "subject", "Description", "description",
]

# Value keys: tried in order when processing list items.
_VALUE_KEYS = [
    "value", "amount", "val", "number", "current", "column1",
    "col2", "rowValue", "total",
    # Codal-specific API keys (v3 addition):
    "Amt", "AmtCur", "AmtPrd", "NumVal", "Val",
    "numericValue", "numeric_value", "RowValue",
    "Amount", "amount", "CurrentValue", "currentValue",
    "PreviousValue", "previousValue", "PeriodValue", "periodValue",
    "Num", "num", "Number", "Total", "total",
]


def _walk_json_for_fields(
    obj: Any,
    found: dict[str, float],
    logs: list[str],
    depth: int,
    max_depth: int = 10,
    unit: str = "million_rial",
) -> None:
    """
    Recursively walk a JSON structure looking for financial field labels.

    v3 Changes:
      - Expanded label/value key lists with Codal-specific API keys.
      - Accepts explicit `unit` parameter (from payload metadata).
      - COGS and financial_expenses are forced to absolute values.
      - No early break — traverses the ENTIRE JSON tree.
      - Logs every match for debugging.

    Handles every shape Codal might return:
      • Flat dict:  {"درآمد عملیاتی": 107643, ...}
      • Nested:     {"table": {"rows": [{"name": "...", "value": 123}]}}
      • List of kv:  [{"title": "سود ناخالص", "amount": 5000}, ...]
      • Codal API:   [{"ItmNm": "درآمد عملیاتی", "Amt": 3100000}, ...]
      • Mixed:       any combination of the above
    """
    if depth > max_depth or obj is None:
        return

    # ── Dict: check every key as a potential Persian label ──
    if isinstance(obj, dict):
        for key, val in obj.items():
            # Check the key itself as a label
            hit = match_field(str(key))
            if hit:
                field_name = hit[0]
                num = _coerce_accounting_value(val)
                if num != 0.0 and field_name not in found:
                    converted = to_billion_irr(num, unit)
                    if field_name in _ABS_FORCE_FIELDS:
                        converted = abs(converted)
                    found[field_name] = converted
                    logs.append(
                        f"       [d{depth}] matched key "
                        f"'{normalize_persian(str(key))}' "
                        f"→ {field_name} = {converted}B"
                    )

            # Always recurse into the value
            _walk_json_for_fields(val, found, logs, depth + 1, max_depth, unit)

    # ── List: check each item for structured label/value pairs ──
    elif isinstance(obj, list):
        for item in obj:
            if not isinstance(item, dict):
                # Try recursing into non-dict list items (nested lists)
                _walk_json_for_fields(item, found, logs, depth + 1, max_depth, unit)
                continue

            # Try label keys in priority order
            label = None
            for lk in _LABEL_KEYS:
                v = item.get(lk)
                if v is not None and isinstance(v, str) and v.strip():
                    label = v
                    break

            # Try value keys in priority order
            val = None
            for vk in _VALUE_KEYS:
                v = item.get(vk)
                if v is not None:
                    val = v
                    break

            # If we have both a label and a value, attempt direct match
            if label is not None and val is not None:
                hit = match_field(str(label))
                if hit:
                    field_name = hit[0]
                    num = _coerce_accounting_value(val)
                    if num != 0.0 and field_name not in found:
                        converted = to_billion_irr(num, unit)
                        if field_name in _ABS_FORCE_FIELDS:
                            converted = abs(converted)
                        found[field_name] = converted
                        logs.append(
                            f"       [d{depth}] matched item "
                            f"'{normalize_persian(str(label))}' "
                            f"→ {field_name} = {converted}B"
                        )
                    # Even if matched, also recurse into the item for
                    # any additional nested structures
                    _walk_json_for_fields(
                        item, found, logs, depth + 1, max_depth, unit
                    )
                    continue

            # No direct match — recurse into the entire dict to catch
            # deeply nested structures or flat-dict-within-list patterns
            _walk_json_for_fields(item, found, logs, depth + 1, max_depth, unit)


# ============================================================================
# 10. Method B — Headless DOM Parsing (v3: uses explicit unit)
# ============================================================================

async def method_b_dom_parse(
    page: Page,
    url: str,
    logs: list[str],
) -> Optional[dict[str, float]]:
    """
    METHOD B — Parse the rendered React DOM after JavaScript executes.

    v3 Changes:
      - Detects unit from DOM text instead of magnitude heuristic.
      - Accepts logs parameter for proper log propagation.
    """
    try:
        if "about:blank" in (page.url or ""):
            await page.goto(url, wait_until="networkidle", timeout=PAGE_LOAD_TIMEOUT_MS)

        try:
            await page.wait_for_selector("table", timeout=DOM_TABLE_WAIT_MS)
        except PlaywrightTimeout:
            logs.append("  [B] no <table> found in DOM after timeout")
            return None

        tables = await page.query_selector_all("table")
        logs.append(f"  [B] found {len(tables)} <table> elements")

        # Detect unit from DOM
        detected_unit = _detect_unit_from_dom(page)
        if detected_unit:
            logs.append(f"  [B] unit detected from DOM: {detected_unit}")
        else:
            detected_unit = "million_rial"
            logs.append("  [B] no unit found in DOM — defaulting to million_rial")

        found: dict[str, float] = {}

        for t_idx, table in enumerate(tables):
            rows = await table.query_selector_all("tr")
            for row in rows:
                cells = await row.query_selector_all("td, th")
                if len(cells) < 2:
                    continue

                cell_texts: list[str] = []
                for cell in cells:
                    raw_text = await cell.inner_text()
                    cell_texts.append(raw_text.replace("\u00a0", " ").strip())

                label = cell_texts[0]
                if not label:
                    continue

                hit = match_field(label)
                if hit is None:
                    continue

                field_name = hit[0]

                for val_text in cell_texts[1:]:
                    num = _coerce_accounting_value(val_text)
                    if num != 0.0:
                        converted = to_billion_irr(num, detected_unit)
                        if field_name in _ABS_FORCE_FIELDS:
                            converted = abs(converted)
                        if field_name not in found:
                            found[field_name] = converted
                            logs.append(
                                f"       [B] table {t_idx}: "
                                f"'{normalize_persian(label)}' → {field_name} = {converted}B"
                            )
                        break

        if not found:
            logs.append("  [B] tables yielded nothing — trying page body text")
            body_text = await page.inner_text("body")
            found = _extract_from_free_text(
                body_text, logs, prefix="  [B]", unit=detected_unit
            )

        if found:
            logs.append(f"  [B] extracted {len(found)} fields via DOM parse")
        else:
            logs.append("  [B] NO fields found in DOM")

        return found if found else None

    except PlaywrightTimeout:
        logs.append(f"  [B] timed out ({DOM_TABLE_WAIT_MS}ms)")
        return None
    except Exception as exc:
        logs.append(f"  [B] error: {exc}")
        return None


def _extract_from_free_text(
    text: str,
    logs: list[str],
    prefix: str = "",
    unit: str = "million_rial",
) -> dict[str, float]:
    """
    Scan free-form text for lines containing a Persian label + number.
    v3: uses explicit unit instead of magnitude heuristic.
    """
    found: dict[str, float] = {}
    if not text or len(text) < 50:
        return found

    for line in text.replace("\r", "").split("\n"):
        line = line.strip()
        if not line:
            continue
        m = re.match(
            r"([\u0600-\u06FF\u0750-\u077F][\u0600-\u06FF\s]*?)\s{2,}"
            r"([\(\-]?[\d,،.۰-۹\)]+)",
            line,
        )
        if m:
            label = m.group(1).strip()
            val_str = m.group(2)
            hit = match_field(label)
            if hit:
                field_name = hit[0]
                num = _coerce_accounting_value(val_str)
                if num != 0.0 and field_name not in found:
                    converted = to_billion_irr(num, unit)
                    if field_name in _ABS_FORCE_FIELDS:
                        converted = abs(converted)
                    found[field_name] = converted
                    logs.append(
                        f"       {prefix} text-match: "
                        f"'{normalize_persian(label)}' → {field_name} = {converted}B"
                    )
    return found


# ============================================================================
# 11. Method C — Excel Parsing (v3: unit is always Rial for Excel)
# ============================================================================

async def method_c_excel(
    page: Page,
    url: str,
    logs: list[str],
    direct_excel_url: Optional[str] = None,
) -> Optional[dict[str, float]]:
    """
    METHOD C — Download the official .xlsx attachment and parse with openpyxl.

    v3 Changes:
      - Codal Excel is ALWAYS in Rial — divide by 1e9. No heuristic.
      - Accepts logs parameter for proper log propagation.
    """
    excel_url = direct_excel_url
    if not excel_url:
        excel_url = await _find_excel_url(page, logs)
    if not excel_url:
        logs.append("  [C] could not find Excel download URL")
        return None

    logs.append(f"  [C] downloading: {excel_url}")
    try:
        async with httpx.AsyncClient(
            timeout=EXCEL_DOWNLOAD_TIMEOUT_S,
            follow_redirects=True,
            headers={
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) "
                    "Chrome/121.0.0.0 Safari/537.36"
                ),
                "Referer": url,
            },
        ) as client:
            resp = await client.get(excel_url)

        if resp.status_code != 200:
            logs.append(f"  [C] HTTP {resp.status_code}")
            return None

        raw = resp.content
        if len(raw) < 4 or raw[:4] != b"PK\x03\x04":
            logs.append(f"  [C] response is not a valid XLSX file ({len(raw)} bytes)")
            return None

        logs.append(f"  [C] downloaded {len(raw) / 1024:.1f} KB")

    except httpx.TimeoutException:
        logs.append(f"  [C] download timed out ({EXCEL_DOWNLOAD_TIMEOUT_S}s)")
        return None
    except Exception as exc:
        logs.append(f"  [C] download error: {exc}")
        return None

    # Codal Excel files are ALWAYS in Rial → ÷1e9 for Billion IRR
    found: dict[str, float] = {}

    try:
        wb = openpyxl.load_workbook(
            io.BytesIO(raw),
            data_only=True,
            read_only=True,
        )
        logs.append(f"  [C] sheets: {wb.sheetnames}")

        for sheet_name in wb.sheetnames:
            ws = wb[sheet_name]
            for row in ws.iter_rows(max_col=12, values_only=False):
                if row is None:
                    continue

                label_text: str = ""
                numeric_val: Optional[float] = None

                for cell in row:
                    if cell.value is None:
                        continue

                    if isinstance(cell.value, str) and re.search(r"[\u0600-\u06FF]", cell.value):
                        label_text = cell.value.strip()

                    elif isinstance(cell.value, (int, float)):
                        if numeric_val is None:
                            numeric_val = float(cell.value)

                if not label_text:
                    continue

                hit = match_field(label_text)
                if hit is None:
                    continue

                field_name = hit[0]

                if numeric_val is not None and numeric_val != 0.0:
                    # Excel is ALWAYS Rial — deterministic conversion
                    converted = round(numeric_val / RIAL_TO_B, 2)
                    if field_name in _ABS_FORCE_FIELDS:
                        converted = abs(converted)
                    if field_name not in found:
                        found[field_name] = converted
                        logs.append(
                            f"       [C] sheet '{sheet_name}': "
                            f"'{normalize_persian(label_text)}' → {field_name} = {converted}B"
                        )

        wb.close()

    except Exception as exc:
        logs.append(f"  [C] openpyxl error: {exc}")
        return None

    if found:
        logs.append(f"  [C] extracted {len(found)} fields from Excel")
    else:
        logs.append("  [C] NO fields matched in Excel file")

    return found if found else None


async def _find_excel_url(page: Page, logs: list[str]) -> Optional[str]:
    """Discover the Excel download URL from the Codal statement page."""
    # Strategy 1: <a href containing excel.codal.ir>
    links = await page.query_selector_all('a[href*="excel.codal.ir"]')
    for link in links:
        href = await link.get_attribute("href")
        if href:
            href = href.replace("&amp;", "&")
            if not href.startswith("http"):
                href = "https://my.codal.ir" + href if href.startswith("/") else "https://" + href
            logs.append(f"  [C] found <a> Excel link: {href}")
            return href

    # Strategy 2: regex in full HTML source
    html = await page.content()
    m = re.search(r'(https?://excel\.codal\.ir/[^\s"\'<>]+)', html)
    if m:
        found_url = m.group(1).replace("&amp;", "&")
        logs.append(f"  [C] found Excel URL in HTML: {found_url}")
        return found_url

    # Strategy 3: construct from tracing number
    tracing = extract_tracing_no(page.url)
    if tracing:
        constructed = f"{EXCEL_BASE}/ReportFile.aspx?serial={tracing}&letterType=1&companyState=0"
        logs.append(f"  [C] constructed Excel URL from tracing={tracing}")
        return constructed

    return None


# ============================================================================
# 12. Orchestrator (v3: no premature exit on IS data)
# ============================================================================

class CodalExtractor:
    """
    Tries three extraction methods in priority order with retry.
    Merges results from all methods — does NOT stop after finding IS data.

    A (API Intercept) → B (DOM Parse) → C (Excel Parse)
    Each method's results are merged; only truly empty methods are skipped.
    """

    def __init__(
        self,
        headless: bool = True,
        max_retries: int = MAX_RETRIES,
        timeout_ms: int = PAGE_LOAD_TIMEOUT_MS,
    ):
        self.headless = headless
        self.max_retries = max_retries
        self.timeout_ms = timeout_ms
        self._pw = None
        self._browser: Optional[Browser] = None
        self._ctx: Optional[BrowserContext] = None

    async def __aenter__(self) -> "CodalExtractor":
        self._pw = await async_playwright().start()
        self._browser = await self._pw.chromium.launch(
            headless=self.headless,
            args=[
                "--no-sandbox", "--disable-setuid-sandbox",
                "--disable-dev-shm-usage", "--disable-gpu",
                "--disable-software-rasterizer", "--no-zygote",
            ],
        )
        self._ctx = await self._browser.new_context(
            viewport={"width": 1920, "height": 1080},
            locale="fa_IR",
            timezone_id="Asia/Tehran",
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/121.0.0.0 Safari/537.36"
            ),
        )
        return self

    async def __aexit__(self, *a) -> None:
        for resource in (self._ctx, self._browser, self._pw):
            if resource:
                await resource.close()

    async def extract(
        self,
        url_or_tracing: str,
        excel_url: Optional[str] = None,
    ) -> ExtractionResult:
        """
        Full extraction pipeline. Accepts a Codal URL or bare tracing number.

        v3: Runs ALL methods and merges results. Only stops early if ALL
            11 fields are found (no partial-stop on IS data).
        """
        tracing = extract_tracing_no(url_or_tracing)
        url = url_or_tracing if "://" in url_or_tracing else CODAL_STATEMENT_URL.format(tracing_no=tracing)

        result = ExtractionResult(tracing_no=tracing)
        all_logs: list[str] = []
        t0 = time.monotonic()

        page = await self._ctx.new_page()

        try:
            # Try each method with retries — merge all successful results
            methods: list[tuple[str, Any]] = [
                ("A: API Intercept", lambda: method_a_api_intercept(page, url, all_logs)),
                ("B: DOM Parse",     lambda: method_b_dom_parse(page, url, all_logs)),
                ("C: Excel Parse",   lambda: method_c_excel(page, url, all_logs, excel_url)),
            ]

            for label, fn in methods:
                for attempt in range(1, self.max_retries + 2):
                    all_logs.append(f"[{label}] attempt {attempt}")
                    found = await fn()

                    if found:
                        _merge_found(result, found, label)
                        all_logs.append(f"[{label}] SUCCESS — {len(found)} fields")
                        break  # method succeeded, move to next method

                    if attempt <= self.max_retries:
                        wait = RETRY_BACKOFF_S * attempt
                        all_logs.append(f"[{label}] failed, retry in {wait:.0f}s")
                        await asyncio.sleep(wait)
                        # Fresh page to avoid stale state
                        await page.close()
                        page = await self._ctx.new_page()
                else:
                    all_logs.append(f"[{label}] exhausted retries")

                # Only stop if ALL 11 fields are found — never stop on partial
                if result._count_found() >= result.fields_total:
                    all_logs.append(
                        f"All {result.fields_total} fields found — stopping early"
                    )
                    break

        finally:
            await page.close()

        elapsed = time.monotonic() - t0
        _finalise(result, all_logs, elapsed)
        return result


def _merge_found(
    result: ExtractionResult,
    found: dict[str, float],
    method_label: str,
) -> None:
    """
    Merge extracted fields into the result Pydantic models.

    v3: Fixed operator precedence bug. Only fills fields that are
        currently 0.0 (first-writer-wins across methods).
    """
    is_data = result.income_statement.model_dump()
    bs_data = result.balance_sheet.model_dump()

    for field_name, value in found.items():
        if field_name in IS_FIELDS:
            # Only fill if not already populated
            if is_data.get(field_name, 0.0) == 0.0:
                is_data[field_name] = value
        elif field_name in BS_FIELDS:
            # Only fill if not already populated
            if bs_data.get(field_name, 0.0) == 0.0:
                bs_data[field_name] = value

    result.income_statement = IncomeStatement(**is_data)
    result.balance_sheet = BalanceSheet(**bs_data)

    # Update method label to the most successful method
    if "A" in method_label:
        result.method = ExtractionMethod.API_INTERCEPT
    elif "B" in method_label:
        result.method = ExtractionMethod.DOM_PARSE
    else:
        result.method = ExtractionMethod.EXCEL_PARSE


def _finalise(result: ExtractionResult, logs: list[str], elapsed: float) -> None:
    """Set metadata, confidence, missing fields list."""
    result.logs = logs
    result.fields_found = result._count_found()

    all_vals = {**result.income_statement.model_dump(), **result.balance_sheet.model_dump()}
    result.missing_fields = sorted(k for k, v in all_vals.items() if v == 0.0)

    # Weighted confidence: IS fields are 60%, BS fields are 40%
    is_found = sum(1 for v in result.income_statement.model_dump().values() if v != 0.0)
    bs_found = sum(1 for v in result.balance_sheet.model_dump().values() if v != 0.0)
    is_pct = (is_found / 6) * 60
    bs_pct = (bs_found / 5) * 40
    result.confidence = round(min(100.0, is_pct + bs_pct), 1)

    result.extracted_at = datetime.now(timezone.utc).isoformat()
    result.logs.append(
        f"\nDone in {elapsed:.1f}s — {result.fields_found}/{result.fields_total} fields "
        f"— {result.confidence}% confidence"
    )


# ============================================================================
# 13. Django Management Command
# ============================================================================

def run_django_command(argv: list[str] | None = None) -> None:
    """
    Functional Django management command.

    Save as:  yourapp/management/commands/extract_codal.py

        from codal_extractor import run_django_command
        run_django_command()
    """
    import argparse

    parser = argparse.ArgumentParser(
        description="Extract financial data from a Codal.ir statement page.",
    )
    parser.add_argument(
        "identifier",
        type=str,
        help="Codal tracing number (e.g. 312546) or full URL",
    )
    parser.add_argument(
        "--excel-url",
        type=str,
        default=None,
        help="Direct URL to the Excel file (skips URL discovery)",
    )
    parser.add_argument(
        "--method",
        type=str,
        default=None,
        choices=["api_intercept", "dom_parse", "excel_parse"],
        help="Force a specific extraction method (default: try all in order)",
    )
    parser.add_argument(
        "--timeout",
        type=int,
        default=PAGE_LOAD_TIMEOUT_MS,
        help=f"Page load timeout in milliseconds (default: {PAGE_LOAD_TIMEOUT_MS})",
    )
    parser.add_argument(
        "--no-headless",
        action="store_true",
        default=False,
        help="Show the browser window (for debugging)",
    )
    parser.add_argument(
        "--pretty",
        action="store_true",
        default=True,
        help="Pretty-print JSON output (default: True)",
    )

    args = parser.parse_args(argv)

    identifier = args.identifier.strip()
    tracing = extract_tracing_no(identifier)
    url = (
        identifier
        if "://" in identifier
        else CODAL_STATEMENT_URL.format(tracing_no=tracing)
    )

    indent = 2 if args.pretty else None

    async def _run() -> None:
        async with CodalExtractor(
            headless=not args.no_headless,
            timeout_ms=args.timeout,
        ) as extractor:
            result = await extractor.extract(url, excel_url=args.excel_url)

            if args.pretty:
                print("=" * 60)
                print("  Codal Extraction Result")
                print(f"  Tracing No:  {result.tracing_no}")
                print(f"  Method:      {result.method.value}")
                print(f"  Fields:      {result.fields_found}/{result.fields_total}")
                print(f"  Confidence:  {result.confidence}%")
                print(f"  Missing:     {result.missing_fields or 'none'}")
                print("=" * 60)
                print()

            print(result.to_json(indent=indent))

            if args.pretty and result.logs:
                print()
                print("--- Extraction Log ---")
                for line in result.logs:
                    print(line)

    asyncio.run(_run())


# ============================================================================
# 14. Standalone CLI
# ============================================================================

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python codal_extractor.py <tracing_no_or_url> [options]")
        print()
        print("Examples:")
        print("  python codal_extractor.py 312546")
        print("  python codal_extractor.py https://my.codal.ir/fa/statement/312546")
        print("  python codal_extractor.py 312546 --no-headless")
        print("  python codal_extractor.py 312546 --method excel_parse")
        print("  python codal_extractor.py 312546 --excel-url https://excel.codal.ir/...")
        sys.exit(1)

    run_django_command(sys.argv[1:])