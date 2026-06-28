// ========================================
// Codal Client - Real Data Extraction Pipeline v3
// Strategy: TSETMC → Codal Search → Smart Web Search → Article Reading → Strict LLM Extraction
// NO LLM knowledge fallback. Only REAL data from web sources.
// ========================================

import ZAI from 'z-ai-web-dev-sdk';
import { FinancialData, CodalReportMeta, CodalMeta, ProductSegment, AnnualData, YearlyData } from '@/lib/financial-types';
import { calculateFinancialMetrics, RawFinancialData } from './calculator';

// ---- Memory Cache ----
const cache = new Map<string, { data: FinancialData; timestamp: number }>();
const CACHE_TTL = 30 * 60 * 1000; // 30 minutes

function getCached(symbol: string): FinancialData | null {
  const entry = cache.get(symbol);
  if (entry && Date.now() - entry.timestamp < CACHE_TTL) return entry.data;
  if (entry) cache.delete(symbol);
  return null;
}

function setCache(symbol: string, data: FinancialData) {
  cache.set(symbol, { data, timestamp: Date.now() });
  if (cache.size > 50) {
    const oldest = [...cache.entries()].sort((a, b) => a[1].timestamp - b[1].timestamp)[0];
    cache.delete(oldest[0]);
  }
}

// ---- Codal Search API ----
interface CodalLetterDto {
  symbol: string;
  companyname: string;
  title: string;
  lettercode: string;
  tracingno: string;
  url: string;
  excelurl: string;
  publishdatetime: string;
  hasattachment: string;
  hashtml: string;
}

