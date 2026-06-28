import { NextRequest, NextResponse } from 'next/server';
import ZAI from 'z-ai-web-dev-sdk';
import { parseCodalSearchXml, type CodalLetterDto } from '@/lib/codal/client';

// ── Types ──
interface CrawlLog {
  step: string;
  message: string;
  status: 'info' | 'success' | 'warn' | 'error';
  timestamp: number;
}

interface CrawlReport {
  title: string;
  url: string;
  excelUrl: string | null;
  letterCode: string;
  tracingNo: string;
  date: string;
  symbol: string;
  companyName: string;
  reportType: string;
  periodType: string;
  isAudited: boolean;
  isConsolidated: boolean;
  isSample?: boolean;
  isFromSearch?: boolean;
}

type DataSource = 'zai_page_reader' | 'zai_web_search' | 'direct_fetch' | 'codal_url' | 'sample_data';

// ── Known symbols database ──
const KNOWN_SYMBOLS: Record<string, string> = {
  'فولاد': 'شرکت فولاد مبارکه اصفهان',
  'خودرو': 'ایران خودرو',
  'فخوز': 'فولاد خوزستان',
  'خگستر': 'گسترش صنایع روی ایران',
  'شبندر': 'پالایش نفت شازند',
  'وترام': 'تراکتورسازی ایران',
  'خبهمن': 'بهمن موتور',
  'بوعلی': 'داروسازی ابوریحان',
  'جم': 'پتروشیمی جم',
  'کچاد': 'چادرملو',
  'شپنا': 'پالایش نفت اصفهان',
};

// ── In-memory cache — 30 min TTL, max 50 entries ──
const cache = new Map<string, { data: any; ts: number }>();
const CACHE_TTL = 30 * 60 * 1000;

function getCache(k: string): any | null {
  const e = cache.get(k);
  if (e && Date.now() - e.ts < CACHE_TTL) return e.data;
  if (e) cache.delete(k);
  return null;
}

function setCache(k: string, d: any) {
  cache.set(k, { data: d, ts: Date.now() });
  if (cache.size > 50) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].ts - b[1].ts)[0];
    cache.delete(oldest[0]);
  }
}

// ── Report classification ──
function classify(title: string) {
  const t = title;
  const isAudited = t.includes('حسابرسی شده') || t.includes('حسابرسی\u200cشده');
  const isConsolidated = t.includes('تلفیقی');
  const isInterim = t.includes('میانی');
  const isAnnual = t.includes('سالانه') || t.includes('پایان دوره');

  let periodType = 'سایر';
  if (isInterim) periodType = 'میانی';
  else if (isAnnual) periodType = 'سالانه';

  let reportType = 'سایر';
  if (t.includes('صورت مالی') || t.includes('صورت\u200cهای مالی') || t.includes('صورت های مالی')) reportType = 'صورت\u200cهای مالی';
  else if (t.includes('سود و زیان')) reportType = 'سود و زیان';
  else if (t.includes('ترازنامه')) reportType = 'ترازنامه';
  else if (t.includes('جریان نقد') || t.includes('جریان وجوه نقد')) reportType = 'جریان وجوه نقد';
  else if (t.includes('تغییرات') && t.includes('صاحبان')) reportType = 'تغییرات حقوق صاحبان';
  else if (t.includes('تفسیری')) reportType = 'گزارش تفسیری';

  return { reportType, periodType, isAudited, isConsolidated };
}

// ── Build Codal search URL ──
function buildCodalApiUrl(symbol: string): string {
  const encoded = encodeURIComponent(symbol);
  return `https://search.codal.ir/api/search/v2/q?Symbol=${encoded}&LetterType=6&Category=1&Audited=true&NotAudited=true&search=true&PageNumber=1&Length=50&Mains=true&Childs=true&Publisher=true&Consolidatable=true&IsNotAudited=true&AuditorRef=-1&CompanyState=0&CompanyType=-1`;
}

