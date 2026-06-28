import { NextRequest, NextResponse } from 'next/server';
import ZAI from 'z-ai-web-dev-sdk';

// ── Types ──
interface CrawledReport {
  title: string;
  url: string;
  date: string;
  source: string;
  snippet: string;
  reportType: string;
  periodType: string;
  isAudited: boolean;
  isConsolidated: boolean;
}

interface CrawlLog {
  step: string;
  message: string;
  status: 'info' | 'success' | 'warn' | 'error';
  timestamp: number;
}

// ── In-memory cache (survives hot reloads) ──
const crawlCache = new Map<string, { data: any; timestamp: number }>();
const CACHE_TTL = 10 * 60 * 1000; // 10 minutes

function getCached(symbol: string): any | null {
  const entry = crawlCache.get(symbol);
  if (entry && Date.now() - entry.timestamp < CACHE_TTL) return entry.data;
  if (entry) crawlCache.delete(symbol);
  return null;
}

function setCached(symbol: string, data: any) {
  crawlCache.set(symbol, { data, timestamp: Date.now() });
  if (crawlCache.size > 30) {
    const oldest = [...crawlCache.entries()].sort((a, b) => a[1].timestamp - b[1].timestamp)[0];
    crawlCache.delete(oldest[0]);
  }
}

// ── Classify helpers ──
function classifyReport(title: string, snippet: string) {
  const t = (title + ' ' + snippet);
  const isAudited = t.includes('حسابرسی شده') || t.includes('حسابرسی‌شده');
  const isConsolidated = t.includes('تلفیقی');
  const isInterim = t.includes('میانی') || t.includes('شمش');
  const isAnnual = t.includes('سالانه') || t.includes('پایان دوره') || t.includes('اسفند');

  let periodType = 'سایر';
  if (isInterim) periodType = 'میانی';
  else if (isAnnual) periodType = 'سالانه';

  let reportType = 'سایر';
  if (t.includes('صورت مالی') || t.includes('صورت\u200cهای مالی') || t.includes('صورت های مالی')) reportType = 'صورت\u200cهای مالی';
  else if (t.includes('سود و زیان')) reportType = 'سود و زیان';
  else if (t.includes('ترازنامه')) reportType = 'ترازنامه';
  else if (t.includes('جریان نقد') || t.includes('جریان وجوه نقد')) reportType = 'جریان وجوه نقد';
  else if (t.includes('تغییرات') && t.includes('صاحب')) reportType = 'تغییرات حقوق صاحبان';
  else if (t.includes('گزارش تفسیری') || t.includes('تفسیری')) reportType = 'گزارش تفسیری';
  else if (t.includes('یادداشت') || t.includes('پیوست')) reportType = 'یادداشت و پیوست';

  return { reportType, periodType, isAudited, isConsolidated };
}

function extractDate(url: string, snippet: string): string {
  const m = (url + ' ' + snippet).match(/(\d{4})\/(\d{1,2})\/(\d{1,2})/);
  if (m) return `${m[1]}/${m[2].padStart(2, '0')}/${m[3].padStart(2, '0')}`;
  return '';
}

// ── ZAI wrapper with retry + longer backoff ──
function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

