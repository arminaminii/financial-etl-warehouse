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
}

// ── Global Rate Limit Guard ──
// Prevents hammering ZAI SDK — minimum interval between calls
let lastZaiCall = 0;
const ZAI_MIN_INTERVAL = 3000; // 3 seconds between ZAI calls
let activeCrawlCount = 0;
const MAX_CONCURRENT_CRAWLS = 1;

async function acquireCrawlSlot(): Promise<boolean> {
  if (activeCrawlCount >= MAX_CONCURRENT_CRAWLS) return false;
  activeCrawlCount++;
  return true;
}

function releaseCrawlSlot() {
  activeCrawlCount = Math.max(0, activeCrawlCount - 1);
}

async function zaiRateLimitGuard() {
  const now = Date.now();
  const elapsed = now - lastZaiCall;
  if (elapsed < ZAI_MIN_INTERVAL) {
    await new Promise(r => setTimeout(r, ZAI_MIN_INTERVAL - elapsed));
  }
  lastZaiCall = Date.now();
}

// ── Cache — 30 min TTL, max 50, only for successful real data ──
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

// ── Codal URLs ──
function codalApiUrl(symbol: string): string {
  const e = encodeURIComponent(symbol);
  return `https://search.codal.ir/api/search/v2/q?Symbol=${e}&LetterType=6&Category=1&Audited=true&NotAudited=true&search=true&PageNumber=1&Length=-1&Mains=true&Childs=true&Publisher=true&Consolidatable=true&IsNotAudited=true&AuditorRef=-1&CompanyState=0&CompanyType=-1`;
}

// ── Parse & filter Codal XML ──
function parseAndFilter(xmlText: string, symbol: string): { reports: CrawlReport[]; companyName: string; totalRaw: number } {
  const letters: CodalLetterDto[] = parseCodalSearchXml(xmlText);
  if (letters.length === 0) return { reports: [], companyName: symbol, totalRaw: 0 };

  const norm = (s: string) => s.replace(/\s/g, '').trim();
  const normSym = norm(symbol);
  const matched = letters.filter(l => {
    const s = norm(l.symbol);
    const n = norm(l.companyname);
    return s === normSym || n.includes(normSym) || s.includes(normSym);
  });

  if (matched.length === 0) return { reports: [], companyName: symbol, totalRaw: letters.length };

  const companyName = matched[0].companyname || symbol;
  const reports = matched.map(l => {
    const cls = classify(l.title || '');
    const url = l.url?.startsWith('http') ? l.url : (l.url ? `https://codal.ir${l.url}` : '');
    const excelUrl = l.excelurl?.startsWith('http') ? l.excelurl : (l.excelurl ? `https://codal.ir${l.excelurl}` : '');
    return {
      title: l.title || 'بدون عنوان',
      url,
      excelUrl: excelUrl || null,
      letterCode: l.lettercode || '',
      tracingNo: l.tracingno || '',
      date: l.publishdatetime || '',
      symbol: l.symbol || symbol,
      companyName: l.companyname || companyName,
      reportType: cls.reportType,
      periodType: cls.periodType,
      isAudited: cls.isAudited,
      isConsolidated: cls.isConsolidated,
    };
  });

  reports.sort((a, b) => {
    if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
    return (b.date || '').localeCompare(a.date || '');
  });

  return { reports, companyName, totalRaw: letters.length };
}