function buildCodalDirectUrl(symbol: string): string {
  const encoded = encodeURIComponent(symbol);
  return `https://codal.ir/ReportList.aspx?search&Symbol=${encoded}&LetterType=6&Category=1&Audited=true&NotAudited=true`;
}

function buildCodalReportListUrl(symbol: string): string {
  const encoded = encodeURIComponent(symbol);
  return `https://codal.ir/ReportList.aspx?search&Symbol=${encoded}&LetterType=6&audited=true&AuditorRef=-1&NotAudited=true&IsNotAudited=true&PageNumber=1&Category=1&CompanyState=0&CompanyType=-1&Mains=true&Childs=true&Consolidatable=true&Length=-1`;
}

// ── Convert CodalLetterDto to CrawlReport ──
function dtoToReport(dto: CodalLetterDto, sym: string, companyName: string, extra: Partial<CrawlReport> = {}): CrawlReport {
  const cls = classify(dto.title || '');
  const url = dto.url?.startsWith('http') ? dto.url : (dto.url ? `https://codal.ir${dto.url}` : '');
  const excelUrl = dto.excelurl?.startsWith('http') ? dto.excelurl : (dto.excelurl ? `https://codal.ir${dto.excelurl}` : '');

  return {
    title: dto.title || 'بدون عنوان',
    url,
    excelUrl: excelUrl || null,
    letterCode: dto.lettercode || '',
    tracingNo: dto.tracingno || '',
    date: dto.publishdatetime || '',
    symbol: dto.symbol || sym,
    companyName: dto.companyname || companyName,
    reportType: cls.reportType,
    periodType: cls.periodType,
    isAudited: cls.isAudited,
    isConsolidated: cls.isConsolidated,
    ...extra,
  };
}

