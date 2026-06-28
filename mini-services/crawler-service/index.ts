import { Server } from 'socket.io';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { homedir } from 'os';

// ═══════════════════════════════════════════════════════════════
// INDEPENDENT CODAL CRAWLER SERVICE
// Self-contained crawler with WebSocket real-time progress
// ═══════════════════════════════════════════════════════════════

const PORT = 3005;

// ── ZAI Config (independent from Next.js) ──
function loadZaiConfig() {
  const paths = [
    join(process.cwd(), '.z-ai-config'),
    join(homedir(), '.z-ai-config'),
    '/etc/.z-ai-config',
  ];
  for (const p of paths) {
    if (existsSync(p)) {
      try { return JSON.parse(readFileSync(p, 'utf-8')); } catch {}
    }
  }
  return null;
}

const zaiConfig = loadZaiConfig();
if (!zaiConfig) {
  console.error('[CRAWLER] CRITICAL: No ZAI config found. Crawler cannot operate.');
  process.exit(1);
}
console.log('[CRAWLER] ZAI config loaded. Base:', zaiConfig.baseUrl);

// ── Types ──
interface RateLimitInfo {
  dailyRemaining: number;
  dailyLimit: number;
  min10Remaining: number;
  min10Limit: number;
  isDailyExhausted: boolean;
  isMin10Exhausted: boolean;
}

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

interface QueuedRequest {
  symbol: string;
  nocache: boolean;
  addedAt: number;
}

// ── Global State ──
let currentQuota: RateLimitInfo | null = null;
const crawlQueue: QueuedRequest[] = [];
let isProcessing = false;
let totalCrawledToday = 0;

// ── ZAI API Direct Call (no SDK dependency) ──
async function zaiInvoke(functionName: string, args: Record<string, any>): Promise<{
  data: any;
  rateLimit: RateLimitInfo | null;
  status: number;
}> {
  const url = `${zaiConfig!.baseUrl}/functions/invoke`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${zaiConfig!.apiKey}`,
    'X-Z-AI-From': 'Z',
  };
  if (zaiConfig!.chatId) headers['X-Chat-Id'] = zaiConfig!.chatId;
  if (zaiConfig!.userId) headers['X-User-Id'] = zaiConfig!.userId;
  if (zaiConfig!.token) headers['X-Token'] = zaiConfig!.token;

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ function_name: functionName, arguments: args }),
    });

    const dailyRemaining = parseInt(response.headers.get('x-ratelimit-user-daily-remaining') || '-1');
    const dailyLimit = parseInt(response.headers.get('x-ratelimit-user-daily-limit') || '-1');
    const min10Remaining = parseInt(response.headers.get('x-ratelimit-user-10min-remaining') || '-1');
    const min10Limit = parseInt(response.headers.get('x-ratelimit-user-10min-limit') || '-1');

    const rl: RateLimitInfo = {
      dailyRemaining, dailyLimit, min10Remaining, min10Limit,
      isDailyExhausted: dailyRemaining === 0,
      isMin10Exhausted: min10Remaining === 0,
    };
    currentQuota = rl;

    if (!response.ok) {
      const errorBody = await response.text();
      return { data: null, rateLimit: rl, status: response.status };
    }

    const json = await response.json();
    return { data: json?.result, rateLimit: rl, status: 200 };
  } catch (err: any) {
    return { data: null, rateLimit: null, status: 0 };
  }
}

// ── Codal XML Parser (self-contained) ──
interface CodalLetter {
  symbol: string;
  companyname: string;
  title: string;
  lettercode: string;
  tracingno: string;
  url: string;
  excelurl: string;
  publishdatetime: string;
}

function extractTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m ? m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim() : '';
}

function parseCodalXml(xml: string): CodalLetter[] {
  const letters: CodalLetter[] = [];
  const regex = /<Letter>([\s\S]*?)<\/Letter>/gi;
  let match;
  while ((match = regex.exec(xml)) !== null) {
    const block = match[1];
    letters.push({
      symbol: extractTag(block, 'Symbol'),
      companyname: extractTag(block, 'CompanyName'),
      title: extractTag(block, 'Title'),
      lettercode: extractTag(block, 'LetterCode'),
      tracingno: extractTag(block, 'TracingNo'),
      url: extractTag(block, 'Url'),
      excelurl: extractTag(block, 'ExcelUrl'),
      publishdatetime: extractTag(block, 'PublishDateTime'),
    });
  }
  return letters;
}

// ── Report classification ──
function classify(title: string) {
  const isAudited = title.includes('حسابرسی شده') || title.includes('حسابرسی\u200cشده');
  const isConsolidated = title.includes('تلفیقی');
  const isInterim = title.includes('میانی');
  const isAnnual = title.includes('سالانه') || title.includes('پایان دوره');

  let periodType = 'سایر';
  if (isInterim) periodType = 'میانی';
  else if (isAnnual) periodType = 'سالانه';

  let reportType = 'سایر';
  if (title.includes('صورت مالی') || title.includes('صورت\u200cهای مالی')) reportType = 'صورت\u200cهای مالی';
  else if (title.includes('سود و زیان')) reportType = 'سود و زیان';
  else if (title.includes('ترازنامه')) reportType = 'ترازنامه';
  else if (title.includes('جریان نقد') || title.includes('جریان وجوه نقد')) reportType = 'جریان وجوه نقد';
  else if (title.includes('تغییرات') && title.includes('صاحبان')) reportType = 'تغییرات حقوق صاحبان';
  else if (title.includes('تفسیری')) reportType = 'گزارش تفسیری';

  return { reportType, periodType, isAudited, isConsolidated };
}

function codalApiUrl(symbol: string): string {
  return `https://search.codal.ir/api/search/v2/q?Symbol=${encodeURIComponent(symbol)}&LetterType=6&Category=1&Audited=true&NotAudited=true&search=true&PageNumber=1&Length=-1&Mains=true&Childs=true&Publisher=true&Consolidatable=true&IsNotAudited=true&AuditorRef=-1&CompanyState=0&CompanyType=-1`;
}