async function safeInvoke(zai: any, fn: string, args: any, retries = 3): Promise<any> {
  for (let i = 0; i <= retries; i++) {
    try {
      const result = await zai.functions.invoke(fn, args);
      return result;
    } catch (err: any) {
      const isRateLimit = err?.message?.includes('429') || err?.message?.includes('Too many');
      if (isRateLimit && i < retries) {
        await sleep(3000 * (i + 1)); // 3s, 6s, 9s backoff
        continue;
      }
      throw err;
    }
  }
  return null;
}

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get('symbol');
  const maxResults = parseInt(request.nextUrl.searchParams.get('max') || '60');
  const noCache = request.nextUrl.searchParams.get('nocache') === 'true';

  if (!symbol?.trim()) {
    return NextResponse.json({ error: true, message: 'نماد را وارد کنید' }, { status: 400 });
  }

  const trimmedSymbol = symbol.trim();
  const logs: CrawlLog[] = [];
  const startTime = Date.now();
  const key = trimmedSymbol.toLowerCase();

  const log = (step: string, message: string, status: CrawlLog['status'] = 'info') => {
    logs.push({ step, message, status, timestamp: Date.now() - startTime });
  };

  // ── Check cache ──
  if (!noCache) {
    const cached = getCached(key);
    if (cached) {
      log('cache', `Loaded ${cached.reports?.length || 0} reports from cache`, 'success');
      return NextResponse.json({
        ...cached,
        logs,
        fromCache: true,
        duration: Date.now() - startTime,
      });
    }
  }

  try {
    log('init', `شروع کرال برای نماد: ${trimmedSymbol}`);
    const zai = await ZAI.create();
    log('sdk', 'SDK initialized', 'success');

    // ── Phase 1: Multi-query web search ──
    log('search', 'آغاز جستجوی چندگانه...');

    const queries = [
      `site:codal.ir ${trimmedSymbol} گزارش مالی`,
      `site:codal.ir ${trimmedSymbol} حسابرسی`,
      `${trimmedSymbol} codal.ir صورت مالی`,
      `${trimmedSymbol} codal.ir ترازنامه سود زیان`,
      `${trimmedSymbol} شرکتIron codal گزارش`,
    ];

    const allResults: Array<{ url: string; name: string; snippet: string; host_name: string }> = [];
    const seenUrls = new Set<string>();
    let rateLimited = false;

    for (let i = 0; i < queries.length; i++) {
      if (rateLimited) {
        log('search', `Query ${i + 1}/${queries.length}: skipped (rate limited)`, 'warn');
        continue;
      }

      const q = queries[i];
      log('search', `Query ${i + 1}/${queries.length}: "${q.substring(0, 55)}..."`);

      try {
        const results = await safeInvoke(zai, 'web_search', { query: q, num: 10 }, 2);
        if (Array.isArray(results) && results.length > 0) {
          log('search', `${results.length} نتیجه یافت شد`, 'success');
          for (const r of results) {
            if (!r.url || seenUrls.has(r.url)) continue;
            seenUrls.add(r.url);
            allResults.push({ url: r.url, name: r.name || '', snippet: r.snippet || '', host_name: r.host_name || '' });
          }
        } else {
          log('search', '0 نتیجه', 'warn');
        }
      } catch (err: any) {
        const is429 = err?.message?.includes('429');
        if (is429) {
          rateLimited = true;
          log('search', 'Rate limited — switching to page_reader fallback', 'warn');
        } else {
          log('search', `خطا: ${err?.message?.substring(0, 60) || 'unknown'}`, 'error');
        }
      }
    }

    // ── Phase 2: Fallback to page_reader on Codal search API ──
    if (allResults.length === 0 && !rateLimited) {
      log('search', 'تلاش مجدد با page_reader روی API کدال...');
      try {
        const encoded = encodeURIComponent(trimmedSymbol);
        const codalApiUrl = `https://search.codal.ir/api/search/v2/q?Symbol=${encoded}&LetterType=6&Category=1&Audited=true&NotAudited=true&search=true&PageNumber=1&Length=50`;
        const pageResult = await safeInvoke(zai, 'page_reader', { url: codalApiUrl }, 2);

        if (pageResult?.data?.html) {
          const xmlText = pageResult.data.html;
          // Parse XML
          const regex = /<(?:codalletterheaderdto|CodalLetterHeaderDto)>([\s\S]*?)<\/(?:codalletterheaderdto|CodalLetterHeaderDto)>/gi;
          const tagExtract = (block: string, tag: string) => {
            const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i'));
            return m ? m[1].replace(/&amp;/g, '&').trim() : '';
          };
          let match;
          while ((match = regex.exec(xmlText)) !== null) {
            const block = match[1];
            const get = (tag: string) => tagExtract(block, tag) || tagExtract(block, tag.toLowerCase());
            const url = get('url') || get('Url');
            if (url && !seenUrls.has(url)) {
              seenUrls.add(url);
              allResults.push({
                url: url.startsWith('http') ? url : `https://codal.ir${url}`,
                name: get('title') || get('Title'),
                snippet: `${get('companyname') || ''} — ${get('symbol') || ''}`,
                host_name: 'codal.ir',
              });
            }
          }
          log('search', `${allResults.length} گزارش از API کدال استخراج شد`, allResults.length > 0 ? 'success' : 'warn');
        }
      } catch (err: any) {
        const is429 = err?.message?.includes('429');
        log('search', `page_reader failed: ${is429 ? 'Rate limited' : err?.message?.substring(0, 60)}`, is429 ? 'warn' : 'error');
        if (is429) rateLimited = true;
      }
    }

    log('search', `مجموع ${allResults.length} نتیجه خام`, allResults.length > 0 ? 'success' : 'warn');

    if (allResults.length === 0) {
      const msg = rateLimited
        ? 'سرویس جستجو موقتاً در دسترس نیست (Rate Limit). لطفاً ۱-۲ دقیقه دیگر تلاش کنید.'
        : 'هیچ گزارشی یافت نشد. نماد را بررسی کنید.';
      log('done', msg, 'error');
      return NextResponse.json({
        symbol: trimmedSymbol,
        companyName: trimmedSymbol,
        reports: [],
        logs,
        totalRaw: 0,
        totalFinal: 0,
        rateLimited,
        duration: Date.now() - startTime,
      });
    }

    // ── Phase 3: Filter & classify ──
    log('filter', 'فیلتر و طبقه‌بندی...');
    const codalReports: CrawledReport[] = allResults
      .filter(r => {
        const u = r.url.toLowerCase();
        const n = (r.name + ' ' + r.snippet).toLowerCase();
        const s = trimmedSymbol.toLowerCase();
        return u.includes('codal.ir') && (u.includes(s) || n.includes(s));
      })
      .map(r => {
        const cls = classifyReport(r.name, r.snippet);
        return {
          title: r.name.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim(),
          url: r.url,
          date: extractDate(r.url, r.snippet),
          source: r.host_name || 'codal.ir',
          snippet: r.snippet,
          ...cls,
        };
      });

    log('filter', `${codalReports.length} گزارش از کدال`, codalReports.length > 0 ? 'success' : 'warn');

    // Dedup & sort
    const seen = new Set<string>();
    const sorted = codalReports
      .filter(r => { const k = r.url.replace(/\/$/, ''); if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => {
        if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
        if (a.date && b.date) return b.date.localeCompare(a.date);
        if (a.date) return -1;
        return 0;
      })
      .slice(0, maxResults);

    log('done', `کرال تکمیل — ${sorted.length} گزارش نهایی`, 'success');

    // Company name
    let companyName = trimmedSymbol;
    if (!rateLimited) {
      try {
        const cr = await safeInvoke(zai, 'web_search', { query: `${trimmedSymbol} tsetmc شرکت بورس`, num: 3 }, 0);
        if (Array.isArray(cr) && cr[0]?.snippet) {
          const m = cr[0].snippet.match(/([\u0600-\u06FF]{3,30}(?:\s[\u0600-\u06FF]{3,30}){0,2})/);
          if (m && m[1].length > 5) companyName = m[1].trim();
        }
      } catch { /* skip */ }
    }

    const responseData = {
      symbol: trimmedSymbol,
      companyName,
      reports: sorted,
      totalRaw: allResults.length,
      totalFinal: sorted.length,
      rateLimited: false,
    };

    // Cache results
    setCached(key, responseData);

    return NextResponse.json({
      ...responseData,
      logs,
      duration: Date.now() - startTime,
    });

  } catch (error) {
    const msg = error instanceof Error ? error.message : 'خطای نامشخص';
    log('error', msg, 'error');
    return NextResponse.json({
      error: true,
      message: msg,
      logs,
      duration: Date.now() - startTime,
    }, { status: 500 });
  }
}