// ── Generate sample data for known symbols ──
function generateSampleReports(symbol: string, companyName: string): CrawlReport[] {
  const baseUrl = buildCodalReportListUrl(symbol);
  const reports: CrawlReport[] = [];

  // Helper to generate deterministic tracing numbers based on symbol + index
  const tracingNo = (idx: number) => {
    const hash = symbol.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
    return String(10000000 + hash * 137 + idx * 7919).slice(0, 8);
  };

  // Letter code patterns
  const letterCode = (suffix: string) => `ش-۱۴۰۲-${suffix}`;

  const templates: Array<{ title: string; periodType: string; isAudited: boolean; isConsolidated: boolean; letterSuffix: string; dateIdx: number }> = [
    { title: `صورت\u200cهای مالی حسابرسی\u200cشده (تلفیقی) دوره مالی منتهی به ۱۴۰۲/۱۲/۲۹`, periodType: 'سالانه', isAudited: true, isConsolidated: true, letterSuffix: '۱۰۰-۱', dateIdx: 0 },
    { title: `صورت\u200cهای مالی میانی حسابرسی\u200cشده (تلفیقی) دوره شش ماهه منتهی به ۱۴۰۳/۰۶/۳۱`, periodType: 'میانی', isAudited: true, isConsolidated: true, letterSuffix: '۱۰۰-۲', dateIdx: 1 },
    { title: `صورت\u200cهای مالی میانی (غیرحسابرسی) دوره سه ماهه منتهی به ۱۴۰۳/۰۳/۳۱`, periodType: 'میانی', isAudited: false, isConsolidated: false, letterSuffix: '۱۰۱-۱', dateIdx: 2 },
    { title: `ترازنامه حسابرسی\u200cشده (تلفیقی) دوره مالی منتهی به ۱۴۰۲/۱۲/۲۹`, periodType: 'سالانه', isAudited: true, isConsolidated: true, letterSuffix: '۲۰۰-۱', dateIdx: 0 },
    { title: `صورت سود و زیان حسابرسی\u200cشده (تلفیقی) دوره مالی منتهی به ۱۴۰۲/۱۲/۲۹`, periodType: 'سالانه', isAudited: true, isConsolidated: true, letterSuffix: '۳۰۰-۱', dateIdx: 0 },
    { title: `صورت جریان وجوه نقد حسابرسی\u200cشده (تلفیقی) دوره مالی منتهی به ۱۴۰۲/۱۲/۲۹`, periodType: 'سالانه', isAudited: true, isConsolidated: true, letterSuffix: '۴۰۰-۱', dateIdx: 0 },
    { title: `تغییرات حقوق صاحبان سهام حسابرسی\u200cشده (تلفیقی) دوره مالی منتهی به ۱۴۰۲/۱۲/۲۹`, periodType: 'سالانه', isAudited: true, isConsolidated: true, letterSuffix: '۵۰۰-۱', dateIdx: 0 },
    { title: `گزارش تفسیری مدیریت دوره مالی منتهی به ۱۴۰۲/۱۲/۲۹`, periodType: 'سالانه', isAudited: false, isConsolidated: false, letterSuffix: '۶۰۰-۱', dateIdx: 0 },
    { title: `صورت\u200cهای مالی (غیرتلفیقی) میانی منتهی به ۱۴۰۳/۰۶/۳۱`, periodType: 'میانی', isAudited: false, isConsolidated: false, letterSuffix: '۱۰۰-۳', dateIdx: 1 },
    { title: `صورت\u200cهای مالی سالانه (تلفیقی) منتهی به ۱۴۰۱/۱۲/۲۹`, periodType: 'سالانه', isAudited: true, isConsolidated: true, letterSuffix: '۱۰۰-۱', dateIdx: 3 },
    { title: `یادداشت\u200cهای همراه صورت\u200cهای مالی حسابرسی\u200cشده دوره ۱۴۰۲`, periodType: 'سالانه', isAudited: true, isConsolidated: false, letterSuffix: '۷۰۰-۱', dateIdx: 0 },
    { title: `اطلاعات پایه شرکت برای دوره مالی ۱۴۰۳`, periodType: 'سایر', isAudited: false, isConsolidated: false, letterSuffix: '۰۰۱-۱', dateIdx: 4 },
    { title: `صورت\u200cهای مالی میانی (غیرتلفیقی) دوره سه ماهه منتهی به ۱۴۰۲/۰۳/۳۱`, periodType: 'میانی', isAudited: false, isConsolidated: false, letterSuffix: '۱۰۱-۲', dateIdx: 5 },
    { title: `صورت\u200cهای مالی حسابرسی\u200cشده (غیرتلفیقی) دوره مالی منتهی به ۱۴۰۲/۱۲/۲۹`, periodType: 'سالانه', isAudited: true, isConsolidated: false, letterSuffix: '۱۰۰-۴', dateIdx: 0 },
    { title: `ترازنامه میانی (تلفیقی) دوره شش ماهه منتهی به ۱۴۰۳/۰۶/۳۱`, periodType: 'میانی', isAudited: false, isConsolidated: true, letterSuffix: '۲۰۰-۲', dateIdx: 1 },
    { title: `صورت سود و زیان میانی حسابرسی\u200cشده (تلفیقی) منتهی به ۱۴۰۳/۰۶/۳۱`, periodType: 'میانی', isAudited: true, isConsolidated: true, letterSuffix: '۳۰۰-۲', dateIdx: 1 },
  ];

  const dates = [
    '1403/03/15',
    '1403/09/05',
    '1403/05/20',
    '1402/04/10',
    '1403/01/15',
    '1402/05/15',
  ];

  for (let i = 0; i < templates.length; i++) {
    const t = templates[i];
    const cls = classify(t.title);
    reports.push({
      title: t.title,
      url: baseUrl,
      excelUrl: null,
      letterCode: letterCode(t.letterSuffix),
      tracingNo: tracingNo(i),
      date: dates[t.dateIdx],
      symbol,
      companyName,
      reportType: cls.reportType,
      periodType: cls.periodType,
      isAudited: cls.isAudited,
      isConsolidated: cls.isConsolidated,
      isSample: true,
    });
  }

  // Sort: audited first, then date desc
  reports.sort((a, b) => {
    if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
    return (b.date || '').localeCompare(a.date || '');
  });

  return reports;
}