function parseAndFilter(xml: string, symbol: string): { reports: CrawlReport[]; companyName: string; totalRaw: number } {
  const letters = parseCodalXml(xml);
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
// MAIN CRAWL FUNCTION (Independent)
// ═══════════════════════════════════════════════════════════════
async function crawlSymbol(symbol: string, nocache: boolean, emit: (event: string, data: any) => void) {
  const t0 = Date.now();
  const logs: CrawlLog[] = [];
  const log = (step: string, message: string, status: CrawlLog['status'] = 'info') => {
    const entry = { step, message, status, timestamp: Date.now() - t0 };
    logs.push(entry);
    emit('log', entry);
  };

  try {
    emit('status', { phase: 'starting', symbol });

    // ── Step 1: Check if quota is available ──
    if (currentQuota?.isDailyExhausted) {
      log('quota', 'سهمیه روزانه تمام شده — نمی‌توان کرال کرد', 'error');
      emit('error', {
        message: 'سهمیه روزانه API تمام شده. سیستم به‌صورت خودکار پس از ریست سهمیه تلاش می‌کند.',
        quotaInfo: currentQuota,
        retryAfter: 3600,
      });
      return;
    }

    log('init', `شروع کرال مستقل: ${symbol}`);

    // ── Step 2: Call ZAI page_reader (single call) ──
    log('zai', `فراخوانی page_reader برای ${symbol}...`, 'info');
    emit('status', { phase: 'crawling', method: 'page_reader' });

    const result = await zaiInvoke('page_reader', { url: codalApiUrl(symbol) });

    if (result.rateLimit) {
      log('quota', `سهمیه: روزانه ${result.rateLimit.dailyRemaining}/${result.rateLimit.dailyLimit} | ۱۰ دقیقه‌ای ${result.rateLimit.min10Remaining}`,
        result.rateLimit.isDailyExhausted ? 'error' : 'info');
    }

    if (result.rateLimit?.isDailyExhausted) {
      log('zai', 'سهمیه روزانه تمام شد', 'error');
      emit('error', {
        message: 'سهمیه روزانه تمام شد. سیستم پس از ریست تلاش مجدد خواهد کرد.',
        quotaInfo: result.rateLimit,
        retryAfter: 3600,
      });
      return;
    }

    if (result.status === 200 && result.data) {
      const html = result.data?.data?.html || result.data?.html || '';
      if (html) {
        log('parse', 'پاسخ دریافت شد — تجزیه XML کدال...', 'info');
        const parsed = parseAndFilter(html, symbol);
        log('parse', `${parsed.totalRaw} نتیجه خام | ${parsed.reports.length} گزارش مطابق`,
          parsed.reports.length > 0 ? 'success' : 'warn');

        if (parsed.reports.length > 0) {
          totalCrawledToday++;
          log('done', `✓ کرال موفق — ${parsed.reports.length} گزارش واقعی از کدال`, 'success');
          emit('success', {
            symbol,
            companyName: parsed.companyName,
            reports: parsed.reports,
            totalRaw: parsed.totalRaw,
            totalFinal: parsed.reports.length,
            duration: Date.now() - t0,
            crawlMethod: 'page_reader',
            quotaInfo: result.rateLimit,
          });
          return;
        }
      }
    }

    // ── Step 3: Try web_search ──
    log('zai', `page_reader ناموفق (status: ${result.status}) — تلاش web_search`, 'warn');
    emit('status', { phase: 'crawling', method: 'web_search' });

    const searchResult = await zaiInvoke('web_search', {
      query: `site:codal.ir ${symbol} گزارش مالی`,
      num: 20,
    });

    if (searchResult.status === 200 && searchResult.data) {
      const items = searchResult.data?.data?.results || searchResult.data?.data?.items || searchResult.data?.results || [];
      if (Array.isArray(items) && items.length > 0) {
        const allReports: CrawlReport[] = [];
        for (const item of items) {
          const url = item.url || item.link || '';
          const title = item.title || '';
          const snippet = item.snippet || item.description || '';
          if (!url.includes('codal.ir')) continue;
          const cls = classify(title || snippet);
          allReports.push({
            title: title || snippet || 'گزارش کدال', url, excelUrl: null,
            letterCode: '', tracingNo: '',
            date: item.date || item.publishedDate || '',
            symbol, companyName: symbol,
            reportType: cls.reportType, periodType: cls.periodType,
            isAudited: cls.isAudited, isConsolidated: cls.isConsolidated,
          });
        }

        if (allReports.length > 0) {
          allReports.sort((a, b) => {
            if (a.isAudited !== b.isAudited) return a.isAudited ? -1 : 1;
            return (b.date || '').localeCompare(a.date || '');
          });
          totalCrawledToday++;
          log('search', `${allReports.length} لینک کدال از جستجو`, 'success');
          log('done', `✓ کرال موفق از جستجو — ${allReports.length} گزارش`, 'success');
          emit('success', {
            symbol, companyName: symbol, reports: allReports,
            totalRaw: items.length, totalFinal: allReports.length,
            duration: Date.now() - t0, crawlMethod: 'web_search',
            quotaInfo: searchResult.rateLimit,
          });
          return;
        }
      }
    }

    // ── Step 4: Direct fetch (best effort) ──
    log('direct', 'تلاش مستقیم به API کدال...', 'info');
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 6000);
      const resp = await fetch(codalApiUrl(symbol), { signal: controller.signal });
      clearTimeout(timeout);
      if (resp.ok) {
        const xml = await resp.text();
        if (xml && xml.length > 50) {
          const parsed = parseAndFilter(xml, symbol);
          if (parsed.reports.length > 0) {
            log('direct', `✓ موفق — ${parsed.reports.length} گزارش`, 'success');
            log('done', `✓ کرال موفق — ${parsed.reports.length} گزارش`, 'success');
            emit('success', {
              symbol, companyName: parsed.companyName, reports: parsed.reports,
              totalRaw: parsed.totalRaw, totalFinal: parsed.reports.length,
              duration: Date.now() - t0, crawlMethod: 'direct', quotaInfo: null,
            });
            return;
          }
        }
      }
    } catch {}
    log('direct', 'دسترسی مستقیم ناموفق', 'warn');

    // ── ALL FAILED ──
    log('done', 'تمام روش‌ها ناموفق بودند', 'error');
    emit('error', {
      message: 'خطا در دریافت اطلاعات. سیستم تلاش مجدد خواهد کرد.',
      quotaInfo: currentQuota,
      retryAfter: 120,
    });

  } catch (err: any) {
    log('error', `خطای سیستمی: ${err?.message || err}`, 'error');
    emit('error', {
      message: 'خطای سیستمی در کرالر.',
      quotaInfo: currentQuota,
      retryAfter: 60,
    });
  }
}

