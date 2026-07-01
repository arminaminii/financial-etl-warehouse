// ═══════════════════════════════════════════════════════════════
// ETL Engine — Extract Phase
// Crawls codal.ir search API and stages raw reports
// ═══════════════════════════════════════════════════════════════

import { CodalRawReport, EtlStepLog } from './types';
import { POPULAR_SYMBOLS } from '@/lib/popular-symbols';
import { db } from '@/lib/db';

/** Codal search API base URL */
const CODAL_SEARCH_URL = 'https://search.codal.ir/api/search/v2/q';

/** Request headers to mimic a real browser accessing Codal */
const CODAL_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  Accept: 'application/xml, text/xml, */*',
  Referer: 'https://search.codal.ir/',
  'Accept-Language': 'fa-IR,fa;q=0.9,en-US;q=0.8,en;q=0.7',
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// XML Parsing Helpers
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Extract the text content of an XML tag from a string block.
 * Uses regex instead of an XML parser for simplicity and performance.
 *
 * @param block - The XML string to search within
 * @param tag - The tag name to extract (without angle brackets)
 * @returns The inner text of the tag, or empty string if not found
 */
export function extractTag(block: string, tag: string): string {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = block.match(regex);
  if (!match || !match[1]) return '';
  // Decode XML entities
  return match[1]
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .trim();
}

/**
 * Parse the total count from Codal search API XML response.
 *
 * @param xml - The raw XML response string
 * @returns The total number of matching reports, or 0
 */
function extractTotalCount(xml: string): number {
  const count = extractTag(xml, 'TotalCount');
  const parsed = parseInt(count, 10);
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * Parse individual report blocks from a Codal search API XML response.
 * Splits the response by the `<Letter` opening tag boundary.
 *
 * @param xml - The raw XML response string
 * @returns Array of raw report objects
 */
function parseReportBlocks(xml: string): CodalRawReport[] {
  const reports: CodalRawReport[] = [];

  // Split by "<Letter" to isolate individual report entries
  const blocks = xml.split('<Letter');

  for (const block of blocks) {
    // Skip the first split (everything before the first <Letter)
    if (block.length < 20) continue;

    const symbol = extractTag(block, 'Symbol');
    if (!symbol) continue; // Not a valid report block

    const companyName = extractTag(block, 'CompanyName');
    const title = extractTag(block, 'Title');
    const letterCode = extractTag(block, 'LetterCode');
    const tracingNoStr = extractTag(block, 'TracingNo');
    const url = extractTag(block, 'Url');
    const excelUrl = extractTag(block, 'ExcelUrl');
    const publishDateTime = extractTag(block, 'PublishDateTime');

    const tracingNo = parseInt(tracingNoStr, 10) || 0;

    // Skip reports without a tracing number (invalid/incomplete)
    if (tracingNo === 0) continue;

    reports.push({
      symbol,
      companyName,
      title,
      letterCode,
      tracingNo,
      url: url || '',
      excelUrl: excelUrl || '',
      publishDateTime,
      rawContent: block,
    });
  }

  return reports;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━════━━════━━━━━━━━━━━━━━
// Core Extract Functions
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Build the Codal search API URL for a given symbol and page number.
 *
 * @param symbol - The stock ticker symbol
 * @param pageNumber - 1-based page index
 * @param length - Records per page (default 100)
 * @returns The fully constructed URL string
 */
function buildCodalUrl(symbol: string, pageNumber: number, length: number = 100): string {
  const params = new URLSearchParams({
    Symbol: symbol,
    LetterType: '-1',        // -1 = ALL report types (not just 6)
    Category: '1',
    Audited: 'true',
    NotAudited: 'true',
    search: 'true',
    PageNumber: String(pageNumber),
    Length: String(length),
    Mains: 'true',
    Childs: 'true',
    Publisher: 'true',
    Consolidatable: 'true',
    IsNotAudited: 'true',
    AuditorRef: '-1',
    CompanyState: '0',
    CompanyType: '-1',
  });

  return `${CODAL_SEARCH_URL}?${params.toString()}`;
}

/**
 * Fetch a single page of reports from the Codal search API.
 *
 * @param symbol - Stock ticker symbol
 * @param pageNumber - 1-based page index
 * @returns Raw XML string from the API, or null on failure
 */
async function fetchCodalPage(symbol: string, pageNumber: number): Promise<string | null> {
  const url = buildCodalUrl(symbol, pageNumber);

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: CODAL_HEADERS,
      signal: AbortSignal.timeout(30_000), // 30s timeout
    });

    if (!response.ok) {
      return null;
    }

    return await response.text();
  } catch {
    // Network error, timeout, DNS failure — return null
    return null;
  }
}