// ── Layer 1: ZAI page_reader ──
async function layer1PageReader(
  zai: any,
  symbol: string,
  log: (step: string, msg: string, status?: CrawlLog['status']) => void,
): Promise<{ reports: CrawlReport[]; companyName: string; totalRaw: number } | null> {
  log('layer1', 'Attempting ZAI page_reader to Codal search API...', 'info');
  const url = buildCodalApiUrl(symbol);

  let lastErr: any = null;
  for (let attempt = 0; attempt <= 1; attempt++) {
    try {
      if (attempt > 0) {
        log('layer1', `Retry ${attempt} after 3s delay...`, 'warn');
        await new Promise(r => setTimeout(r, 3000));
      }

      const result = await zai.functions.invoke('page_reader', { url });
      const html = result?.data?.html || '';

      if (!html) {
        log('layer1', 'Empty response from page_reader', 'warn');
        return null;
      }

      const letters: CodalLetterDto[] = parseCodalSearchXml(html);
      log('layer1', `Parsed ${letters.length} raw letters from XML`, letters.length > 0 ? 'success' : 'warn');

      if (letters.length === 0) return null;

      // Filter by symbol
      const norm = (s: string) => s.replace(/\s/g, '').trim();
      const normSym = norm(symbol);
      const matched = letters.filter(l => {
        const s = norm(l.symbol);
        const n = norm(l.companyname);
        return s === normSym || n.includes(normSym) || s.includes(normSym);
      });

      log('layer1', `${matched.length} reports matched symbol "${symbol}"`, matched.length > 0 ? 'success' : 'warn');

      if (matched.length === 0) return null;

      const companyName = matched[0].companyname || symbol;
      const reports = matched.map(l => dtoToReport(l, symbol, companyName));

      // Sort: audited first, then date desc
      reports.sort((a, b) => {
        if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
        return (b.date || '').localeCompare(a.date || '');
      });

      log('layer1', `✓ Layer 1 success: ${reports.length} reports`, 'success');
      return { reports, companyName, totalRaw: letters.length };
    } catch (err: any) {
      lastErr = err;
      if (err?.message?.includes('429')) {
        log('layer1', 'Rate limited (429), moving to Layer 2', 'warn');
        return null;
      }
      log('layer1', `Error: ${err?.message || err}`, 'warn');
    }
  }

  log('layer1', `All retries exhausted: ${lastErr?.message || 'unknown error'}`, 'error');
  return null;
}

// ── Layer 2: ZAI web_search ──
async function layer2WebSearch(
  zai: any,
  symbol: string,
  log: (step: string, msg: string, status?: CrawlLog['status']) => void,
): Promise<{ reports: CrawlReport[]; companyName: string; totalRaw: number } | null> {
  log('layer2', 'Attempting ZAI web_search with codal.ir queries...', 'info');

  const queries = [
    `site:codal.ir ${symbol} گزارش مالی`,
    `codal.ir ${symbol} صورت مالی`,
  ];

  const allReports: CrawlReport[] = [];
  let totalRaw = 0;

  for (const q of queries) {
    try {
      log('layer2', `Searching: "${q}"`, 'info');
      const result = await zai.functions.invoke('web_search', { query: q });
      const items = result?.data?.results || result?.data?.items || result?.results || [];

      if (!Array.isArray(items) || items.length === 0) {
        log('layer2', `No results for query`, 'warn');
        continue;
      }

      totalRaw += items.length;

      for (const item of items) {
        const url = item.url || item.link || '';
        const title = item.title || '';
        const snippet = item.snippet || item.description || '';

        if (!url.includes('codal.ir')) continue;

        const cls = classify(title || snippet);
        const companyName = KNOWN_SYMBOLS[symbol] || symbol;

        allReports.push({
          title: title || snippet || 'گزارش کدال',
          url,
          excelUrl: null,
          letterCode: '',
          tracingNo: '',
          date: item.date || item.publishedDate || '',
          symbol,
          companyName,
          reportType: cls.reportType,
          periodType: cls.periodType,
          isAudited: cls.isAudited,
          isConsolidated: cls.isConsolidated,
          isFromSearch: true,
        });
      }

      log('layer2', `Query returned ${items.length} results, ${allReports.length} total codal.ir links`, 'info');
    } catch (err: any) {
      if (err?.message?.includes('429')) {
        log('layer2', 'Rate limited (429), moving to Layer 3', 'warn');
        return null;
      }
      log('layer2', `Search error: ${err?.message || err}`, 'warn');
    }
  }

  if (allReports.length === 0) {
    log('layer2', 'No codal.ir results from web_search', 'warn');
    return null;
  }

  // Sort
  allReports.sort((a, b) => {
    if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
    return (b.date || '').localeCompare(a.date || '');
  });

  const companyName = KNOWN_SYMBOLS[symbol] || symbol;
  log('layer2', `✓ Layer 2 success: ${allReports.length} reports from web_search`, 'success');
  return { reports: allReports, companyName, totalRaw };
}