// ── Retry helper with exponential backoff ──
async function retryWithBackoff<T>(
  fn: () => Promise<T>,
  maxRetries: number,
  baseDelay: number,
  isRetryable: (err: any) => boolean,
  log: (msg: string, status: CrawlLog['status']) => void
): Promise<{ result: T | null; lastError: string | null }> {
  let lastError: string | null = null;
  for (let i = 0; i <= maxRetries; i++) {
    try {
      const result = await fn();
      return { result, lastError: null };
    } catch (err: any) {
      lastError = err?.message || String(err);
      if (!isRetryable(err) || i === maxRetries) break;
      const delay = baseDelay * Math.pow(2, i);
      log(`انتظار ${Math.round(delay / 1000)} ثانیه قبل از تلاش مجدد (${i + 2}/${maxRetries + 1})...`, 'warn');
      await new Promise(r => setTimeout(r, delay));
    }
  }
  return { result: null, lastError };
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

  // ── Check concurrency ──
  if (!acquireCrawlSlot()) {
    log('queue', 'یک درخواست کرال دیگر در حال اجراست. لطفاً چند ثانیه صبر کنید...', 'warn');
    return NextResponse.json({
      symbol: sym,
      companyName: sym,
      reports: [],
      logs,
      totalRaw: 0,
      totalFinal: 0,
      duration: Date.now() - t0,
      fromCache: false,
      crawlFailed: true,
      retryAfter: 10,
      message: 'یک درخواست دیگر در حال اجراست. لطفاً ۱۰ ثانیه دیگر دوباره تلاش کنید.',
    }, { status: 429 });
  }

  try {
    // ── Check cache (only real data is cached) ──
    const noCache = request.nextUrl.searchParams.get('nocache');
    if (!noCache) {
      const cached = getCache(sym.toLowerCase());
      if (cached && cached.reports?.length > 0) {
        log('cache', `${cached.reports.length} گزارش از کش بارگذاری شد`, 'success');
        return NextResponse.json({ ...cached, logs, fromCache: true, duration: Date.now() - t0 });
      }
    } else {
      log('cache', 'کش نادیده گرفته شد', 'info');
    }

    log('init', `شروع کرال: ${sym}`);

    // ── Initialize ZAI SDK ──
    log('sdk', 'راه‌اندازی ZAI SDK...', 'info');
    let zai: any = null;
    try {
      zai = await ZAI.create();
      log('sdk', 'ZAI SDK آماده است', 'success');
    } catch (err: any) {
      log('sdk', `خطا در راه‌اندازی ZAI SDK: ${err?.message || err}`, 'error');
      return finishFailed(logs, sym, t0, 'خطا در راه‌اندازی سیستم. لطفاً دوباره تلاش کنید.', 15);
    }

    // ════════════════════════════════════════
    // METHOD 1: ZAI page_reader → Codal Search API
    // ════════════════════════════════════════
    log('method1', 'متد ۱: اتصال به API کدال از طریق page_reader...', 'info');

    const apiResult = await retryWithBackoff(
      async () => {
        await zaiRateLimitGuard();
        log('method1', `درخواست به کدال...`, 'info');
        const result = await zai.functions.invoke('page_reader', { url: codalApiUrl(sym) });
        const html = result?.data?.html || result?.html || '';
        if (!html) throw new Error('پاسخ خالی از کدال');
        return html;
      },
      3, // 4 total attempts (0,1,2,3)
      5000, // 5s base delay → 5, 10, 20 seconds
      (err) => {
        const msg = err?.message || '';
        return msg.includes('429') || msg.includes('timeout') || msg.includes('empty') || msg.includes('خالی');
      },
      (msg, status) => log('method1', msg, status)
    );

    if (apiResult.result) {
      const parsed = parseAndFilter(apiResult.result, sym);
      log('method1', `${parsed.totalRaw} نتیجه خام از کدال دریافت شد`, 'info');
      log('method1', `${parsed.reports.length} گزارش برای نماد "${sym}" پیدا شد`, parsed.reports.length > 0 ? 'success' : 'warn');

      if (parsed.reports.length > 0) {
        log('done', `✓ کرال موفق — ${parsed.reports.length} گزارش واقعی از کدال`, 'success');
        const data = {
          symbol: sym,
          companyName: parsed.companyName,
          reports: parsed.reports,
          logs,
          totalRaw: parsed.totalRaw,
          totalFinal: parsed.reports.length,
          duration: Date.now() - t0,
          fromCache: false,
        };
        setCache(sym.toLowerCase(), data);
        return NextResponse.json(data);
      }

      // API responded but no matching reports — try web search as backup
      log('method1', `API کدال پاسخ داد اما گزارشی برای "${sym}" یافت نشد`, 'warn');
    } else {
      log('method1', `page_reader ناموفق: ${apiResult.lastError}`, 'warn');
    }

    // ════════════════════════════════════════
    // METHOD 2: ZAI web_search → find Codal links
    // ════════════════════════════════════════
    log('method2', 'متد ۲: جستجو در وب برای یافتن گزارش‌های کدال...', 'info');

    const searchResult = await retryWithBackoff(
      async () => {
        await zaiRateLimitGuard();
        const q = `site:codal.ir ${sym} گزارش مالی`;
        log('method2', `جستجو: "${q}"`, 'info');
        const result = await zai.functions.invoke('web_search', { query: q, num: 20 });
        const items = result?.data?.results || result?.data?.items || result?.results || [];
        if (!Array.isArray(items) || items.length === 0) throw new Error('نتیجه‌ای یافت نشد');
        return items;
      },
      2, // 3 total attempts
      8000,
      (err) => {
        const msg = err?.message || '';
        return msg.includes('429') || msg.includes('timeout') || msg.includes('یافت نشد');
      },
      (msg, status) => log('method2', msg, status)
    );

    if (searchResult.result) {
      const allReports: CrawlReport[] = [];
      const items = searchResult.result as any[];

      for (const item of items) {
        const url = item.url || item.link || '';
        const title = item.title || '';
        const snippet = item.snippet || item.description || '';
        if (!url.includes('codal.ir')) continue;

        const cls = classify(title || snippet);
        allReports.push({
          title: title || snippet || 'گزارش کدال',
          url,
          excelUrl: null,
          letterCode: '',
          tracingNo: '',
          date: item.date || item.publishedDate || '',
          symbol: sym,
          companyName: sym,
          reportType: cls.reportType,
          periodType: cls.periodType,
          isAudited: cls.isAudited,
          isConsolidated: cls.isConsolidated,
        });
      }

      if (allReports.length > 0) {
        allReports.sort((a, b) => {
          if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
          return (b.date || '').localeCompare(a.date || '');
        });
        log('method2', `${allReports.length} لینک واقعی کدال از جستجو یافت شد`, 'success');
        log('done', `✓ کرال موفق از طریق جستجو — ${allReports.length} گزارش`, 'success');
        const data = {
          symbol: sym,
          companyName: sym,
          reports: allReports,
          logs,
          totalRaw: items.length,
          totalFinal: allReports.length,
          duration: Date.now() - t0,
          fromCache: false,
        };
        setCache(sym.toLowerCase(), data);
        return NextResponse.json(data);
      }
      log('method2', 'جستجو نتیجه‌ای از کدال نداشت', 'warn');
    } else {
      log('method2', `web_search ناموفق: ${searchResult.lastError}`, 'warn');
    }

    // ════════════════════════════════════════
    // METHOD 3: Direct fetch (best effort, may be blocked in sandbox)
    // ════════════════════════════════════════
    log('method3', 'متد ۳: تلاش مستقیم به API کدال...', 'info');
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 8000);
      const resp = await fetch(codalApiUrl(sym), { signal: controller.signal });
      clearTimeout(timeout);

      if (resp.ok) {
        const xml = await resp.text();
        if (xml && xml.length > 50) {
          const parsed = parseAndFilter(xml, sym);
          if (parsed.reports.length > 0) {
            log('method3', `✓ دسترسی مستقیم موفق — ${parsed.reports.length} گزارش`, 'success');
            log('done', `✓ کرال موفق — ${parsed.reports.length} گزارش واقعی`, 'success');
            const data = {
              symbol: sym,
              companyName: parsed.companyName,
              reports: parsed.reports,
              logs,
              totalRaw: parsed.totalRaw,
              totalFinal: parsed.reports.length,
              duration: Date.now() - t0,
              fromCache: false,
            };
            setCache(sym.toLowerCase(), data);
            return NextResponse.json(data);
          }
        }
      }
      log('method3', 'دسترسی مستقیم موفق نبود', 'warn');
    } catch (err: any) {
      const msg = err?.name === 'AbortError' ? 'تایم‌اوت' : (err?.message || '');
      log('method3', `دسترسی مستقیم ناموفق: ${msg}`, 'warn');
    }

    // ════════════════════════════════════════
    // ALL METHODS FAILED — return clear error, NO fake data
    // ════════════════════════════════════════
    log('done', 'تمام روش‌های کرال ناموفق بودند', 'error');
    return finishFailed(logs, sym, t0, null, 30);

  } finally {
    releaseCrawlSlot();
  }
}

function finishFailed(
  logs: CrawlLog[],
  sym: string,
  t0: number,
  customMessage: string | null,
  retryAfter: number
) {
  const is429 = logs.some(l => l.message.includes('429') || l.message.includes('محدود'));
  const message = customMessage || (is429
    ? 'سرویس موقتاً محدود شده است. سیستم به‌صورت خودکار دوباره تلاش می‌کند.'
    : 'خطا در دریافت اطلاعات از کدال. سیستم به‌صورت خودکار دوباره تلاش می‌کند.');

  return NextResponse.json({
    symbol: sym,
    companyName: sym,
    reports: [] as CrawlReport[],
    logs,
    totalRaw: 0,
    totalFinal: 0,
    duration: Date.now() - t0,
    fromCache: false,
    crawlFailed: true,
    retryAfter,
    message,
  }, { status: 503 });
}