// ═══════════════════════════════════════════════════════════════
// WEBSOCKET SERVER
// ═══════════════════════════════════════════════════════════════
const io = new Server({
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingInterval: 10000,
  pingTimeout: 5000,
});

io.on('connection', (socket) => {
  console.log('[CRAWLER] Client connected:', socket.id);

  // Send current quota status on connect
  socket.emit('quota', currentQuota);
  socket.emit('stats', { totalCrawledToday, queueLength: crawlQueue.length });

  // ── Crawl request ──
  socket.on('crawl', async (data: { symbol: string; nocache?: boolean }) => {
    const { symbol, nocache } = data;
    if (!symbol?.trim()) {
      socket.emit('error', { message: 'نماد را وارد کنید' });
      return;
    }

    const sym = symbol.trim();
    console.log(`[CRAWLER] Crawl request: ${sym} (nocache: ${!!nocache})`);

    // Add to queue
    crawlQueue.push({ symbol: sym, nocache: !!nocache, addedAt: Date.now() });
    socket.emit('queued', { position: crawlQueue.length });

    // Process queue
    processQueue(socket);
  });

  // ── Get quota status ──
  socket.on('get_quota', () => {
    socket.emit('quota', currentQuota);
  });

  socket.on('disconnect', () => {
    console.log('[CRAWLER] Client disconnected:', socket.id);
  });
});

