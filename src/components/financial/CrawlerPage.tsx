'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText,
  ExternalLink,
  Filter,
  ChevronDown,
  ChevronUp,
  XCircle,
  RefreshCw,
  Calendar,
  Shield,
  Layers,
  Search,
  ArrowRight,
  BarChart3,
  Loader2,
  Terminal,
  Radio,
  Globe,
  Database,
  CheckCircle2,
  AlertTriangle,
  Zap,
  Copy,
  Clock,
  Download,
  Settings,
  Wrench,
  X,
  Code,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

// ── Types ──
interface CrawledReport {
  title: string;
  url: string;
  excelUrl: string;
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

interface CrawlLog {
  step: string;
  message: string;
  status: 'info' | 'success' | 'warn' | 'error';
  timestamp: number;
}

interface CrawlerPageProps {
  initialSymbol?: string;
}

type SortField = 'date' | 'title' | 'reportType';
type SortDir = 'asc' | 'desc';

// ── Color maps ──
const REPORT_TYPE_COLORS: Record<string, string> = {
  'صورت\u200cهای مالی': 'rgba(56,189,248,0.15)',
  'سود و زیان': 'rgba(52,211,153,0.15)',
  'ترازنامه': 'rgba(251,191,36,0.15)',
  'جریان وجوه نقد': 'rgba(168,85,247,0.15)',
  'تغییرات حقوق صاحبان': 'rgba(248,113,113,0.15)',
  'گزارش تفسیری': 'rgba(56,189,248,0.1)',
  'یادداشت و پیوست': 'rgba(148,163,184,0.1)',
  'اطلاعات پایه': 'rgba(251,191,36,0.1)',
  'سایر': 'rgba(148,163,184,0.08)',
};

const REPORT_TYPE_TEXT_COLORS: Record<string, string> = {
  'صورت\u200cهای مالی': 'var(--c-blue)',
  'سود و زیان': 'var(--c-green)',
  'ترازنامه': 'var(--c-yellow)',
  'جریان وجوه نقد': '#a855f7',
  'تغییرات حقوق صاحبان': 'var(--c-red)',
  'گزارش تفسیری': 'var(--c-blue)',
  'یادداشت و پیوست': 'var(--text-sub)',
  'اطلاعات پایه': 'var(--c-yellow)',
  'سایر': 'var(--text-sub)',
};

const LOG_STATUS_STYLES: Record<string, { color: string; icon: React.ElementType }> = {
  info: { color: 'var(--c-blue)', icon: Radio },
  success: { color: 'var(--c-green)', icon: CheckCircle2 },
  warn: { color: 'var(--c-yellow)', icon: AlertTriangle },
  error: { color: 'var(--c-red)', icon: XCircle },
};

// ── Cloudflare Worker Code Template ──
const CLOUDFLARE_WORKER_CODE = `// Cloudflare Worker — Deploy at workers.cloudflare.com (FREE)
// 1. Go to workers.cloudflare.com → Create Worker
// 2. Paste this code → Deploy
// 3. Copy the worker URL and paste it above

export default {
  async fetch(request) {
    const url = new URL(request.url);
    const target = url.searchParams.get('url');
    if (!target) return new Response('Missing ?url= parameter', { status: 400 });
    try {
      const resp = await fetch(target);
      const headers = new Headers(resp.headers);
      headers.set('Access-Control-Allow-Origin', '*');
      return new Response(resp.body, { status: resp.status, headers });
    } catch (e) {
      return new Response('Proxy error: ' + e.message, { status: 502 });
    }
  }
}`;

// ── Main Component ──
export default function CrawlerPage({ initialSymbol }: CrawlerPageProps) {
  const router = useRouter();
  const hasAutoSearched = useRef(false);
  const logContainerRef = useRef<HTMLDivElement>(null);
  const autoScrollRef = useRef(true);

  // Search state
  const [searchQuery, setSearchQuery] = useState(initialSymbol || '');
  const [crawling, setCrawling] = useState(false);
  const [activeSymbol, setActiveSymbol] = useState('');
  const [companyName, setCompanyName] = useState('');

  // Data
  const [reports, setReports] = useState<CrawledReport[]>([]);
  const [logs, setLogs] = useState<CrawlLog[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [totalRaw, setTotalRaw] = useState(0);
  const [totalFinal, setTotalFinal] = useState(0);
  const [retryCountdown, setRetryCountdown] = useState(0);
  const retryTimerRef = useRef<NodeJS.Timeout | null>(null);
  const [quotaInfo, setQuotaInfo] = useState<{ dailyRemaining: number; dailyLimit: number; min10Remaining: number; isDailyExhausted: boolean; isMin10Exhausted: boolean } | null>(null);
  const [cachedAt, setCachedAt] = useState<string | null>(null);
  const [crawlMethod, setCrawlMethod] = useState<string | null>(null);

  // Filters
  const [searchFilter, setSearchFilter] = useState('');
  const [auditedFilter, setAuditedFilter] = useState<'all' | 'audited' | 'not-audited'>('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'سالانه' | 'میانی' | 'سایر'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [showTerminal, setShowTerminal] = useState(true);

  // Proxy settings
  const [showProxySettings, setShowProxySettings] = useState(false);
  const [proxyUrl, setProxyUrl] = useState('');
  const [proxyLabel, setProxyLabel] = useState('');
  const [proxyConfigured, setProxyConfigured] = useState(false);
  const [proxySaving, setProxySaving] = useState(false);
  const [proxyTesting, setProxyTesting] = useState(false);
  const [proxyTestResult, setProxyTestResult] = useState<{ok: boolean; message: string; latency?: number} | null>(null);

  // Auto-scroll logs
  useEffect(() => {
    if (autoScrollRef.current && logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [logs]);

  // Load proxy config on mount
  useEffect(() => {
    fetch('/api/proxy')
      .then(res => res.json())
      .then(data => {
        if (data && data.configured) {
          setProxyConfigured(true);
          setProxyUrl(data.url || '');
          setProxyLabel(data.label || '');
        }
      })
      .catch(() => {});
  }, []);

  // ── Crawl function ──
  const doCrawl = useCallback(async (query?: string) => {
    const q = (query || searchQuery).trim();
    if (!q) return;

    if (retryTimerRef.current) { clearInterval(retryTimerRef.current); retryTimerRef.current = null; }
    setRetryCountdown(0);

    setCrawling(true);
    setError(null);
    setReports([]);
    setLogs([]);
    setTotalRaw(0);
    setTotalFinal(0);
    setDuration(0);
    setActiveSymbol(q);
    setCompanyName(q);
    setShowTerminal(true);

    try {
      const res = await fetch(`/api/crawl/reports?symbol=${encodeURIComponent(q)}`);
      const json = await res.json();

      setLogs(json.logs || []);
      setDuration(json.duration || 0);

      // Quota info
      if (json.quotaInfo) setQuotaInfo(json.quotaInfo);
      else setQuotaInfo(null);

      if (json.crawlFailed || json.error) {
        setError(json.message || 'خطا در دریافت اطلاعات از کدال');
        // Don't auto-retry for daily quota exhaustion — would waste time
        const isDailyGone = json.quotaInfo?.isDailyExhausted;
        setRetryCountdown(isDailyGone ? 0 : (json.retryAfter || 30));
        return;
      }

      setReports(json.reports || []);
      setCompanyName(json.companyName || q);
      setTotalRaw(json.totalRaw || 0);
      setTotalFinal(json.totalFinal || 0);
      setActiveSymbol(json.symbol || q);
      setCrawlMethod(json.crawlMethod || null);
      setCachedAt(json.cachedAt || (json.fromCache ? new Date().toISOString() : null));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطای نامشخص');
      setRetryCountdown(30);
    } finally {
      setCrawling(false);
    }
  }, [searchQuery]);

  // Auto-crawl on mount
  useEffect(() => {
    if (initialSymbol && !hasAutoSearched.current) {
      hasAutoSearched.current = true;
      doCrawl(initialSymbol);
    }
  }, [initialSymbol]);

  const refresh = useCallback(() => {
    if (retryTimerRef.current) { clearInterval(retryTimerRef.current); retryTimerRef.current = null; }
    setRetryCountdown(0);
    if (activeSymbol) doCrawl(activeSymbol);
  }, [activeSymbol, doCrawl]);

  const nocacheRefresh = useCallback(() => {
    if (!activeSymbol) return;
    const q = activeSymbol;
    if (retryTimerRef.current) { clearInterval(retryTimerRef.current); retryTimerRef.current = null; }
    setRetryCountdown(0);
    setCrawling(true);
    setError(null);
    setLogs([]);
    setReports([]);
    setShowTerminal(true);
    fetch(`/api/crawl/reports?symbol=${encodeURIComponent(q)}&nocache=1`)
      .then(res => res.json())
      .then(json => {
        setLogs(json.logs || []);
        setDuration(json.duration || 0);
        if (json.quotaInfo) setQuotaInfo(json.quotaInfo);
        else setQuotaInfo(null);
        if (json.crawlFailed || json.error) {
          setError(json.message || 'خطا در دریافت اطلاعات از کدال');
          const isDailyGone = json.quotaInfo?.isDailyExhausted;
          setRetryCountdown(isDailyGone ? 0 : (json.retryAfter || 30));
          return;
        }
        setReports(json.reports || []);
        setCompanyName(json.companyName || q);
        setTotalRaw(json.totalRaw || 0);
        setTotalFinal(json.totalFinal || 0);
        setCrawlMethod(json.crawlMethod || null);
        setCachedAt(json.cachedAt || (json.fromCache ? new Date().toISOString() : null));
      })
      .catch(err => { setError(err.message); setRetryCountdown(30); })
      .finally(() => setCrawling(false));
  }, [activeSymbol]);

  // Cleanup retry timer on unmount
  useEffect(() => () => { if (retryTimerRef.current) clearInterval(retryTimerRef.current); }, []);

  // Auto-retry countdown
  useEffect(() => {
    if (retryCountdown <= 0 || crawling) return;
    const timer = setInterval(() => {
      setRetryCountdown(prev => {
        if (prev <= 1) {
          clearInterval(timer);
          if (activeSymbol && !crawling) doCrawl(activeSymbol);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    retryTimerRef.current = timer;
    return () => clearInterval(timer);
  }, [retryCountdown, activeSymbol, crawling, doCrawl]);

  // ── Proxy functions ──
  const testProxy = useCallback(async () => {
    if (!proxyUrl.trim()) return;
    setProxyTesting(true);
    setProxyTestResult(null);
    try {
      const start = Date.now();
      const res = await fetch('/api/proxy/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proxyUrl: proxyUrl.trim() }),
      });
      const data = await res.json();
      setProxyTestResult({
        ok: data.ok || data.success,
        message: data.message || (data.ok ? 'اتصال موفق' : 'اتصال ناموفق'),
        latency: Date.now() - start,
      });
    } catch {
      setProxyTestResult({ ok: false, message: 'خطا در تست اتصال' });
    } finally {
      setProxyTesting(false);
    }
  }, [proxyUrl]);

  const saveProxy = useCallback(async () => {
    if (!proxyUrl.trim()) return;
    setProxySaving(true);
    try {
      const res = await fetch('/api/proxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proxyUrl: proxyUrl.trim(), label: proxyLabel.trim() }),
      });
      const data = await res.json();
      if (data.ok || data.success) {
        setProxyConfigured(true);
        setShowProxySettings(false);
      }
    } catch {
      // ignore
    } finally {
      setProxySaving(false);
    }
  }, [proxyUrl, proxyLabel]);

  const removeProxy = useCallback(async () => {
    try {
      await fetch('/api/proxy', { method: 'DELETE' });
      setProxyConfigured(false);
      setProxyUrl('');
      setProxyLabel('');
      setProxyTestResult(null);
    } catch {
      // ignore
    }
  }, []);

  // ── Filter / sort ──
  const reportTypes = useMemo(() => {
    const types = new Set(reports.map(r => r.reportType));
    return Array.from(types).sort();
  }, [reports]);

  const filtered = useMemo(() => {
    let result = reports;
    if (searchFilter.trim()) {
      const q = searchFilter.trim().toLowerCase();
      result = result.filter(r =>
        r.title.toLowerCase().includes(q) || r.companyName.toLowerCase().includes(q)
      );
    }
    if (auditedFilter === 'audited') result = result.filter(r => r.isAudited);
    else if (auditedFilter === 'not-audited') result = result.filter(r => !r.isAudited);
    if (periodFilter !== 'all') result = result.filter(r => r.periodType === periodFilter);
    if (typeFilter !== 'all') result = result.filter(r => r.reportType === typeFilter);

    result.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'date') cmp = (a.date || '').localeCompare(b.date || '');
      else if (sortField === 'title') cmp = a.title.localeCompare(b.title, 'fa');
      else cmp = a.reportType.localeCompare(b.reportType, 'fa');
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return result;
  }, [reports, searchFilter, auditedFilter, periodFilter, typeFilter, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('desc'); }
  };

  const hasFilters = auditedFilter !== 'all' || periodFilter !== 'all' || typeFilter !== 'all';
  const crawlingPhase = logs.filter(l => l.status === 'success').length;

  // ── Render ──
  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-app)' }}>
      {/* ═══ HEADER ═══ */}
      <header
        className="sticky top-0 z-30 px-4 md:px-8 py-3 border-b"
        style={{ background: 'var(--bg-app)', borderColor: 'var(--border-fin)' }}
      >
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => router.back()}
              className="gap-1.5 text-xs text-[var(--text-sub)] hover:text-white -ml-2"
            >
              <ArrowRight className="w-4 h-4" />
              بازگشت
            </Button>
            <div className="w-px h-6 bg-[var(--border-fin)]" />
            <div className="flex items-center gap-2">
              <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'rgba(52,211,153,0.15)' }}>
                <Globe className="w-4 h-4" style={{ color: 'var(--c-green)' }} />
              </div>
              <div>
                <h1 className="text-sm font-black text-white m-0 leading-tight">Codal Crawler</h1>
                <p className="text-[10px] text-[var(--text-sub)] m-0">Web Scraper Engine</p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {activeSymbol && !crawling && (
              <Button
                size="sm"
                onClick={refresh}
                variant="outline"
                className="gap-1.5 text-xs border-[var(--border-fin)] text-[var(--text-sub)] hover:text-white"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Re-crawl</span>
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => setShowTerminal(t => !t)}
              variant="outline"
              className="gap-1.5 text-xs border-[var(--border-fin)] text-[var(--text-sub)] hover:text-white"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Terminal</span>
            </Button>
            <Button
              size="sm"
              onClick={() => setShowProxySettings(true)}
              variant="outline"
              className="gap-1.5 text-xs border-[var(--border-fin)] text-[var(--text-sub)] hover:text-white"
            >
              <Settings className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Settings</span>
            </Button>
            {/* Proxy status indicator */}
            <div className="flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px]" style={{ background: proxyConfigured ? 'rgba(52,211,153,0.08)' : 'rgba(251,191,36,0.08)', border: `1px solid ${proxyConfigured ? 'rgba(52,211,153,0.15)' : 'rgba(251,191,36,0.15)'}` }}>
              <span className="w-1.5 h-1.5 rounded-full" style={{ background: proxyConfigured ? 'var(--c-green)' : 'var(--c-yellow)' }} />
              <span style={{ color: proxyConfigured ? 'var(--c-green)' : 'var(--c-yellow)' }}>{proxyConfigured ? 'Proxy' : 'No Proxy'}</span>
            </div>
            {activeSymbol && (
              <Button
                size="sm"
                onClick={() => router.push('/')}
                className="gap-1.5 text-xs"
                style={{ background: 'rgba(56,189,248,0.15)', color: 'var(--c-blue)', border: '1px solid rgba(56,189,248,0.25)' }}
                variant="outline"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Dashboard</span>
              </Button>
            )}
          </div>
        </div>
      </header>

      {/* ═══ SEARCH BAR ═══ */}
      <div className="px-4 md:px-8 py-4 border-b" style={{ borderColor: 'var(--border-fin)' }}>
        <div className="max-w-7xl mx-auto">
          <div className="flex gap-3 max-w-xl">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-sub)]" />
              <Input
                placeholder="نام شرکت یا نماد بورسی..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') doCrawl(); }}
                className="h-11 pr-10 text-sm bg-[rgba(0,0,0,0.3)] border-[var(--border-fin)] text-white placeholder:text-[var(--text-sub)] focus:border-[var(--c-green)]"
                dir="rtl"
                disabled={crawling}
                autoComplete="off"
              />
            </div>
            <Button
              onClick={() => doCrawl()}
              disabled={crawling || !searchQuery.trim()}
              className="h-11 px-6 font-bold gap-2"
              style={{ background: 'var(--c-green)', color: '#0b1120' }}
            >
              {crawling ? <Loader2 className="w-4 h-4 animate-spin" /> : <Zap className="w-4 h-4" />}
              <span>{crawling ? 'Crawling...' : 'Crawl'}</span>
            </Button>
          </div>
        </div>
      </div>

      {/* ═══ MAIN CONTENT ═══ */}
      <main className="flex-1 px-4 md:px-8 py-4">
        <div className="max-w-7xl mx-auto space-y-4">

          {/* ── Terminal Panel ── */}
          <AnimatePresence>
            {showTerminal && logs.length > 0 && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.25 }}
                className="overflow-hidden"
              >
                <div
                  className="rounded-xl overflow-hidden"
                  style={{ background: '#0a0e1a', border: '1px solid var(--border-fin)' }}
                >
                  {/* Terminal header */}
                  <div className="flex items-center justify-between px-4 py-2 border-b" style={{ borderColor: 'rgba(255,255,255,0.06)' }}>
                    <div className="flex items-center gap-2">
                      <Terminal className="w-3.5 h-3.5 text-[var(--text-sub)]" />
                      <span className="text-[11px] font-mono text-[var(--text-sub)]">crawl-engine</span>
                      {crawling && (
                        <span className="flex items-center gap-1 text-[10px] font-mono" style={{ color: 'var(--c-green)' }}>
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--c-green)] animate-pulse" />
                          RUNNING
                        </span>
                      )}
                      {!crawling && reports.length > 0 && (
                        <span className="text-[10px] font-mono" style={{ color: 'var(--c-green)' }}>
                          DONE ✓
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 text-[10px] font-mono text-[var(--text-sub)]">
                      {totalRaw > 0 && <span>raw: {totalRaw}</span>}
                      {totalFinal > 0 && <span>parsed: {totalFinal}</span>}
                      {duration > 0 && <span>{(duration / 1000).toFixed(1)}s</span>}
                    </div>
                  </div>

                  {/* Terminal body */}
                  <div
                    ref={logContainerRef}
                    className="px-4 py-3 space-y-1 max-h-48 overflow-y-auto font-mono text-[11px] leading-relaxed"
                    style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,0.1) transparent' }}
                  >
                    {logs.map((log, i) => {
                      const style = LOG_STATUS_STYLES[log.status] || LOG_STATUS_STYLES.info;
                      const LogIcon = style.icon;
                      return (
                        <motion.div
                          key={i}
                          initial={{ opacity: 0, x: -8 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ duration: 0.15 }}
                          className="flex items-start gap-2"
                        >
                          <span style={{ color: style.color }} className="mt-px flex-shrink-0">
                            <LogIcon className="w-3 h-3" />
                          </span>
                          <span className="text-[var(--text-sub)] flex-shrink-0 min-w-[28px]">
                            {String(log.timestamp / 1000).padStart(4, '0')}s
                          </span>
                          <span style={{ color: log.status === 'error' ? 'var(--c-red)' : 'rgba(255,255,255,0.75)' }}>
                            {log.message}
                          </span>
                        </motion.div>
                      );
                    })}
                    {crawling && (
                      <motion.span
                        animate={{ opacity: [0.3, 1, 0.3] }}
                        transition={{ repeat: Infinity, duration: 1.2 }}
                        className="text-[var(--c-green)]"
                      >
                        ▊
                      </motion.span>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* ── Error + Auto-retry ── */ }
          {error && (
            <motion.div
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              className="p-5 rounded-xl"
              style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}
            >
              <div className="flex items-start gap-3 mb-4">
                <div className="w-10 h-10 rounded-full flex items-center justify-center flex-shrink-0" style={{ background: quotaInfo?.isDailyExhausted ? 'rgba(251,191,36,0.12)' : 'rgba(248,113,113,0.12)' }}>
                  {retryCountdown > 0 ? (
                    <span className="font-mono text-sm font-bold" style={{ color: quotaInfo?.isDailyExhausted ? 'var(--c-yellow)' : 'var(--c-red)' }}>{retryCountdown > 60 ? `${Math.ceil(retryCountdown / 60)}m` : retryCountdown}s</span>
                  ) : (
                    <XCircle className="w-5 h-5" style={{ color: quotaInfo?.isDailyExhausted ? 'var(--c-yellow)' : 'var(--c-red)' }} />
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-white mb-1">
                    {quotaInfo?.isDailyExhausted ? 'سهمیه روزانه تمام شده' : 'خطا در کرال'}
                  </p>
                  <p className="text-xs text-[var(--text-sub)] leading-relaxed">{error}</p>
                  {quotaInfo?.isDailyExhausted && (
                    <div className="mt-2 p-2.5 rounded-lg text-xs space-y-1" style={{ background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.15)' }}>
                      <div className="flex items-center justify-between">
                        <span style={{ color: 'var(--c-yellow)' }}>سهمیه روزانه:</span>
                        <span className="font-mono" style={{ color: 'var(--c-red)' }}>{quotaInfo.dailyRemaining} / {quotaInfo.dailyLimit}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span style={{ color: 'var(--c-yellow)' }}>سهمیه ۱۰ دقیقه‌ای:</span>
                        <span className="font-mono" style={{ color: 'var(--c-green)' }}>{quotaInfo.min10Remaining} / —</span>
                      </div>
                      <p className="pt-1" style={{ color: 'var(--text-sub)', opacity: 0.7 }}>
                        سهمیه روزانه به‌زودی ریست می‌شود. سیستم به‌صورت خودکار تلاش مجدد خواهد کرد.
                      </p>
                    </div>
                  )}
                  {retryCountdown > 0 && !quotaInfo?.isDailyExhausted && (
                    <p className="text-xs mt-1.5" style={{ color: 'var(--c-yellow)' }}>
                      تلاش مجدد خودکار در {retryCountdown} ثانیه...
                    </p>
                  )}
                </div>
              </div>

              {/* Proxy suggestion when no proxy configured */}
              {!proxyConfigured && (
                <div className="mt-3 p-3 rounded-lg" style={{ background: 'rgba(56,189,248,0.06)', border: '1px solid rgba(56,189,248,0.12)' }} dir="rtl">
                  <p className="text-xs mb-2" style={{ color: 'var(--c-blue)' }}>
                    برای استقلال کامل، یک پروکسی رایگان Cloudflare Worker تنظیم کنید
                  </p>
                  <Button
                    size="sm"
                    onClick={() => setShowProxySettings(true)}
                    variant="outline"
                    className="gap-1.5 text-xs border-[rgba(56,189,248,0.25)] text-[var(--c-blue)] hover:text-white"
                  >
                    <Settings className="w-3.5 h-3.5" />
                    تنظیمات پروکسی
                  </Button>
                </div>
              )}

              <Button
                variant="outline"
                size="sm"
                onClick={refresh}
                disabled={crawling || retryCountdown > 0}
                className="w-full sm:w-auto gap-2 border-[var(--border-fin)] text-[var(--text-sub)] hover:text-white"
              >
                {crawling ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                تلاش مجدد دستی
              </Button>
            </motion.div>
          )}

          {/* ── Active symbol header ── */}
          {activeSymbol && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ background: 'rgba(52,211,153,0.15)' }}>
                    <Database className="w-5 h-5" style={{ color: 'var(--c-green)' }} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-black text-white">{activeSymbol}</span>
                      {companyName !== activeSymbol && companyName && (
                        <span className="text-sm text-[var(--text-sub)]">— {companyName}</span>
                      )}
                      {cachedAt && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'rgba(56,189,248,0.1)', color: 'var(--c-blue)' }}>
                          کش
                        </span>
                      )}
                      {crawlMethod && !cachedAt && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded" style={{ background: 'rgba(52,211,153,0.1)', color: 'var(--c-green)' }}>
                          {crawlMethod}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 mt-0.5">
                      <span className="text-[11px] text-[var(--text-sub)] flex items-center gap-1">
                        <FileText className="w-3 h-3" />
                        {crawling ? 'در حال کرال...' : `${filtered.length} گزارش از ${reports.length} مورد`}
                      </span>
                      {!crawling && reports.length > 0 && (
                        <>
                          <span className="text-[11px] text-[var(--text-sub)]">|</span>
                          <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--c-green)' }}>
                            <Shield className="w-3 h-3" />
                            حسابرسی‌شده: {reports.filter(r => r.isAudited).length}
                          </span>
                          <span className="text-[11px] flex items-center gap-1" style={{ color: 'var(--c-yellow)' }}>
                            <Clock className="w-3 h-3" />
                            سالانه: {reports.filter(r => r.periodType === 'سالانه').length}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* ── Empty state (no search yet) ── */}
          {!activeSymbol && !error && !crawling && (
            <div className="py-20 text-center">
              <div className="w-16 h-16 rounded-2xl mx-auto mb-4 flex items-center justify-center" style={{ background: 'rgba(52,211,153,0.1)', border: '1px solid rgba(52,211,153,0.15)' }}>
                <Globe className="w-8 h-8" style={{ color: 'var(--c-green)', opacity: 0.6 }} />
              </div>
              <p className="text-sm text-white font-bold mb-1">Web Crawler Ready</p>
              <p className="text-xs text-[var(--text-sub)]">نماد بورسی را وارد کنید تا تمام گزارش‌های کدال کرال شوند</p>
            </div>
          )}

          {/* ── Loading skeleton ── */}
          {crawling && reports.length === 0 && (
            <div className="space-y-2">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="p-4 rounded-lg" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
                  <div className="flex items-center gap-4">
                    <div className="h-4 w-20 rounded bg-white/5 animate-pulse" />
                    <div className="h-4 flex-1 rounded bg-white/5 animate-pulse" />
                    <div className="h-4 w-24 rounded bg-white/5 animate-pulse" />
                    <div className="h-4 w-16 rounded bg-white/5 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* ── No results (API returned 0 matching reports for this symbol) ── */}
          {!crawling && activeSymbol && !error && reports.length === 0 && (
            <div className="p-8 text-center rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              <FileText className="w-10 h-10 mx-auto mb-3 text-[var(--text-sub)]" />
              <p className="text-sm text-[var(--text-sub)]">گزارشی برای این نماد در کدال یافت نشد</p>
              <p className="text-xs text-[var(--text-sub)] mt-1 opacity-60">تعداد نتایج خام دریافت‌شده: {totalRaw}</p>
            </div>
          )}

          {/* ═══ FILTERS ═══ */}
          {!crawling && filtered.length > 0 && (
            <div className="p-3 rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              <div className="flex items-center gap-3 flex-wrap">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-sub)]" />
                  <Input
                    placeholder="فیلتر عنوان..."
                    value={searchFilter}
                    onChange={(e) => setSearchFilter(e.target.value)}
                    className="h-8 pr-9 text-xs bg-[rgba(0,0,0,0.3)] border-[var(--border-fin)] text-white placeholder:text-[var(--text-sub)]"
                    dir="rtl"
                  />
                </div>
                <button
                  onClick={() => setShowFilters(!showFilters)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs border border-[var(--border-fin)] text-[var(--text-sub)] hover:text-white hover:bg-white/5 transition-colors"
                >
                  <Filter className="w-3.5 h-3.5" />
                  فیلترها
                  {hasFilters && <span className="w-2 h-2 rounded-full" style={{ background: 'var(--c-blue)' }} />}
                </button>
              </div>

              <AnimatePresence>
                {showFilters && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={{ duration: 0.2 }}
                    className="overflow-hidden"
                  >
                    <div className="flex flex-wrap gap-3 mt-3 pt-3 border-t border-[var(--border-fin)]">
                      <FilterGroup label="حسابرسی:" value={auditedFilter} onChange={setAuditedFilter}
                        options={[
                          { v: 'all', l: 'همه' },
                          { v: 'audited', l: 'حسابرسی‌شده' },
                          { v: 'not-audited', l: 'غیرحسابرسی' },
                        ]}
                      />
                      <FilterGroup label="دوره:" value={periodFilter} onChange={setPeriodFilter}
                        options={[
                          { v: 'all', l: 'همه' },
                          { v: 'سالانه', l: 'سالانه' },
                          { v: 'میانی', l: 'میانی' },
                          { v: 'سایر', l: 'سایر' },
                        ]}
                      />
                      {reportTypes.length > 1 && (
                        <div className="flex items-center gap-1.5">
                          <span className="text-[10px] text-[var(--text-sub)]">نوع:</span>
                          <FilterBtn active={typeFilter === 'all'} onClick={() => setTypeFilter('all')}>همه</FilterBtn>
                          {reportTypes.filter(t => t !== 'سایر').map(t => (
                            <FilterBtn key={t} active={typeFilter === t} onClick={() => setTypeFilter(t)}
                              activeBg={REPORT_TYPE_COLORS[t]} activeColor={REPORT_TYPE_TEXT_COLORS[t]}>
                              {t}
                            </FilterBtn>
                          ))}
                        </div>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* ═══ REPORTS TABLE ═══ */}
          {!crawling && !error && filtered.length > 0 && (
            <div className="rounded-xl overflow-hidden" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              {/* Table Header */}
              <div className="hidden sm:grid grid-cols-[1fr_120px_100px_80px_80px_60px] gap-2 px-4 py-2.5 text-[10px] font-bold text-[var(--text-sub)] uppercase tracking-wider border-b" style={{ borderColor: 'var(--border-fin)' }}>
                <button onClick={() => toggleSort('title')} className="flex items-center gap-1 text-right hover:text-white transition-colors">
                  عنوان گزارش <SortIcon field="title" current={sortField} dir={sortDir} />
                </button>
                <button onClick={() => toggleSort('date')} className="flex items-center gap-1 hover:text-white transition-colors">
                  تاریخ <SortIcon field="date" current={sortField} dir={sortDir} />
                </button>
                <div>نوع گزارش</div>
                <div>دوره</div>
                <div>وضعیت</div>
                <div>لینک</div>
              </div>

              {/* Rows */}
              {filtered.map((report, idx) => (
                <motion.div
                  key={report.url}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: Math.min(idx * 0.03, 0.5) }}
                >
                  <button
                    onClick={() => setExpandedIdx(expandedIdx === idx ? null : idx)}
                    className="w-full px-4 py-3 flex flex-col sm:grid sm:grid-cols-[1fr_120px_100px_80px_80px_60px] gap-2 items-start sm:items-center text-right hover:bg-white/[0.03] transition-colors border-b last:border-b-0"
                    style={{ borderColor: 'var(--border-fin)' }}
                  >
                    {/* Title */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 flex-shrink-0 text-[var(--text-sub)]" />
                        <span className="text-sm text-white font-medium truncate">{report.title}</span>
                      </div>
                      {/* Mobile-only details */}
                      <div className="flex items-center gap-2 mt-1 sm:hidden flex-wrap">
                        {report.date && (
                          <span className="text-[10px] text-[var(--text-sub)] flex items-center gap-0.5">
                            <Calendar className="w-2.5 h-2.5" />{report.date}
                          </span>
                        )}
                        <TypeBadge type={report.reportType} />
                        <PeriodBadge period={report.periodType} />
                        {report.isAudited ? (
                          <span className="text-[10px] flex items-center gap-0.5" style={{ color: 'var(--c-green)' }}><Shield className="w-2.5 h-2.5" />حسابرسی</span>
                        ) : null}
                      </div>
                    </div>

                    {/* Date */}
                    <div className="hidden sm:flex items-center gap-1 text-xs text-[var(--text-sub)]">
                      <Calendar className="w-3 h-3" />
                      {report.date || '—'}
                    </div>

                    {/* Type */}
                    <div className="hidden sm:block"><TypeBadge type={report.reportType} /></div>

                    {/* Period */}
                    <div className="hidden sm:block"><PeriodBadge period={report.periodType} /></div>

                    {/* Status */}
                    <div className="hidden sm:flex justify-end">
                      {report.isAudited ? (
                        <div className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--c-green)' }}>
                          <Shield className="w-3 h-3" /> حسابرسی
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 text-[10px] text-[var(--text-sub)]">
                          <Layers className="w-3 h-3" /> پیش‌نویس
                        </div>
                      )}
                    </div>

                    {/* Link */}
                    <div className="hidden sm:flex justify-end">
                      <a
                        href={report.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={e => e.stopPropagation()}
                        className="p-1.5 rounded-md hover:bg-white/10 transition-colors"
                        style={{ color: 'var(--c-blue)' }}
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </button>

                  {/* Expanded details */}
                  <AnimatePresence>
                    {expandedIdx === idx && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.2 }}
                        className="overflow-hidden"
                      >
                        <div className="px-4 pb-4 pt-1">
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-3 p-3 rounded-lg" style={{ background: 'rgba(0,0,0,0.2)' }}>
                            <DetailItem label="کد نامه" value={report.letterCode} mono />
                            <DetailItem label="شماره پیگیری" value={report.tracingNo} mono />
                            <DetailItem label="نوع صورت‌ها" value={report.isConsolidated ? 'تلفیقی' : 'غیرتلفیقی'} />
                            <DetailItem label="شرکت" value={report.companyName} />
                          </div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <a
                              href={report.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all hover:scale-[1.02]"
                              style={{ background: 'rgba(56,189,248,0.15)', color: 'var(--c-blue)', border: '1px solid rgba(56,189,248,0.2)' }}
                            >
                              <ExternalLink className="w-3 h-3" />
                              مشاهده در کدال
                            </a>
                            {report.excelUrl && (
                              <a
                                href={report.excelUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all hover:scale-[1.02]"
                                style={{ background: 'rgba(52,211,153,0.15)', color: 'var(--c-green)', border: '1px solid rgba(52,211,153,0.2)' }}
                              >
                                <Download className="w-3 h-3" />
                                دانلود اکسل
                              </a>
                            )}
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                navigator.clipboard.writeText(report.url);
                              }}
                              className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all hover:scale-[1.02]"
                              style={{ background: 'rgba(148,163,184,0.1)', color: 'var(--text-sub)', border: '1px solid rgba(148,163,184,0.15)' }}
                            >
                              <Copy className="w-3 h-3" />
                              کپی لینک
                            </button>
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              ))}
            </div>
          )}

          {/* ── Summary footer ── */}
          {!crawling && filtered.length > 0 && (
            <div className="flex items-center justify-between px-3 py-2 text-[10px] text-[var(--text-sub)]">
              <span>
                {filtered.length} گزارش
                {filtered.length !== reports.length && ` (از ${reports.length} فیلتر شده)`}
              </span>
              <div className="flex items-center gap-3">
                <span>حسابرسی‌شده: {filtered.filter(r => r.isAudited).length}</span>
                <span>سالانه: {filtered.filter(r => r.periodType === 'سالانه').length}</span>
                <span>میانی: {filtered.filter(r => r.periodType === 'میانی').length}</span>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* ═══ PROXY SETTINGS MODAL ═══ */}
      <AnimatePresence>
        {showProxySettings && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
          >
            {/* Backdrop */}
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowProxySettings(false)} />

            {/* Modal card */}
            <motion.div
              initial={{ scale: 0.95, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.95, opacity: 0, y: 20 }}
              transition={{ duration: 0.25 }}
              className="relative w-full max-w-lg rounded-xl overflow-hidden max-h-[90vh] flex flex-col"
              style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}
            >
              {/* Modal header */}
              <div className="flex items-center justify-between px-5 py-4 border-b" style={{ borderColor: 'var(--border-fin)' }}>
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: 'rgba(56,189,248,0.15)' }}>
                    <Wrench className="w-4 h-4" style={{ color: 'var(--c-blue)' }} />
                  </div>
                  <div dir="rtl">
                    <h2 className="text-sm font-bold text-white m-0">تنظیمات پروکسی مستقل</h2>
                    <p className="text-[11px] text-[var(--text-sub)] m-0 mt-0.5">با تنظیم پروکسی، سیستم به‌صورت کاملاً مستقل از کدال داده استخراج می‌کند</p>
                  </div>
                </div>
                <button
                  onClick={() => setShowProxySettings(false)}
                  className="p-1.5 rounded-md hover:bg-white/10 transition-colors text-[var(--text-sub)] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Modal body */}
              <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4" style={{ scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,0.1) transparent' }}>
                {/* Proxy URL input */}
                <div dir="rtl">
                  <label className="block text-xs font-bold text-white mb-1.5">
                    آدرس پروکسی <span style={{ color: 'var(--c-red)' }}>*</span>
                  </label>
                  <Input
                    placeholder="https://your-worker.workers.dev"
                    value={proxyUrl}
                    onChange={(e) => { setProxyUrl(e.target.value); setProxyTestResult(null); }}
                    className="h-10 text-sm bg-[rgba(0,0,0,0.3)] border-[var(--border-fin)] text-white placeholder:text-[var(--text-sub)] focus:border-[var(--c-blue)]"
                    dir="ltr"
                    autoComplete="off"
                  />
                </div>

                {/* Proxy label input */}
                <div dir="rtl">
                  <label className="block text-xs font-bold text-white mb-1.5">
                    برچسب <span className="text-[var(--text-sub)] font-normal">(اختیاری)</span>
                  </label>
                  <Input
                    placeholder="مثلاً: Cloudflare Worker"
                    value={proxyLabel}
                    onChange={(e) => setProxyLabel(e.target.value)}
                    className="h-10 text-sm bg-[rgba(0,0,0,0.3)] border-[var(--border-fin)] text-white placeholder:text-[var(--text-sub)] focus:border-[var(--c-blue)]"
                    dir="rtl"
                    autoComplete="off"
                  />
                </div>

                {/* Test result */}
                <AnimatePresence>
                  {proxyTestResult && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div
                        className="p-3 rounded-lg text-xs flex items-center gap-2"
                        style={{
                          background: proxyTestResult.ok ? 'rgba(52,211,153,0.08)' : 'rgba(248,113,113,0.08)',
                          border: `1px solid ${proxyTestResult.ok ? 'rgba(52,211,153,0.15)' : 'rgba(248,113,113,0.15)'}`,
                        }}
                      >
                        {proxyTestResult.ok
                          ? <CheckCircle2 className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--c-green)' }} />
                          : <XCircle className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--c-red)' }} />
                        }
                        <span style={{ color: proxyTestResult.ok ? 'var(--c-green)' : 'var(--c-red)' }}>
                          {proxyTestResult.message}
                        </span>
                        {proxyTestResult.latency !== undefined && (
                          <span className="mr-auto text-[var(--text-sub)] font-mono">
                            {proxyTestResult.latency}ms
                          </span>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Action buttons */}
                <div className="flex items-center gap-2 flex-wrap">
                  <Button
                    size="sm"
                    onClick={testProxy}
                    disabled={proxyTesting || !proxyUrl.trim()}
                    variant="outline"
                    className="gap-1.5 text-xs border-[var(--border-fin)] text-[var(--c-blue)] hover:text-white hover:border-[var(--c-blue)]"
                  >
                    {proxyTesting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Radio className="w-3.5 h-3.5" />}
                    تست اتصال
                  </Button>
                  <Button
                    size="sm"
                    onClick={saveProxy}
                    disabled={proxySaving || !proxyUrl.trim()}
                    className="gap-1.5 text-xs"
                    style={{ background: 'var(--c-green)', color: '#0b1120' }}
                  >
                    {proxySaving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
                    ذخیره
                  </Button>
                  {proxyConfigured && (
                    <Button
                      size="sm"
                      onClick={removeProxy}
                      variant="outline"
                      className="gap-1.5 text-xs border-[var(--border-fin)] text-[var(--c-red)] hover:text-white hover:border-[var(--c-red)]"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      حذف پروکسی
                    </Button>
                  )}
                </div>

                {/* Cloudflare Worker code template */}
                <div dir="rtl">
                  <div className="flex items-center gap-2 mb-2">
                    <Code className="w-4 h-4" style={{ color: 'var(--c-blue)' }} />
                    <span className="text-xs font-bold text-white">کد Cloudflare Worker</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-sub)] mb-2 leading-relaxed">
                    این کد را در workers.cloudflare.com دیپلوی کنید و آدرس Worker را در بالا وارد کنید:
                  </p>
                  <div className="relative rounded-lg overflow-hidden" style={{ border: '1px solid var(--border-fin)' }}>
                    <button
                      onClick={() => navigator.clipboard.writeText(CLOUDFLARE_WORKER_CODE)}
                      className="absolute top-2 right-2 flex items-center gap-1 px-2 py-1 rounded text-[10px] transition-colors z-10"
                      style={{ background: 'rgba(255,255,255,0.08)', color: 'var(--text-sub)' }}
                      onMouseEnter={e => { e.currentTarget.style.color = 'white'; e.currentTarget.style.background = 'rgba(255,255,255,0.15)'; }}
                      onMouseLeave={e => { e.currentTarget.style.color = 'var(--text-sub)'; e.currentTarget.style.background = 'rgba(255,255,255,0.08)'; }}
                    >
                      <Copy className="w-3 h-3" />
                      کپی
                    </button>
                    <pre
                      className="p-4 pt-10 text-[11px] leading-relaxed overflow-x-auto font-mono"
                      style={{ background: '#0a0e1a', color: 'rgba(255,255,255,0.7)', scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,0.1) transparent' }}
                      dir="ltr"
                    >
                      {CLOUDFLARE_WORKER_CODE}
                    </pre>
                  </div>
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ═══ STICKY FOOTER ═══ */}
      <footer className="sticky bottom-0 px-4 md:px-8 py-3 border-t text-center" style={{ background: 'var(--bg-app)', borderColor: 'var(--border-fin)' }}>
        <p className="text-[10px] text-[var(--text-sub)] m-0 flex items-center justify-center gap-1.5">
          <Globe className="w-3 h-3" />
          Codal Crawler — Independent Web Scraper
        </p>
      </footer>
    </div>
  );
}

// ═══════════════════════════════════════
// Sub-components
// ═══════════════════════════════════════

function SortIcon({ field, current, dir }: { field: SortField; current: SortField; dir: SortDir }) {
  if (current !== field) return <span className="w-3 inline-block" />;
  return dir === 'asc'
    ? <ChevronUp className="w-3 h-3 inline-block" />
    : <ChevronDown className="w-3 h-3 inline-block" />;
}

function TypeBadge({ type }: { type: string }) {
  return (
    <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold"
      style={{ background: REPORT_TYPE_COLORS[type] || 'rgba(148,163,184,0.1)', color: REPORT_TYPE_TEXT_COLORS[type] || 'var(--text-sub)' }}>
      {type}
    </span>
  );
}

function PeriodBadge({ period }: { period: string }) {
  const isAnnual = period === 'سالانه';
  return (
    <span className="inline-block px-2 py-0.5 rounded text-[10px] font-bold"
      style={{ background: isAnnual ? 'rgba(251,191,36,0.12)' : 'rgba(148,163,184,0.08)', color: isAnnual ? 'var(--c-yellow)' : 'var(--text-sub)' }}>
      {period}
    </span>
  );
}

function DetailItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] text-[var(--text-sub)]">{label}</div>
      <div className="text-xs text-white mt-0.5">{value || '—'}</div>
    </div>
  );
}

function FilterBtn({ children, active, onClick, activeBg, activeColor }: {
  children: React.ReactNode; active: boolean; onClick: () => void;
  activeBg?: string; activeColor?: string;
}) {
  return (
    <button
      onClick={onClick}
      className="px-2 py-1 rounded text-[10px] font-bold transition-colors"
      style={active
        ? { background: activeBg || 'rgba(56,189,248,0.2)', color: activeColor || 'var(--c-blue)' }
        : { color: 'var(--text-sub)' }}
    >
      {children}
    </button>
  );
}

function FilterGroup<T extends string>({ label, value, onChange, options }: {
  label: string; value: T; onChange: (v: T) => void;
  options: { v: T; l: string }[];
}) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="text-[10px] text-[var(--text-sub)]">{label}</span>
      {options.map(o => (
        <FilterBtn key={o.v} active={value === o.v} onClick={() => onChange(o.v)}>{o.l}</FilterBtn>
      ))}
    </div>
  );
}