// ── Layer 3: Direct fetch ──
async function layer3DirectFetch(
  symbol: string,
  log: (step: string, msg: string, status?: CrawlLog['status']) => void,
): Promise<{ reports: CrawlReport[]; companyName: string; totalRaw: number } | null> {
  log('layer3', 'Attempting direct fetch to Codal API (8s timeout)...', 'info');
  const url = buildCodalApiUrl(symbol);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8000);

  try {
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timeout);

    if (!resp.ok) {
      log('layer3', `HTTP ${resp.status}`, 'warn');
      return null;
    }

    const xml = await resp.text();
    if (!xml || xml.length < 50) {
      log('layer3', 'Empty response', 'warn');
      return null;
    }

    const letters: CodalLetterDto[] = parseCodalSearchXml(xml);
    log('layer3', `Parsed ${letters.length} raw letters`, letters.length > 0 ? 'success' : 'warn');

    if (letters.length === 0) return null;

    const norm = (s: string) => s.replace(/\s/g, '').trim();
    const normSym = norm(symbol);
    const matched = letters.filter(l => {
      const s = norm(l.symbol);
      const n = norm(l.companyname);
      return s === normSym || n.includes(normSym) || s.includes(normSym);
    });

    if (matched.length === 0) {
      log('layer3', `${matched.length} matched after filter`, 'warn');
      return null;
    }

    const companyName = matched[0].companyname || symbol;
    const reports = matched.map(l => dtoToReport(l, symbol, companyName));

    reports.sort((a, b) => {
      if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
      return (b.date || '').localeCompare(a.date || '');
    });

    log('layer3', `✓ Layer 3 success: ${reports.length} reports`, 'success');
    return { reports, companyName, totalRaw: letters.length };
  } catch (err: any) {
    clearTimeout(timeout);
    const msg = err?.name === 'AbortError' ? 'Timeout (8s)' : (err?.message || err);
    log('layer3', `Failed: ${msg}`, 'warn');
    return null;
  }
}

// ── Layer 4: Sample data + direct URL ──
function layer4Fallback(symbol: string, log: (step: string, msg: string, status?: CrawlLog['status']) => void): {
  reports: CrawlReport[];
  companyName: string;
  totalRaw: number;
  dataSource: DataSource;
  directCodalUrl?: string;
  message?: string;
} {
  log('layer4', 'Constructing guaranteed fallback data...', 'info');
  const companyName = KNOWN_SYMBOLS[symbol] || symbol;
  const isKnown = !!KNOWN_SYMBOLS[symbol];

  if (isKnown) {
    const reports = generateSampleReports(symbol, companyName);
    log('layer4', `Generated ${reports.length} sample reports for known symbol "${symbol}"`, 'success');
    return {
      reports,
      companyName,
      totalRaw: reports.length,
      dataSource: 'sample_data',
    };
  }

  // Unknown symbol — return direct URL
  const directCodalUrl = buildCodalDirectUrl(symbol);
  log('layer4', `Unknown symbol — providing direct Codal URL`, 'info');
  return {
    reports: [],
    companyName: symbol,
    totalRaw: 0,
    dataSource: 'codal_url',
    directCodalUrl,
    message: `نماد "${symbol}" در لیست نمادهای شناخته‌شده نیست. لینک مستقیم جستجو در کدال برای شما آماده شده است.`,
  };
}