// ── Queue processor (one at a time) ──
let activeSocket: any = null;

async function processQueue(socket: any) {
  if (isProcessing || crawlQueue.length === 0) return;
  isProcessing = true;
  activeSocket = socket;

  while (crawlQueue.length > 0) {
    const req = crawlQueue.shift()!;
    console.log(`[CRAWLER] Processing: ${req.symbol} (queue: ${crawlQueue.length})`);

    // Check quota before each crawl
    if (currentQuota?.isDailyExhausted) {
      socket.emit('error', {
        message: 'سهمیه روزانه تمام شده.',
        quotaInfo: currentQuota,
        retryAfter: 3600,
      });
      // Put remaining items back? No — just stop processing
      break;
    }

    await crawlSymbol(req.symbol, req.nocache, (event, data) => {
      // Emit to ALL connected clients (not just the requester)
      io.emit(event, data);
    });

    // Small delay between queue items to respect rate limits
    if (crawlQueue.length > 0) {
      await new Promise(r => setTimeout(r, 2000));
    }
  }

  isProcessing = false;
  activeSocket = null;
  console.log('[CRAWLER] Queue empty / processing stopped');
}

io.listen(PORT);
console.log(`[CRAWLER] ══════════════════════════════════════`);
console.log(`[CRAWLER] Independent Codal Crawler Service`);
console.log(`[CRAWLER] Port: ${PORT}`);
console.log(`[CRAWLER] Status: READY`);
console.log(`[CRAWLER] ══════════════════════════════════════`);