/**
 * Fetch ALL reports for a given symbol from Codal.ir, with pagination.
 * Automatically determines the number of pages from TotalCount.
 *
 * @param symbol - Stock ticker symbol (e.g., "فولاد")
 * @param maxPages - Maximum pages to fetch (default: 50, i.e., 5000 reports)
 * @param onLog - Optional callback for step-by-step logging
 * @returns Array of raw Codal reports
 */
export async function fetchCodalReports(
  symbol: string,
  maxPages: number = 50,
  onLog?: (log: EtlStepLog) => void
): Promise<CodalRawReport[]> {
  const allReports: CodalRawReport[] = [];
  const startTime = Date.now();

  const log = (step: string, message: string, records?: number, level?: EtlStepLog['level']) => {
    onLog?.({
      timestamp: new Date().toISOString(),
      phase: 'extract',
      step,
      message,
      records,
      durationMs: Date.now() - startTime,
      level: level ?? 'info',
    });
  };

  log('extract_start', `Starting extraction for symbol: ${symbol}`);

  // Fetch first page to get total count
  const firstPageXml = await fetchCodalPage(symbol, 1);
  if (!firstPageXml) {
    log('fetch_page_1', 'Failed to fetch page 1 from Codal API', 0, 'error');
    return allReports;
  }

  const totalCount = extractTotalCount(firstPageXml);
  const totalPages = Math.min(Math.ceil(totalCount / 100), maxPages);

  log(
    'pagination_info',
    `Total reports: ${totalCount}, Pages to fetch: ${totalPages} (max: ${maxPages})`,
    totalCount
  );

  // Parse first page
  const firstPageReports = parseReportBlocks(firstPageXml);
  allReports.push(...firstPageReports);
  log('fetch_page_1', `Page 1 fetched: ${firstPageReports.length} reports`, firstPageReports.length);

  // Fetch remaining pages
  for (let page = 2; page <= totalPages; page++) {
    const xml = await fetchCodalPage(symbol, page);
    if (!xml) {
      log(`fetch_page_${page}`, `Failed to fetch page ${page}`, 0, 'warn');
      continue;
    }

    const reports = parseReportBlocks(xml);
    allReports.push(...reports);
    log(
      `fetch_page_${page}`,
      `Page ${page}/${totalPages} fetched: ${reports.length} reports (cumulative: ${allReports.length})`,
      reports.length
    );

    // Brief delay to be respectful to the API
    if (page < totalPages) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  // Deduplicate by tracingNo (Codal may return duplicates across pages)
  const seen = new Set<number>();
  const deduped = allReports.filter((r) => {
    if (seen.has(r.tracingNo)) return false;
    seen.add(r.tracingNo);
    return true;
  });

  if (deduped.length < allReports.length) {
    log(
      'dedup',
      `Removed ${allReports.length - deduped.length} duplicate reports`,
      allReports.length - deduped.length,
      'info'
    );
  }

  log(
    'extract_complete',
    `Extraction complete: ${deduped.length} unique reports for ${symbol} in ${Date.now() - startTime}ms`,
    deduped.length
  );

  return deduped;
}

/**
 * Fetch the full list of company symbols available in the system.
 * Returns the predefined popular symbols list (~60 symbols) as the primary source.
 * Can be extended to fetch from Codal or Tsetmc dynamically.
 *
 * @returns Array of {symbol, name} objects
 */
export async function fetchAllCompanySymbols(): Promise<{ symbol: string; name: string }[]> {
  // Use the predefined popular symbols list from popular-symbols.ts
  // Deduplicated by the module itself
  return POPULAR_SYMBOLS.map((s) => ({
    symbol: s.symbol,
    name: s.name,
  }));
}

/**
 * Stage raw reports into the StagingRaw table for a given pipeline execution.
 * Each report is inserted with pipelineId and fetchedAt timestamp.
 *
 * @param reports - Array of raw Codal reports to stage
 * @param pipelineId - The ETL package ID this data belongs to
 * @returns Number of records successfully staged
 */
export async function stageRawReports(
  reports: CodalRawReport[],
  pipelineId: number
): Promise<number> {
  if (reports.length === 0) return 0;

  // Batch insert for performance (SQLite has limits on bind params)
  const BATCH_SIZE = 50;
  let staged = 0;

  for (let i = 0; i < reports.length; i += BATCH_SIZE) {
    const batch = reports.slice(i, i + BATCH_SIZE);

    const result = await db.stagingRaw.createMany({
      data: batch.map((r) => ({
        source: 'codal',
        symbol: r.symbol,
        companyName: r.companyName,
        title: r.title,
        letterCode: r.letterCode,
        tracingNo: r.tracingNo,
        url: r.url,
        excelUrl: r.excelUrl,
        publishDateTime: r.publishDateTime,
        rawContent: r.rawContent,
        isProcessed: false,
        pipelineId,
      })),
    });

    staged += result.count;
  }

  return staged;
}