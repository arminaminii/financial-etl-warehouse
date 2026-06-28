import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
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

// ── Codal API URL ──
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
      title: l.title || 'بدون عنوان', url, excelUrl: excelUrl || null,
      letterCode: l.lettercode || '', tracingNo: l.tracingno || '',
      date: l.publishdatetime || '', symbol: l.symbol || symbol,
      companyName: l.companyname || companyName,
      reportType: cls.reportType, periodType: cls.periodType,
      isAudited: cls.isAudited, isConsolidated: cls.isConsolidated,
    };
  });

  reports.sort((a, b) => {
    if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
    return (b.date || '').localeCompare(a.date || '');
  });

  return { reports, companyName, totalRaw: letters.length };
}

// ═══════════════════════════════════════════════════════════════
// PROXY FETCH — Independent crawling through user's proxy
// ═══════════════════════════════════════════════════════════════
async function fetchViaProxy(proxyBaseUrl: string, targetUrl: string): Promise<{ ok: boolean; data: string | null; error?: string }> {
  try {
    // Build proxied URL
    let fetchUrl: string;
    if (proxyBaseUrl.includes('?url=') || proxyBaseUrl.includes('&url=')) {
      const base = proxyBaseUrl.split('?')[0];
      fetchUrl = `${base}?url=${encodeURIComponent(targetUrl)}`;
    } else {
      const sep = proxyBaseUrl.includes('?') ? '&' : '?';
      fetchUrl = `${proxyBaseUrl}${sep}url=${encodeURIComponent(targetUrl)}`;
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(fetchUrl, { signal: controller.signal });
    clearTimeout(timeout);

    if (!response.ok) {
      return { ok: false, data: null, error: `HTTP ${response.status}` };
    }

    const text = await response.text();
    if (text.length < 50) {
      return { ok: false, data: null, error: `پاسخ کوتاه (${text.length} کاراکتر)` };
    }

    return { ok: true, data: text };
  } catch (err: any) {
    return { ok: false, data: null, error: err.message || 'نامشخص' };
  }
}

async function getActiveProxy(): Promise<string | null> {
  try {
    const config = await db.proxyConfig.findFirst({ where: { isActive: true } });
    return config?.proxyUrl || null;
  } catch {
    return null;
  }
}

// ── ZAI Config (fallback only) ──
let zaiConfig: any = null;

async function getZaiConfig() {
  if (zaiConfig) return zaiConfig;
  try {
    const fs = await import('fs/promises');
    const os = await import('os');
    const path = await import('path');
    const paths = [
      path.join(process.cwd(), '.z-ai-config'),
      path.join(os.homedir(), '.z-ai-config'),
      '/etc/.z-ai-config',
    ];
    for (const fp of paths) {
      try {
        const raw = await fs.readFile(fp, 'utf-8');
        const config = JSON.parse(raw);
        if (config.baseUrl && config.apiKey) { zaiConfig = config; return config; }
      } catch { /* continue */ }
    }
  } catch { /* fallback to SDK */ }
  return null;
}

async function zaiDirect(functionName: string, args: Record<string, any>) {
  const config = await getZaiConfig();
  if (!config) {
    const ZAI = (await import('z-ai-web-dev-sdk')).default;
    const zai = await ZAI.create();
    try {
      const result = await zai.functions.invoke(functionName, args);
      return { data: result, rateLimit: null, status: 200 };
    } catch (err: any) {
      return { data: null, rateLimit: null, status: 500 };
    }
  }

  const url = `${config.baseUrl}/functions/invoke`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${config.apiKey}`,
    'X-Z-AI-From': 'Z',
  };
  if (config.chatId) headers['X-Chat-Id'] = config.chatId;
  if (config.userId) headers['X-User-Id'] = config.userId;
  if (config.token) headers['X-Token'] = config.token;

  try {
    const response = await fetch(url, {
      method: 'POST', headers,
      body: JSON.stringify({ function_name: functionName, arguments: args }),
    });
    const rl = {
      dailyRemaining: parseInt(response.headers.get('x-ratelimit-user-daily-remaining') || '-1'),
      dailyLimit: parseInt(response.headers.get('x-ratelimit-user-daily-limit') || '-1'),
      min10Remaining: parseInt(response.headers.get('x-ratelimit-user-10min-remaining') || '-1'),
      min10Limit: parseInt(response.headers.get('x-ratelimit-user-10min-limit') || '-1'),
      isDailyExhausted: parseInt(response.headers.get('x-ratelimit-user-daily-remaining') || '-1') === 0,
      isMin10Exhausted: parseInt(response.headers.get('x-ratelimit-user-10min-remaining') || '-1') === 0,
    };
    if (!response.ok) return { data: null, rateLimit: rl, status: response.status };
    const json = await response.json();
    return { data: json?.result, rateLimit: rl, status: 200 };
  } catch {
    return { data: null, rateLimit: null, status: 0 };
  }
}

// ── DB cache helpers ──
async function getDbCache(symbol: string) {
  try {
    const entry = await db.codalCache.findUnique({ where: { symbol: symbol.toLowerCase() } });
    if (!entry) return null;
    return {
      symbol: entry.symbol,
      companyName: entry.companyName,
      reports: JSON.parse(entry.reportsJson),
      totalRaw: entry.totalRaw,
      totalFinal: entry.totalFinal,
      crawlMethod: entry.crawlMethod,
      fromCache: true,
      cachedAt: entry.fetchedAt.toISOString(),
    };
  } catch { return null; }
}

async function setDbCache(symbol: string, companyName: string, reports: CrawlReport[], totalRaw: number, method: string) {
  try {
    await db.codalCache.upsert({
      where: { symbol: symbol.toLowerCase() },
      create: { symbol: symbol.toLowerCase(), companyName, reportsJson: JSON.stringify(reports), totalRaw, totalFinal: reports.length, crawlMethod: method },
      update: { companyName, reportsJson: JSON.stringify(reports), totalRaw, totalFinal: reports.length, crawlMethod: method, fetchedAt: new Date() },
    });
  } catch (err) { console.error('DB cache error:', err); }
}

// ═══════════════════════════════════════════════════════════════
// MAIN API HANDLER
// ═══════════════════════════════════════════════════════════════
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

  // ── 1. Database cache (persistent, independent) ──
  const noCache = request.nextUrl.searchParams.get('nocache');
  if (!noCache) {
    log('cache', 'بررسی دیتابیس کش...', 'info');
    const cached = await getDbCache(sym);
    if (cached) {
      log('cache', `${cached.reports?.length || 0} گزارش از کش بارگذاری شد ✓`, 'success');
      log('done', `✓ داده‌های مستقل از کش — ${cached.reports?.length} گزارش`, 'success');
      return NextResponse.json({ ...cached, logs, duration: Date.now() - t0, fromCache: true });
    }
    log('cache', 'کش یافت نشد — شروع کرال', 'info');
  } else {
    log('cache', 'کش نادیده گرفته شد (nocache)', 'info');
  }

  log('init', `کرال: ${sym}`);

  // ══════════════════════════════════════════
  // STRATEGY 1: Custom Proxy (INDEPENDENT)
  // ══════════════════════════════════════════
  const proxyUrl = await getActiveProxy();
  if (proxyUrl) {
    log('proxy', `پروکسی مستقل فعال: ${proxyUrl.substring(0, 50)}...`, 'info');
    const { ok, data, error: proxyError } = await fetchViaProxy(proxyUrl, codalApiUrl(sym));

    if (ok && data) {
      const parsed = parseAndFilter(data, sym);
      log('parse', `پروکسی: ${parsed.totalRaw} نتیجه خام | ${parsed.reports.length} گزارش`, parsed.reports.length > 0 ? 'success' : 'warn');

      if (parsed.reports.length > 0) {
        await setDbCache(sym, parsed.companyName, parsed.reports, parsed.totalRaw, 'proxy');
        log('done', `✓ ${parsed.reports.length} گزارش واقعی از کدال (مستقل)`, 'success');
        return NextResponse.json({
          symbol: sym, companyName: parsed.companyName, reports: parsed.reports, logs,
          totalRaw: parsed.totalRaw, totalFinal: parsed.reports.length,
          duration: Date.now() - t0, fromCache: false, crawlMethod: 'proxy',
          proxyConfigured: true,
        });
      }
      log('proxy', `پروکسی پاسخ داد ولی گزارشی یافت نشد: ${proxyError}`, 'warn');
    } else {
      log('proxy', `خطای پروکسی: ${proxyError}`, 'error');
    }
  } else {
    log('proxy', 'پروکسی تنظیم نشده — استفاده از روش‌های جایگزین', 'warn');
  }

  // ══════════════════════════════════════════
  // STRATEGY 2: Direct fetch (might work if network allows)
  // ══════════════════════════════════════════
  log('direct', 'تلاش مستقیم به codal.ir...', 'info');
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
          await setDbCache(sym, parsed.companyName, parsed.reports, parsed.totalRaw, 'direct');
          log('done', `✓ ${parsed.reports.length} گزارش (مستقیم)`, 'success');
          return NextResponse.json({
            symbol: sym, companyName: parsed.companyName, reports: parsed.reports, logs,
            totalRaw: parsed.totalRaw, totalFinal: parsed.reports.length,
            duration: Date.now() - t0, fromCache: false, crawlMethod: 'direct',
          });
        }
      }
    }
  } catch { log('direct', 'ناموفق (فایروال)', 'warn'); }

  // ══════════════════════════════════════════
  // STRATEGY 3: ZAI SDK (fallback)
  // ══════════════════════════════════════════
  log('zai', 'فراخوانی Codal API از طریق ZAI page_reader...', 'info');
  const { data: pageData, rateLimit, status: zaiStatus } = await zaiDirect('page_reader', { url: codalApiUrl(sym) });

  if (rateLimit) {
    log('quota', `سهمیه ZAI: روزانه ${rateLimit.dailyRemaining}/${rateLimit.dailyLimit} | ۱۰ دقیقه‌ای ${rateLimit.min10Remaining}`,
      rateLimit.isDailyExhausted ? 'error' : 'info');
  }

  if (rateLimit?.isDailyExhausted) {
    log('zai', 'سهمیه روزانه ZAI تمام شده', 'error');
    log('done', 'تمام روش‌ها ناموفق', 'error');
    return NextResponse.json({
      symbol: sym, companyName: sym, reports: [] as CrawlReport[], logs,
      totalRaw: 0, totalFinal: 0, duration: Date.now() - t0, fromCache: false,
      crawlFailed: true,
      proxyConfigured: !!proxyUrl,
      quotaInfo: { dailyRemaining: rateLimit.dailyRemaining, dailyLimit: rateLimit.dailyLimit, min10Remaining: rateLimit.min10Remaining, isDailyExhausted: true, isMin10Exhausted: false },
      message: proxyUrl
        ? 'خطا در اتصال پروکسی و سهمیه ZAI تمام شده. لطفاً پروکسی خود را بررسی کنید.'
        : 'هیچ پروکسی تنظیم نشده و سهمیه ZAI تمام شده. برای استقلال کامل، یک پروکسی رایگان Cloudflare Worker تنظیم کنید.',
    }, { status: 503 });
  }

  if (rateLimit?.isMin10Exhausted) {
    log('zai', 'محدودیت ۱۰ دقیقه‌ای ZAI', 'error');
    return NextResponse.json({
      symbol: sym, companyName: sym, reports: [] as CrawlReport[], logs,
      totalRaw: 0, totalFinal: 0, duration: Date.now() - t0, fromCache: false,
      crawlFailed: true, retryAfter: 60,
      proxyConfigured: !!proxyUrl,
      quotaInfo: { min10Remaining: 0, dailyRemaining: rateLimit.dailyRemaining, dailyLimit: rateLimit.dailyLimit, isMin10Exhausted: true, isDailyExhausted: false },
      message: 'محدودیت ۱۰ دقیقه‌ای. لطفاً ۶۰ ثانیه دیگر تلاش کنید.',
    }, { status: 503 });
  }

  if (zaiStatus === 200 && pageData) {
    const html = pageData?.data?.html || pageData?.html || '';
    if (html) {
      const parsed = parseAndFilter(html, sym);
      log('parse', `ZAI: ${parsed.totalRaw} نتیجه خام | ${parsed.reports.length} گزارش`, parsed.reports.length > 0 ? 'success' : 'warn');

      if (parsed.reports.length > 0) {
        await setDbCache(sym, parsed.companyName, parsed.reports, parsed.totalRaw, 'page_reader');
        log('done', `✓ ${parsed.reports.length} گزارش واقعی از کدال (ZAI)`, 'success');
        return NextResponse.json({
          symbol: sym, companyName: parsed.companyName, reports: parsed.reports, logs,
          totalRaw: parsed.totalRaw, totalFinal: parsed.reports.length,
          duration: Date.now() - t0, fromCache: false, crawlMethod: 'page_reader',
        });
      }
    }
  }

  // ══════════════════════════════════════════
  // ALL FAILED
  // ══════════════════════════════════════════
  log('done', 'تمام روش‌ها ناموفق', 'error');
  return NextResponse.json({
    symbol: sym, companyName: sym, reports: [] as CrawlReport[], logs,
    totalRaw: 0, totalFinal: 0, duration: Date.now() - t0, fromCache: false,
    crawlFailed: true, retryAfter: 120,
    proxyConfigured: !!proxyUrl,
    message: proxyUrl
      ? 'خطا در دریافت اطلاعات از طریق پروکسی. آدرس پروکسی را بررسی کنید.'
      : 'برای استقلال کامل از سرویس‌های خارجی، یک پروکسی رایگان Cloudflare Worker تنظیم کنید.',
  }, { status: 503 });
}