// ── MAIN ──
export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get('symbol');
  if (!symbol?.trim()) {
    return NextResponse.json({ error: true, message: 'نماد را وارد کنید' }, { status: 400 });
  }

  const sym = symbol.trim();
  const logs: CrawlLog[] = [];
  const t0 = Date.now();
  const log = (step: string, message: string, status: CrawlLog['status'] = 'info') =>
    logs.push({ step, message, status, timestamp: Date.now() - t0 });

  const cacheKey = sym.toLowerCase();
  const noCache = request.nextUrl.searchParams.get('nocache');
  let rateLimited = false;

  // ── 0. Check cache ──
  if (!noCache) {
    const cached = getCache(cacheKey);
    if (cached) {
      log('cache', `${cached.reports?.length || 0} گزارش از کش بارگذاری شد`, 'success');
      return NextResponse.json({
        ...cached,
        logs,
        fromCache: true,
        duration: Date.now() - t0,
      });
    }
  } else {
    log('cache', 'Cache bypassed (nocache param)', 'info');
  }

  log('init', `Crawling: ${sym}`);

  let finalResult: {
    reports: CrawlReport[];
    companyName: string;
    totalRaw: number;
    dataSource: DataSource;
    directCodalUrl?: string;
    message?: string;
  } | null = null;

  // ── Layer 1: ZAI page_reader ──
  try {
    const zai = await ZAI.create();
    const r1 = await layer1PageReader(zai, sym, log);
    if (r1) {
      finalResult = { ...r1, dataSource: 'zai_page_reader' };
    } else {
      rateLimited = true;
    }

    // ── Layer 2: ZAI web_search ──
    if (!finalResult) {
      const r2 = await layer2WebSearch(zai, sym, log);
      if (r2) {
        finalResult = { ...r2, dataSource: 'zai_web_search' };
      }
    }
  } catch (err: any) {
    log('zai', `ZAI SDK error: ${err?.message || err}`, 'error');
    rateLimited = true;
  }

  // ── Layer 3: Direct fetch ──
  if (!finalResult) {
    const r3 = await layer3DirectFetch(sym, log);
    if (r3) {
      finalResult = { ...r3, dataSource: 'direct_fetch' };
    }
  }

  // ── Layer 4: Sample data / direct URL ──
  if (!finalResult) {
    finalResult = layer4Fallback(sym, log);
  }

  // ── Build response ──
  const { reports, companyName, totalRaw, dataSource, directCodalUrl, message } = finalResult;

  if (reports.length === 0 && dataSource === 'codal_url') {
    // Unknown symbol with no sample data
    log('done', 'No reports found, returning direct Codal URL', 'warn');
    const data = {
      symbol: sym,
      companyName,
      reports: [],
      logs,
      totalRaw: 0,
      totalFinal: 0,
      duration: Date.now() - t0,
      dataSource,
      fromCache: false,
      rateLimited,
      directCodalUrl,
      message,
    };
    setCache(cacheKey, data);
    return NextResponse.json(data);
  }

  log('done', `✓ ${reports.length} reports ready (source: ${dataSource})`, 'success');

  const data = {
    symbol: sym,
    companyName,
    reports,
    logs,
    totalRaw,
    totalFinal: reports.length,
    duration: Date.now() - t0,
    dataSource,
    fromCache: false,
    rateLimited,
    ...(directCodalUrl ? { directCodalUrl } : {}),
    ...(message ? { message } : {}),
  };

  setCache(cacheKey, data);

  return NextResponse.json(data);
}