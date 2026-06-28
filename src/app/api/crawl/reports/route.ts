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
  // Length=-1 returns ALL results
  return `https://search.codal.ir/api/search/v2/q?Symbol=${e}&LetterType=6&Category=1&Audited=true&NotAudited=true&search=true&PageNumber=1&Length=-1&Mains=true&Childs=true&Publisher=true&Consolidatable=true&IsNotAudited=true&AuditorRef=-1&CompanyState=0&CompanyType=-1`;
}

function codalWebUrl(symbol: string): string {
  const e = encodeURIComponent(symbol);
  return `https://codal.ir/ReportList.aspx?search&Symbol=${e}&LetterType=6&Category=1&Audited=true&NotAudited=true&AuditorRef=-1&CompanyState=0&CompanyType=-1&Mains=true&Childs=true&Consolidatable=true&Length=-1`;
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

  // Sort: audited first, then date desc
  reports.sort((a, b) => {
    if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
    return (b.date || '').localeCompare(a.date || '');
  });

  return { reports, companyName, totalRaw: letters.length };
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
  let zai: any = null;
  let is429 = false;

  // ── Step 1: ZAI page_reader → Codal Search API (PRIMARY) ──
  log('step1', 'اتصال به سامانه کدال از طریق page_reader...', 'info');
  try {
    zai = await ZAI.create();
    const url = codalApiUrl(sym);

    // 1 retry with 3s backoff
    for (let attempt = 0; attempt <= 1; attempt++) {
      try {
        if (attempt > 0) {
          log('step1', `تلاش مجدد (${attempt}) بعد از ۳ ثانیه...`, 'warn');
          await new Promise(r => setTimeout(r, 3000));
        }
        const result = await zai.functions.invoke('page_reader', { url });
        const html = result?.data?.html || '';

        if (!html) {
          log('step1', 'پاسخ خالی از کدال', 'warn');
          break;
        }

        const parsed = parseAndFilter(html, sym);
        log('step1', `${parsed.totalRaw} نتیجه خام از کدال دریافت شد`, 'info');
        log('step1', `${parsed.reports.length} گزارش برای نماد "${sym}" پیدا شد`, parsed.reports.length > 0 ? 'success' : 'warn');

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

        // Reports were 0 — symbol might not exist in Codal
        log('step1', `هیچ گزارشی برای "${sym}" در کدال یافت نشد`, 'warn');
        break;
      } catch (err: any) {
        if (err?.message?.includes('429')) {
          is429 = true;
          log('step1', 'سرویس محدود شده (429) — تلاش روش جایگزین...', 'warn');
          break;
        }
        log('step1', `خطا: ${err?.message || err}`, 'warn');
      }
    }
  } catch (err: any) {
    is429 = true;
    log('zai', `خطای ZAI SDK: ${err?.message || err}`, 'error');
  }

  // ── Step 2: ZAI web_search (BACKUP) ──
  if (zai && is429 === false) {
    log('step2', 'جستجو در وب برای یافتن گزارش‌های کدال...', 'info');
    try {
      const queries = [
        `site:codal.ir ${sym} گزارش مالی`,
        `site:codal.ir ${sym} صورت مالی`,
      ];
      const allReports: CrawlReport[] = [];
      let rawCount = 0;

      for (const q of queries) {
        try {
          log('step2', `جستجو: "${q}"`, 'info');
          const result = await zai.functions.invoke('web_search', { query: q, num: 15 });
          const items = result?.data?.results || result?.data?.items || result?.results || [];

          if (!Array.isArray(items)) continue;
          rawCount += items.length;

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
        } catch (err: any) {
          if (err?.message?.includes('429')) {
            log('step2', 'جستجو هم محدود شده (429)', 'warn');
            break;
          }
        }
      }

      if (allReports.length > 0) {
        allReports.sort((a, b) => {
          if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
          return (b.date || '').localeCompare(a.date || '');
        });
        log('step2', `${allReports.length} لینک واقعی کدال از جستجو یافت شد`, 'success');
        log('done', `✓ کرال موفق از طریق جستجو — ${allReports.length} گزارش`, 'success');
        const data = {
          symbol: sym,
          companyName: sym,
          reports: allReports,
          logs,
          totalRaw: rawCount,
          totalFinal: allReports.length,
          duration: Date.now() - t0,
          fromCache: false,
        };
        setCache(sym.toLowerCase(), data);
        return NextResponse.json(data);
      }
    } catch (err: any) {
      log('step2', `خطا: ${err?.message || err}`, 'warn');
    }
  }

  // ── Step 3: Direct fetch (best effort) ──
  log('step3', 'تلاش مستقیم به API کدال...', 'info');
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 6000);
    const resp = await fetch(codalApiUrl(sym), { signal: controller.signal });
    clearTimeout(timeout);

    if (resp.ok) {
      const xml = await resp.text();
      if (xml && xml.length > 50) {
        const parsed = parseAndFilter(xml, sym);
        if (parsed.reports.length > 0) {
          log('step3', `✓ دسترسی مستقیم موفق — ${parsed.reports.length} گزارش`, 'success');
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
    log('step3', 'دسترسی مستقیم موفق نبود', 'warn');
  } catch (err: any) {
    const msg = err?.name === 'AbortError' ? 'تایم‌اوت (۶ ثانیه)' : (err?.message || '');
    log('step3', `دسترسی مستقیم ناموفق: ${msg}`, 'warn');
  }

  // ── ALL METHODS FAILED ──
  log('done', 'تمام روش‌های کرال ناموفق بودند', 'error');

  const data = {
    symbol: sym,
    companyName: sym,
    reports: [] as CrawlReport[],
    logs,
    totalRaw: 0,
    totalFinal: 0,
    duration: Date.now() - t0,
    fromCache: false,
    crawlFailed: true,
    codalUrl: codalWebUrl(sym),
    message: is429
      ? 'سرویس موقتاً پاسخ نمی‌دهد. لطفاً چند دقیقه صبر کنید و دوباره تلاش کنید.'
      : 'خطا در دریافت اطلاعات از کدال. لطفاً دوباره تلاش کنید.',
  };

  // Do NOT cache failed responses
  return NextResponse.json(data, { status: 503 });
}