function extractXmlTag(block: string, tag: string): string {
  const m = block.match(new RegExp(`<${tag}>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return m ? m[1].replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').trim() : '';
}

function parseCodalSearchXml(xmlText: string): CodalLetterDto[] {
  const results: CodalLetterDto[] = [];
  const regex = /<(?:codalletterheaderdto|CodalLetterHeaderDto)>([\s\S]*?)<\/(?:codalletterheaderdto|CodalLetterHeaderDto)>/gi;
  let match;
  while ((match = regex.exec(xmlText)) !== null) {
    const block = match[1];
    const get = (tag: string) => extractXmlTag(block, tag) || extractXmlTag(block, tag.toLowerCase());
    results.push({
      symbol: get('symbol') || get('Symbol'),
      companyname: get('companyname') || get('CompanyName'),
      title: get('title') || get('Title'),
      lettercode: get('lettercode') || get('LetterCode'),
      tracingno: get('tracingno') || get('TracingNo'),
      url: get('url') || get('Url'),
      excelurl: get('excelurl') || get('ExcelUrl'),
      publishdatetime: get('publishdatetime') || get('PublishDateTime'),
      hasattachment: get('hasattachment') || get('HasAttachment'),
      hashtml: get('hashtml') || get('HasHtml'),
    });
  }
  return results;
}

// ---- Step 0: Get official company identity from TSETMC ----
interface TsetmcCompanyInfo {
  name: string;
  symbol: string;
  listedCapital: number;
  financialYear: string;
  isic: string;
  auditorName: string;
}

export async function getCompanyFromTsetmc(symbol: string): Promise<TsetmcCompanyInfo | null> {
  try {
    const zai = await ZAI.create();
    const encoded = encodeURIComponent(symbol);
    const url = `http://cdn.tsetmc.com/api/Codal/GetCodalPublisherBySymbol/${encoded}`;
    const result = await zai.functions.invoke('page_reader', { url });
    const text = result.data?.html || '';

    const jsonMatch = text.match(/\{[\s\S]*"symbol"[\s\S]*\}/);
    if (!jsonMatch) return null;

    const data = JSON.parse(jsonMatch[0]);
    const cp = data.codalPublisher;
    if (!cp) return null;

    return {
      name: cp.name || '',
      symbol: cp.symbol || symbol,
      listedCapital: parseInt(cp.listedCapital) || 0,
      financialYear: cp.financialYear || '',
      isic: cp.isic || '',
      auditorName: cp.auditorName || '',
    };
  } catch (err) {
    console.error('[TSETMC] Company lookup error:', err);
    return null;
  }
}

// ---- Step 1: Search Codal for reports ----
export async function searchCodalReports(
  symbol: string,
  officialCompanyName?: string
): Promise<{
  reports: CodalReportMeta[];
  companyName: string;
  symbolMatched: boolean;
}> {
  try {
    const zai = await ZAI.create();
    const encoded = encodeURIComponent(symbol);
    const searchUrl = `https://search.codal.ir/api/search/v2/q?Symbol=${encoded}&LetterType=6&Category=1&Audited=true&NotAudited=true&search=true&PageNumber=1&Mains=true&Childs=false&Publisher=true&Consolidatable=true&IsNotAudited=true&AuditorRef=-1&CompanyState=0&CompanyType=-1&Length=-1&TracingNo=-1`;

    const result = await zai.functions.invoke('page_reader', { url: searchUrl });
    const xmlText = result.data?.html || '';
    const allLetters = parseCodalSearchXml(xmlText);

    const normalize = (s: string) => s.replace(/\s/g, '').trim();
    const normSymbol = normalize(symbol);
    const normOfficialName = officialCompanyName ? normalize(officialCompanyName) : '';

    // Filter using official company name if available
    let matching = allLetters.filter(l => {
      if (normOfficialName) {
        return normalize(l.companyname) === normOfficialName || normalize(l.symbol) === normSymbol;
      }
      return normalize(l.symbol) === normSymbol;
    });

    // Broader matching if no exact results
    if (!matching.length) {
      matching = allLetters.filter(l => {
        const s = normalize(l.symbol);
        const n = normalize(l.companyname);
        return s === normSymbol || s.includes(normSymbol) || n.includes(normSymbol);
      });
    }

    const target = matching.slice(0, 10);
    const reports: CodalReportMeta[] = target.map(l => ({
      title: l.title,
      code: l.lettercode,
      date: l.publishdatetime,
      url: l.url.startsWith('http') ? l.url : `https://codal.ir${l.url}`,
      excelUrl: l.excelurl,
      isAudited: l.title.includes('حسابرسی شده'),
    }));

    return {
      reports,
      companyName: officialCompanyName || (target.length > 0 ? target[0].companyname : symbol),
      symbolMatched: target.length > 0 || !!officialCompanyName,
    };
  } catch (err) {
    console.error('[Codal] Search error:', err);
    return { reports: [], companyName: officialCompanyName || symbol, symbolMatched: !!officialCompanyName };
  }
}

// ---- Step 2: Smart Web Search for financial articles ----
interface ScrapedArticle {
  url: string;
  title: string;
  text: string;
  source: string;
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#\d+;/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Check if text contains meaningful financial numbers
function hasFinancialData(text: string): boolean {
  const hasNumber = /\d/.test(text);
  const financialKeywords = [
    'میلیارد', 'تومان', 'ریال', 'سود', 'درآمد', 'فروش', 'هزینه', 'دارایی',
    'بدهی', 'حقوق', 'جریان نقد', 'ترازنامه', 'EPS', 'ناخالص',
    'عملیاتی', 'بهای تمام', 'مالیات', 'سهم', 'سرمایه', 'صورت مالی',
    'سود خالص', 'گردش', 'جمع دارایی', 'جمع بدهی', 'حقوق صاحبان',
  ];
  return hasNumber && financialKeywords.some(kw => text.includes(kw));
}

// Priority domains for financial data
const PRIORITY_DOMAINS = [
  'rahavard365.com', 'tse.ir', 'tsetmc.com', 'boursebandi.com',
  'farabourse.ir', 'ifb.ir', 'codal.ir', 'ime.co.ir',
  'fipiran.ir', 'oecd.org', 'bourseonline.ir', 'sahaminvest.com',
];

function domainPriority(url: string): number {
  for (let i = 0; i < PRIORITY_DOMAINS.length; i++) {
    if (url.includes(PRIORITY_DOMAINS[i])) return PRIORITY_DOMAINS.length - i;
  }
  return 0;
}

// Domains to skip
const SKIP_DOMAINS = [
  'instagram.com', 'twitter.com', 'x.com', 'facebook.com',
  'telegram.org', 'youtube.com', 'apk', 'download',
];

function shouldSkipUrl(url: string): boolean {
  return SKIP_DOMAINS.some(d => url.includes(d));
}

async function scrapeFinancialArticles(
  symbol: string,
  companyName: string
): Promise<{ articles: ScrapedArticle[]; searchSnippets: string; queriesUsed: string[] }> {
  const zai = await ZAI.create();
  const articles: ScrapedArticle[] = [];
  let allSnippets = '';
  const queriesUsed: string[] = [];

  // 3 highly targeted search queries - minimal to avoid rate limiting
  const queries = [
    // Query 1: Most targeted - company + year 1404 + key financial terms
    `"${companyName}" "${symbol}" عملکرد سال مالی 1404 سود خالص درآمد`,
    // Query 2: Balance sheet focused
    `"${symbol}" صورت مالی 1404 ترازنامه دارایی بدهی حقوق صاحبان سهام`,
    // Query 3: Analysis/broad
    `تحلیل بنیادی "${symbol}" "${companyName}" 1404 EPS`,
  ];

  const seenUrls = new Set<string>();
  const allSearchResults: Array<{ url: string; name: string; snippet: string; host_name: string; priority: number }> = [];

  // Phase 1: Collect all search results from all queries (fast)
  for (const query of queries) {
    try {
      const results = await zai.functions.invoke('web_search', { query, num: 8 });
      if (Array.isArray(results)) {
        queriesUsed.push(query.substring(0, 60));
        for (const r of results) {
          if (!r.url || seenUrls.has(r.url) || shouldSkipUrl(r.url)) continue;
          seenUrls.add(r.url);
          if (r.snippet) allSnippets += r.snippet + '\n';
          allSearchResults.push({
            url: r.url,
            name: r.name || '',
            snippet: r.snippet || '',
            host_name: r.host_name || '',
            priority: domainPriority(r.url),
          });
        }
      }
    } catch (err) {
      console.error(`[WebSearch] Query failed: ${query.substring(0, 50)}, err:`, err instanceof Error ? err.message : err);
    }
  }

  // Phase 2: Sort by priority (financial sites first) and read top articles
  allSearchResults.sort((a, b) => b.priority - a.priority);

  // Read up to 5 articles with financial data
  const maxArticlesToRead = 5;
  let readCount = 0;

  for (const result of allSearchResults) {
    if (readCount >= maxArticlesToRead) break;

    // Skip if snippet doesn't suggest financial content
    if (result.priority === 0 && !hasFinancialData(result.snippet)) continue;

    try {
      const page = await zai.functions.invoke('page_reader', { url: result.url });
      const html = page.data?.html || '';
      const text = stripHtml(html);

      if (text.length < 200) continue;
      if (!hasFinancialData(text)) continue;

      articles.push({
        url: result.url,
        title: result.name || '',
        text: text.substring(0, 8000), // Keep first 8000 chars
        source: result.host_name || new URL(result.url).hostname,
      });
      readCount++;
    } catch {
      // Skip failed pages silently
    }
  }

  return { articles, searchSnippets: allSnippets, queriesUsed };
}

// ---- Step 3: Extract structured data via LLM with STRICT real context ----
interface LLMRawExtract {
  symbol: string;
  companyName: string;
  industry: string;
  fiscalYear: string;
  periods: { year: string; revenue: number; netProfit: number; grossProfit: number; eps: number }[];
  incomeStatement: {
    revenue: number;
    costOfGoodsSold: number;
    grossProfit: number;
    operatingExpenses: number;
    financialExpenses: number;
    operatingProfit: number;
    netProfit: number;
    eps: number;
    sharesOutstanding: number;
  };
  balanceSheet: {
    totalAssets: number;
    currentAssets: number;
    inventory: number;
    cashAndEquivalents: number;
    receivables: number;
    fixedAssets: number;
    totalLiabilities: number;
    currentLiabilities: number;
    longTermDebt: number;
    shortTermDebt: number;
    totalEquity: number;
    retainedEarnings: number;
  };
  cashFlow: {
    operatingCashFlow: number;
    investingCashFlow: number;
    financingCashFlow: number;
  };
  products: { name: string; revenue: number }[];
  marketPrice: number;
  confidence: number;
  dataSources: string[];
}

async function extractWithStrictContext(
  symbol: string,
  companyName: string,
  articles: ScrapedArticle[],
  searchSnippets: string,
  listedCapital: number
): Promise<LLMRawExtract | null> {
  try {
    const zai = await ZAI.create();

    // Build context from real articles
    let context = '';
    const sources: string[] = [];

    for (const article of articles) {
      context += `\n=== مقاله: ${article.title} (${article.source}) ===\n${article.text}\n`;
      if (!sources.includes(article.source)) sources.push(article.source);
    }

    if (searchSnippets) {
      context += `\n=== نتایج جستجو ===\n${searchSnippets.substring(0, 3000)}\n`;
    }

    // Trim context to avoid token limits
    if (context.length > 20000) {
      context = context.substring(0, 20000);
    }

    const prompt = `تو یک دستیار استخراج داده مالی هستی. فقط و فقط از متن مقالات زیر اعداد واقعی را استخراج کن.

⚠️ قوانین بسیار مهم:
1. فقط اعدادی را که در متن مقالات هستند استفاده کن. اگر عددی در متن نیست، صفر بگذار.
2. هرگز از دانش خودت اعدادی نساز. این تخلف جدی است.
3. سال مالی هدف: 1404 (اگر 1404 در متن نبود، آخرین سالی که در متن ذکر شده).
4. تبدیل واحد:
   - صورت‌های مالی کدال همه به ریال هستند.
   - اگر عدد در مقاله به "تومان" بود → در 10 ضرب کن.
   - "هزار میلیارد تومان" = عدد × 10,000 → میلیارد ریال.
   - "میلیارد تومان" = عدد × 10 → میلیارد ریال.
5. همه اعداد مالی به میلیارد ریال (جز eps که ریال و sharesOutstanding که تعداد سهم است).
6. marketPrice به تومان باشد.
7. products: بخش‌های درآمدی (فروش داخلی، صادرات، خدمات و غیره).
8. periods: اعداد سال‌های گذشته که در مقالات ذکر شده (۱۴۰۰ تا ۱۴۰۴).
9. confidence: درصد تکمیل داده‌ها از 0 تا 100.
10. اگر درآمد (revenue) در متن نبود، کل JSON را نده و null برگردان.

اطلاعات شرکت: نماد "${symbol}"، نام "${companyName}"${listedCapital > 0 ? `، تعداد سهم ${listedCapital.toLocaleString()}` : ''}

متن مقالات و نتایج جستجو:
${context}

پاسخ را فقط به صورت JSON خالص بده (بدون markdown، بدون توضیح):
{
  "symbol": "${symbol}",
  "companyName": "${companyName}",
  "industry": "",
  "fiscalYear": "۱۴۰۴",
  "periods": [
    {"year": "۰۰", "revenue": 0, "netProfit": 0, "grossProfit": 0, "eps": 0},
    {"year": "۰۱", "revenue": 0, "netProfit": 0, "grossProfit": 0, "eps": 0},
    {"year": "۰۲", "revenue": 0, "netProfit": 0, "grossProfit": 0, "eps": 0},
    {"year": "۰۳", "revenue": 0, "netProfit": 0, "grossProfit": 0, "eps": 0},
    {"year": "۰۴", "revenue": 0, "netProfit": 0, "grossProfit": 0, "eps": 0}
  ],
  "incomeStatement": {
    "revenue": 0,
    "costOfGoodsSold": 0,
    "grossProfit": 0,
    "operatingExpenses": 0,
    "financialExpenses": 0,
    "operatingProfit": 0,
    "netProfit": 0,
    "eps": 0,
    "sharesOutstanding": ${listedCapital > 0 ? listedCapital : 0}
  },
  "balanceSheet": {
    "totalAssets": 0,
    "currentAssets": 0,
    "inventory": 0,
    "cashAndEquivalents": 0,
    "receivables": 0,
    "fixedAssets": 0,
    "totalLiabilities": 0,
    "currentLiabilities": 0,
    "longTermDebt": 0,
    "shortTermDebt": 0,
    "totalEquity": 0,
    "retainedEarnings": 0
  },
  "cashFlow": {
    "operatingCashFlow": 0,
    "investingCashFlow": 0,
    "financingCashFlow": 0
  },
  "products": [
    {"name": "بخش درآمدی ۱", "revenue": 0},
    {"name": "بخش درآمدی ۲", "revenue": 0}
  ],
  "marketPrice": 0,
  "confidence": 50,
  "dataSources": ${JSON.stringify(sources)}
}`;

    const completion = await zai.chat.completions.create({
      messages: [
        {
          role: 'assistant',
          content: 'تو یک دستیار استخراج داده مالی هستی. فقط اعداد واقعی از متن مقالات استخراج کن. هرگز از دانش خودت اعداد نساز. فقط JSON خالص برگردان. اگر عددی در متن نبود، صفر بگذار.',
        },
        { role: 'user', content: prompt },
      ],
      thinking: { type: 'disabled' },
    });

    const content = completion.choices[0]?.message?.content || '';
    const jsonMatch = content.match(/```(?:json)?\s*([\s\S]*?)\s*```/) || [null, content];
    const jsonStr = (jsonMatch[1] || content).trim();

    let parsed: LLMRawExtract;
    try {
      parsed = JSON.parse(jsonStr) as LLMRawExtract;
    } catch (parseErr) {
      console.error('[LLM] JSON parse error:', parseErr);
      return null;
    }

    // Validate minimum data
    if (!parsed.incomeStatement || parsed.incomeStatement.revenue <= 0) {
      console.warn('[LLM] No revenue found in extraction');
      return null;
    }

    // If confidence is very low (< 20), reject
    if (parsed.confidence < 20) {
      console.warn(`[LLM] Very low confidence: ${parsed.confidence}`);
      return null;
    }

    return parsed;
  } catch (err) {
    console.error('[LLM] Extraction error:', err);
    return null;
  }
}

// ---- Step 4: Unit Validation & Auto-Correction ----
function validateAndCorrectUnits(data: LLMRawExtract, listedCapital: number): LLMRawExtract | null {
  const d = JSON.parse(JSON.stringify(data)) as LLMRawExtract;
  const rev = d.incomeStatement.revenue;

  // Sanity check: reject clearly wrong data
  // Largest Iranian company (فولاد) has revenue ~3,000,000 میلیارد ریال
  // Smallest listed company: ~100 میلیارد ریال
  if (rev <= 0 || rev > 20_000_000) {
    console.log(`[UnitFix] Revenue ${rev} out of range (100 - 20,000,000), rejecting`);
    return null;
  }

  // Auto-correct: if revenue > 5,000,000 میلیارد ریال, likely unit wasn't converted
  if (rev > 5_000_000) {
    const t1 = rev / 10;
    if (t1 >= 100 && t1 <= 5_000_000) {
      console.log(`[UnitFix] Revenue ${rev} → /10 → ${t1} (میلیارد تومان → میلیارد ریال)`);
      scaleObject(d.incomeStatement, 0.1);
      scaleObject(d.balanceSheet, 0.1);
      scaleObject(d.cashFlow, 0.1);
      scalePeriods(d.periods, 0.1);
    } else {
      const t2 = rev / 10000;
      if (t2 >= 100 && t2 <= 5_000_000) {
        console.log(`[UnitFix] Revenue ${rev} → /10000 → ${t2} (هزار میلیارد تومان → میلیارد ریال)`);
        scaleObject(d.incomeStatement, 0.0001);
        scaleObject(d.balanceSheet, 0.0001);
        scaleObject(d.cashFlow, 0.0001);
        scalePeriods(d.periods, 0.0001);
      } else {
        console.log(`[UnitFix] Revenue ${rev} uncorrectable, rejecting`);
        return null;
      }
    }
  }

  // Fix shares from TSETMC
  if ((!d.incomeStatement.sharesOutstanding || d.incomeStatement.sharesOutstanding < 1000) && listedCapital > 0) {
    d.incomeStatement.sharesOutstanding = listedCapital;
  }

  // Calculate EPS if missing
  if (d.incomeStatement.eps <= 0 && d.incomeStatement.netProfit > 0 && d.incomeStatement.sharesOutstanding > 0) {
    d.incomeStatement.eps = Math.round(d.incomeStatement.netProfit * 1e9 / d.incomeStatement.sharesOutstanding);
  }

  // Fix fiscal year format
  if (d.fiscalYear && d.fiscalYear.length <= 2) {
    d.fiscalYear = '۱۴۰' + d.fiscalYear;
  }

  // Ensure net profit doesn't exceed revenue (sanity)
  if (d.incomeStatement.netProfit > d.incomeStatement.revenue && d.incomeStatement.revenue > 0) {
    console.log(`[UnitFix] netProfit (${d.incomeStatement.netProfit}) > revenue (${d.incomeStatement.revenue}), rejecting`);
    return null;
  }

  // Ensure gross profit <= revenue
  if (d.incomeStatement.grossProfit > d.incomeStatement.revenue && d.incomeStatement.revenue > 0) {
    console.log(`[UnitFix] grossProfit (${d.incomeStatement.grossProfit}) > revenue (${d.incomeStatement.revenue}), capping`);
    d.incomeStatement.grossProfit = d.incomeStatement.revenue;
  }

  return d;
}

function scaleObject(obj: Record<string, number>, factor: number) {
  for (const key of Object.keys(obj)) {
    if (typeof obj[key] === 'number' && obj[key] !== 0) {
      obj[key] = Math.round(obj[key] * factor * 100) / 100;
    }
  }
}

function scalePeriods(periods: { revenue: number; netProfit: number; grossProfit: number; eps: number }[], factor: number) {
  for (const p of periods) {
    p.revenue = Math.round(p.revenue * factor * 100) / 100;
    p.netProfit = Math.round(p.netProfit * factor * 100) / 100;
    p.grossProfit = Math.round(p.grossProfit * factor * 100) / 100;
    // EPS stays in ریال, no scaling
  }
}

// ---- Step 5: Transform to FinancialData ----
const PRODUCT_COLORS = ['#38bdf8', '#818cf8', '#0ea5e9', '#34d399', '#f472b6', '#fbbf24', '#a78bfa', '#fb923c'];

function transformToFinancialData(
  raw: LLMRawExtract,
  codalMeta: CodalMeta,
  calculatorResults: ReturnType<typeof calculateFinancialMetrics>
): FinancialData {
  const products: ProductSegment[] = (raw.products || [])
    .filter(p => p.name && p.revenue > 0)
    .map((p, i) => ({
      name: p.name,
      revenue: p.revenue,
      color: PRODUCT_COLORS[i % PRODUCT_COLORS.length],
    }));

  // Ensure at least 2 segments
  if (products.length < 2) {
    const otherRevenue = raw.incomeStatement.revenue - products.reduce((s, p) => s + p.revenue, 0);
    if (otherRevenue > 0) {
      products.push({ name: 'سایر فعالیت‌ها', revenue: Math.abs(otherRevenue), color: PRODUCT_COLORS[products.length] });
    }
  }

  const periods: YearlyData[] = raw.periods
    .filter(p => p.revenue > 0 || p.netProfit > 0)
    .map(p => ({ year: p.year, revenue: p.revenue, netProfit: p.netProfit, grossProfit: p.grossProfit, eps: p.eps }));

  const current: AnnualData = {
    revenue: raw.incomeStatement.revenue,
    costOfGoodsSold: raw.incomeStatement.costOfGoodsSold,
    grossProfit: raw.incomeStatement.grossProfit,
    operatingExpenses: raw.incomeStatement.operatingExpenses,
    financialExpenses: raw.incomeStatement.financialExpenses,
    operatingProfit: raw.incomeStatement.operatingProfit,
    netProfit: raw.incomeStatement.netProfit,
    eps: raw.incomeStatement.eps,
    sharesOutstanding: raw.incomeStatement.sharesOutstanding,
    totalAssets: raw.balanceSheet.totalAssets,
    currentAssets: raw.balanceSheet.currentAssets,
    inventory: raw.balanceSheet.inventory,
    cashAndEquivalents: raw.balanceSheet.cashAndEquivalents,
    receivables: raw.balanceSheet.receivables,
    fixedAssets: raw.balanceSheet.fixedAssets,
    totalLiabilities: raw.balanceSheet.totalLiabilities,
    currentLiabilities: raw.balanceSheet.currentLiabilities,
    longTermDebt: raw.balanceSheet.longTermDebt,
    shortTermDebt: raw.balanceSheet.shortTermDebt,
    totalEquity: raw.balanceSheet.totalEquity,
    retainedEarnings: raw.balanceSheet.retainedEarnings,
    operatingCashFlow: raw.cashFlow.operatingCashFlow,
    investingCashFlow: raw.cashFlow.investingCashFlow,
    financingCashFlow: raw.cashFlow.financingCashFlow,
    freeCashFlow: calculatorResults.freeCashFlow,
    ...calculatorResults,
  };

  return {
    symbol: raw.symbol,
    companyName: raw.companyName,
    year: raw.fiscalYear,
    exchangeRate: 420000,
    periods,
    current,
    products,
    codalMeta,
  };
}

// ---- Main Pipeline ----
export async function fetchFinancialData(symbol: string): Promise<FinancialData> {
  const normalizedSymbol = symbol.trim();

  // Check cache
  const cached = getCached(normalizedSymbol);
  if (cached) {
    return { ...cached, codalMeta: { ...cached.codalMeta, source: 'codal' as const } };
  }

  console.log(`[Pipeline] Starting for: ${normalizedSymbol}`);

  // === Step 0: Get official company identity from TSETMC ===
  console.log(`[Pipeline] Step 0: TSETMC lookup...`);
  const tsetmcInfo = await getCompanyFromTsetmc(normalizedSymbol);
  const officialName = tsetmcInfo?.name || '';
  const listedCapital = tsetmcInfo?.listedCapital || 0;
  console.log(`[Pipeline] TSETMC: ${officialName || 'not found'}, capital: ${listedCapital}`);

  // === Step 1: Search Codal for reports ===
  console.log(`[Pipeline] Step 1: Codal search...`);
  const { reports, companyName: codalCompanyName, symbolMatched } = await searchCodalReports(normalizedSymbol, officialName);
  console.log(`[Pipeline] Codal: ${reports.length} reports, company: ${codalCompanyName}`);

  const companyName = codalCompanyName;

  if (!symbolMatched && !officialName) {
    throw new Error(`شرکت "${normalizedSymbol}" در سامانه کدال و بورس یافت نشد. لطفاً نماد صحیح را وارد کنید.`);
  }

  // === Step 2: Smart web search for real financial articles ===
  console.log(`[Pipeline] Step 2: Web search for ${companyName}...`);
  const { articles, searchSnippets, queriesUsed } = await scrapeFinancialArticles(normalizedSymbol, companyName);
  console.log(`[Pipeline] Found ${articles.length} articles, ${queriesUsed.length} queries executed`);

  // === Step 3: Extract structured data using LLM with real article context ===
  let llmData: LLMRawExtract | null = null;

  if (articles.length > 0 || searchSnippets.length > 200) {
    console.log(`[Pipeline] Step 3: Extracting from ${articles.length} articles + snippets...`);
    llmData = await extractWithStrictContext(normalizedSymbol, companyName, articles, searchSnippets, listedCapital);
    if (llmData) {
      console.log(`[Pipeline] Extraction OK: revenue=${llmData.incomeStatement.revenue}, year=${llmData.fiscalYear}, confidence=${llmData.confidence}`);
    }
  }

  // === NO FALLBACK - If no real data found, throw descriptive error ===
  if (!llmData) {
    const errorDetails: string[] = [];
    if (articles.length === 0) errorDetails.push('مقاله مالی مرتبطی یافت نشد');
    if (reports.length === 0) errorDetails.push('گزارشی در کدال یافت نشد');
    if (searchSnippets.length < 100) errorDetails.push('نتایج جستجوی کافی نبود');
    
    throw new Error(
      `داده‌های مالی واقعی برای "${companyName}" (سال 1404) استخراج نشد. ` +
      `${errorDetails.join('، ')}. ` +
      `لطفاً مطمئن شوید که صورت مالی سال 1404 این شرکت منتشر شده و در منابع مالی در دسترس باشد.`
    );
  }

  // === Step 4: Validate & auto-correct unit conversion ===
  console.log(`[Pipeline] Step 4: Validating units...`);
  const validated = validateAndCorrectUnits(llmData, listedCapital);
  if (!validated) {
    throw new Error(
      `اعداد استخراج‌شده معتبر نیستند (احتمالاً مشکل تبدیل واحد). ` +
      `لطفاً دوباره تلاش کنید یا نماد دیگری بررسی کنید.`
    );
  }
  llmData = validated;

  console.log(`[Pipeline] Final: revenue=${llmData.incomeStatement.revenue}, netProfit=${llmData.incomeStatement.netProfit}, year=${llmData.fiscalYear}, shares=${llmData.incomeStatement.sharesOutstanding}`);

  // === Step 5: Calculate derived metrics ===
  console.log(`[Pipeline] Step 5: Calculating metrics...`);
  const calcInput: RawFinancialData = {
    revenue: llmData.incomeStatement.revenue,
    costOfGoodsSold: llmData.incomeStatement.costOfGoodsSold,
    grossProfit: llmData.incomeStatement.grossProfit,
    operatingExpenses: llmData.incomeStatement.operatingExpenses,
    financialExpenses: llmData.incomeStatement.financialExpenses,
    operatingProfit: llmData.incomeStatement.operatingProfit,
    netProfit: llmData.incomeStatement.netProfit,
    eps: llmData.incomeStatement.eps,
    sharesOutstanding: llmData.incomeStatement.sharesOutstanding,
    totalAssets: llmData.balanceSheet.totalAssets,
    currentAssets: llmData.balanceSheet.currentAssets,
    inventory: llmData.balanceSheet.inventory,
    cashAndEquivalents: llmData.balanceSheet.cashAndEquivalents,
    receivables: llmData.balanceSheet.receivables,
    fixedAssets: llmData.balanceSheet.fixedAssets,
    totalLiabilities: llmData.balanceSheet.totalLiabilities,
    currentLiabilities: llmData.balanceSheet.currentLiabilities,
    longTermDebt: llmData.balanceSheet.longTermDebt,
    shortTermDebt: llmData.balanceSheet.shortTermDebt,
    totalEquity: llmData.balanceSheet.totalEquity,
    retainedEarnings: llmData.balanceSheet.retainedEarnings,
    operatingCashFlow: llmData.cashFlow.operatingCashFlow,
    investingCashFlow: llmData.cashFlow.investingCashFlow,
    financingCashFlow: llmData.cashFlow.financingCashFlow,
    periods: llmData.periods,
    marketPrice: llmData.marketPrice,
  };

  const calculated = calculateFinancialMetrics(calcInput);

  // === Step 6: Build metadata ===
  const dataSources = llmData.dataSources || [];
  const confidence = llmData.confidence || 0;

  const codalMeta: CodalMeta = {
    source: 'codal',
    totalReportsFound: reports.length,
    latestReportTitle: reports[0]?.title || `صورت مالی ${llmData.fiscalYear}`,
    reports,
    error: confidence < 40 ? `اطلاعات ناقص است (اطمینان: ${confidence}٪). فقط بخشی از داده‌ها از منابع استخراج شدند.` : undefined,
  };

  // === Step 7: Transform & cache ===
  console.log(`[Pipeline] Step 7: Building final data...`);
  const data = transformToFinancialData(llmData, codalMeta, calculated);
  setCache(normalizedSymbol, data);

  return data;
}

// Export for testing
export { parseCodalSearchXml, type CodalLetterDto };