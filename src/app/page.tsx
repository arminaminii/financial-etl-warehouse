'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { searchSymbols, POPULAR_SYMBOLS } from '@/lib/popular-symbols';
import {
  LayoutDashboard,
  Workflow,
  Database,
  Search,
  BrainCircuit,
  Building2,
  FileText,
  Archive,
  Play,
  Download,
  RefreshCw,
  Upload,
  CheckCircle2,
  XCircle,
  Clock,
  AlertTriangle,
  ExternalLink,
  ChevronDown,
  Loader2,
  TrendingUp,
  Shield,
  BarChart3,
  Target,
  Eye,
  Lightbulb,
  ArrowLeft,
  Pause,
  Filter,
} from 'lucide-react';

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

type TabId = 'dashboard' | 'etl' | 'warehouse' | 'search' | 'ml';

interface Stats {
  totalCompanies: number;
  totalReports: number;
  totalStaged: number;
  totalProcessed: number;
  etlStats: { totalRuns: number; successRate: number; lastRun: string | null };
}

interface HistoryItem {
  id: number;
  'package.name': string;
  status: string;
  recordsExtracted: number;
  recordsTransformed: number;
  recordsLoaded: number;
  durationMs: number;
  startedAt: string;
}

interface EtlStatusItem {
  id: number;
  status: string;
  phase: string;
  currentStep: string;
  recordsExtracted: number;
  recordsTransformed: number;
  recordsLoaded: number;
  recordsError: number;
  durationMs: number;
  errorMessage: string;
  startedAt: string;
  finishedAt: string | null;
  company: { id: number; symbol: string; name: string } | null;
  package: { id: number; name: string; description: string };
}

interface Company {
  id: number;
  symbol: string;
  name: string;
  nameEn: string;
  industry: string;
  sector: string;
  companyType: string;
  isActive: boolean;
  reportCount: number;
}

interface Report {
  id: number;
  companyId: number;
  tracingNo: number;
  url: string;
  excelUrl: string;
  publishDate: string;
  isAudited: boolean;
  isConsolidated: boolean;
  attachmentCount: number;
  mlScore: number;
  company: { symbol: string; name: string };
  reportType: { title: string; category: string; code: string };
  period: { label: string; year: number; quarter: number };
}

interface MlResult {
  companyId: number;
  companyName: string;
  score: number;
  scoreBreakdown: { completeness: number; currency: number; diversity: number; reliability: number };
  insights: { category: string; metric: string; value: string | number; detail: string }[];
  recommendations: { action: string; priority: 'high' | 'medium' | 'low'; reason: string }[];
  riskLevel: 'low' | 'medium' | 'high';
  analyzedAt: string;
  reportCount: number;
}

// ═══════════════════════════════════════════════════════════════
// Constants
// ═══════════════════════════════════════════════════════════════

const TABS: { id: TabId; label: string; icon: React.ElementType }[] = [
  { id: 'dashboard', label: 'داشبورد', icon: LayoutDashboard },
  { id: 'etl', label: 'ETL Pipeline', icon: Workflow },
  { id: 'warehouse', label: 'انبار داده', icon: Database },
  { id: 'search', label: 'جستجو', icon: Search },
  { id: 'ml', label: 'تحلیل هوشمند', icon: BrainCircuit },
];

const STATUS_MAP: Record<string, { label: string; color: string; bg: string }> = {
  success: { label: 'موفق', color: 'var(--c-green)', bg: 'rgba(52,211,153,0.1)' },
  running: { label: 'در حال اجرا', color: 'var(--c-blue)', bg: 'rgba(56,189,248,0.1)' },
  failed: { label: 'ناموفق', color: 'var(--c-red)', bg: 'rgba(248,113,113,0.1)' },
  pending: { label: 'در انتظار', color: 'var(--text-sub)', bg: 'rgba(148,163,184,0.1)' },
  partial: { label: 'ناقص', color: 'var(--c-yellow)', bg: 'rgba(251,191,36,0.1)' },
};

const REPORT_CATEGORIES = [
  { value: '', label: 'همه انواع' },
  { value: 'financial_statements', label: 'صورت‌های مالی' },
  { value: 'profit_loss', label: 'سود و زیان' },
  { value: 'balance_sheet', label: 'ترازنامه' },
  { value: 'cash_flow', label: 'جریان نقد' },
  { value: 'equity_changes', label: 'تغییرات حقوق صاحبان' },
  { value: 'interpretive_report', label: 'گزارش تفسیری' },
];

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  if (ms < 60000) return `${(ms / 1000).toFixed(1)}s`;
  return `${(ms / 60000).toFixed(1)}m`;
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('fa-IR', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return iso;
  }
}

function Spinner({ className = 'w-5 h-5' }: { className?: string }) {
  return <Loader2 className={`${className} animate-spin`} style={{ color: 'var(--c-blue)' }} />;
}

// ═══════════════════════════════════════════════════════════════
// Main Component
// ═══════════════════════════════════════════════════════════════

export default function Home() {
  const [tab, setTab] = useState<TabId>('dashboard');

  // ── Dashboard State ──
  const [stats, setStats] = useState<Stats | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState('');
  const [recentRuns, setRecentRuns] = useState<HistoryItem[]>([]);
  const [recentLoading, setRecentLoading] = useState(true);

  // ── ETL State ──
  const [etlPackage, setEtlPackage] = useState<'single_symbol' | 'full_sync'>('single_symbol');
  const [etlSymbol, setEtlSymbol] = useState('');
  const [etlSymbolSuggestions, setEtlSymbolSuggestions] = useState<ReturnType<typeof searchSymbols>>([]);
  const [etlStarting, setEtlStarting] = useState(false);
  const [etlError, setEtlError] = useState('');
  const [etlStatus, setEtlStatus] = useState<EtlStatusItem | null>(null);
  const [etlStatusLoading, setEtlStatusLoading] = useState(false);
  const [etlHistory, setEtlHistory] = useState<HistoryItem[]>([]);
  const [etlHistoryLoading, setEtlHistoryLoading] = useState(false);
  const etlPollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const etlSymbolRef = useRef<HTMLDivElement>(null);

  // ── Warehouse State ──
  const [whSubTab, setWhSubTab] = useState<'companies' | 'reports'>('companies');
  const [companies, setCompanies] = useState<Company[]>([]);
  const [companiesLoading, setCompaniesLoading] = useState(true);
  const [companiesSearch, setCompaniesSearch] = useState('');
  const [selectedCompanyId, setSelectedCompanyId] = useState<number | null>(null);
  const [companyReports, setCompanyReports] = useState<Report[]>([]);
  const [companyReportsLoading, setCompanyReportsLoading] = useState(false);
  const [reports, setReports] = useState<Report[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [reportFilterType, setReportFilterType] = useState('');
  const [reportFilterYear, setReportFilterYear] = useState('');
  const [reportFilterAudited, setReportFilterAudited] = useState(false);

  // ── Search State ──
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ companies: Company[]; reports: Report[] } | null>(null);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState('');
  const searchDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── ML State ──
  const [mlCompanies, setMlCompanies] = useState<Company[]>([]);
  const [mlCompaniesLoading, setMlCompaniesLoading] = useState(false);
  const [mlSelectedCompany, setMlSelectedCompany] = useState<number | null>(null);
  const [mlLoading, setMlLoading] = useState(false);
  const [mlResult, setMlResult] = useState<MlResult | null>(null);
  const [mlError, setMlError] = useState('');

  // ═══════════════════════════════════════════════════════════════
  // Data Fetchers
  // ═══════════════════════════════════════════════════════════════

  const fetchStats = useCallback(async () => {
    try {
      setStatsLoading(true);
      setStatsError('');
      const res = await fetch('/api/warehouse/stats');
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setStats(data);
    } catch (e: unknown) {
      setStatsError(e instanceof Error ? e.message : 'خطا در دریافت آمار');
    } finally {
      setStatsLoading(false);
    }
  }, []);

  const fetchRecentRuns = useCallback(async () => {
    try {
      setRecentLoading(true);
      const res = await fetch('/api/etl/history?limit=5');
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setRecentRuns(data.executions || []);
    } catch {
      // silent
    } finally {
      setRecentLoading(false);
    }
  }, []);

  const fetchEtlStatus = useCallback(async () => {
    try {
      setEtlStatusLoading(true);
      const res = await fetch('/api/etl/status');
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setEtlStatus(data.execution);
    } catch {
      // silent
    } finally {
      setEtlStatusLoading(false);
    }
  }, []);

  const fetchEtlHistory = useCallback(async () => {
    try {
      setEtlHistoryLoading(true);
      const res = await fetch('/api/etl/history?limit=20');
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setEtlHistory(data.executions || []);
    } catch {
      // silent
    } finally {
      setEtlHistoryLoading(false);
    }
  }, []);

  const fetchCompanies = useCallback(async (search?: string) => {
    try {
      setCompaniesLoading(true);
      const params = new URLSearchParams({ page: '1', limit: '50' });
      if (search) params.set('search', search);
      const res = await fetch(`/api/warehouse/companies?${params}`);
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setCompanies(data.companies || []);
    } catch {
      // silent
    } finally {
      setCompaniesLoading(false);
    }
  }, []);

  const fetchCompanyReports = useCallback(async (companyId: number) => {
    try {
      setCompanyReportsLoading(true);
      const res = await fetch(`/api/warehouse/reports?companyId=${companyId}&limit=50`);
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setCompanyReports(data.reports || []);
    } catch {
      // silent
    } finally {
      setCompanyReportsLoading(false);
    }
  }, []);

  const fetchReports = useCallback(async (filters?: { type?: string; year?: string; audited?: boolean }) => {
    try {
      setReportsLoading(true);
      const params = new URLSearchParams({ page: '1', limit: '50' });
      if (filters?.type) params.set('reportType', filters.type);
      if (filters?.year) params.set('year', filters.year);
      if (filters?.audited) params.set('audited', 'true');
      const res = await fetch(`/api/warehouse/reports?${params}`);
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setReports(data.reports || []);
    } catch {
      // silent
    } finally {
      setReportsLoading(false);
    }
  }, []);

  const fetchMlCompanies = useCallback(async () => {
    try {
      setMlCompaniesLoading(true);
      const res = await fetch('/api/warehouse/companies?limit=100');
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setMlCompanies(data.companies || []);
    } catch {
      // silent
    } finally {
      setMlCompaniesLoading(false);
    }
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // ETL Polling
  // ═══════════════════════════════════════════════════════════════

  useEffect(() => {
    if (tab === 'etl') {
      fetchEtlStatus();
      fetchEtlHistory();
    }
  }, [tab, fetchEtlStatus, fetchEtlHistory]);

  useEffect(() => {
    const isRunning = etlStatus?.status === 'running';
    if (isRunning && !etlPollRef.current) {
      etlPollRef.current = setInterval(async () => {
        try {
          const res = await fetch('/api/etl/status');
          const data = await res.json();
          if (data.error) return;
          setEtlStatus(data.execution);
          if (data.execution?.status !== 'running') {
            if (etlPollRef.current) {
              clearInterval(etlPollRef.current);
              etlPollRef.current = null;
            }
            fetchEtlHistory();
          }
        } catch {
          // silent
        }
      }, 3000);
    }
    if (!isRunning && etlPollRef.current) {
      clearInterval(etlPollRef.current);
      etlPollRef.current = null;
    }
    return () => {
      if (etlPollRef.current) {
        clearInterval(etlPollRef.current);
        etlPollRef.current = null;
      }
    };
  }, [etlStatus?.status, fetchEtlHistory]);

  // ═══════════════════════════════════════════════════════════════
  // Tab Effects
  // ═══════════════════════════════════════════════════════════════

  useEffect(() => {
    if (tab === 'dashboard') {
      fetchStats();
      fetchRecentRuns();
    }
  }, [tab, fetchStats, fetchRecentRuns]);

  useEffect(() => {
    if (tab === 'warehouse') {
      fetchCompanies();
      fetchReports();
    }
  }, [tab, fetchCompanies, fetchReports]);

  useEffect(() => {
    if (tab === 'ml' && mlCompanies.length === 0) {
      fetchMlCompanies();
    }
  }, [tab, mlCompanies.length, fetchMlCompanies]);

  // ═══════════════════════════════════════════════════════════════
  // ETL Trigger
  // ═══════════════════════════════════════════════════════════════

  const handleStartEtl = async () => {
    if (etlPackage === 'single_symbol' && !etlSymbol.trim()) return;
    setEtlStarting(true);
    setEtlError('');
    try {
      const body: { package: string; symbol?: string } = { package: etlPackage };
      if (etlPackage === 'single_symbol') body.symbol = etlSymbol.trim();
      const res = await fetch('/api/etl/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setEtlSymbol('');
      setEtlSymbolSuggestions([]);
      // Fetch latest status after a short delay
      setTimeout(() => fetchEtlStatus(), 1000);
    } catch (e: unknown) {
      setEtlError(e instanceof Error ? e.message : 'خطا در شروع ETL');
    } finally {
      setEtlStarting(false);
    }
  };

  // ═══════════════════════════════════════════════════════════════
  // Symbol Autocomplete for ETL
  // ═══════════════════════════════════════════════════════════════

  const handleEtlSymbolChange = (value: string) => {
    setEtlSymbol(value);
    if (value.length >= 1) {
      setEtlSymbolSuggestions(searchSymbols(value));
    } else {
      setEtlSymbolSuggestions([]);
    }
  };

  // ═══════════════════════════════════════════════════════════════
  // Search
  // ═══════════════════════════════════════════════════════════════

  const handleSearch = useCallback(async (query: string) => {
    if (!query.trim()) {
      setSearchResults(null);
      return;
    }
    setSearchLoading(true);
    setSearchError('');
    try {
      const res = await fetch(`/api/search?q=${encodeURIComponent(query.trim())}`);
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setSearchResults({ companies: data.companies || [], reports: data.reports || [] });
    } catch (e: unknown) {
      setSearchError(e instanceof Error ? e.message : 'خطا در جستجو');
    } finally {
      setSearchLoading(false);
    }
  }, []);

  const onSearchInputChange = (value: string) => {
    setSearchQuery(value);
    if (searchDebounceRef.current) clearTimeout(searchDebounceRef.current);
    searchDebounceRef.current = setTimeout(() => handleSearch(value), 400);
  };

  // ═══════════════════════════════════════════════════════════════
  // Warehouse interactions
  // ═══════════════════════════════════════════════════════════════

  const handleCompanySearch = (value: string) => {
    setCompaniesSearch(value);
    setSelectedCompanyId(null);
    setCompanyReports([]);
    fetchCompanies(value || undefined);
  };

  const handleSelectCompany = (company: Company) => {
    setSelectedCompanyId(company.id);
    fetchCompanyReports(company.id);
  };

  const handleBackToCompanies = () => {
    setSelectedCompanyId(null);
    setCompanyReports([]);
  };

  const handleReportFilter = () => {
    fetchReports({
      type: reportFilterType || undefined,
      year: reportFilterYear || undefined,
      audited: reportFilterAudited || undefined,
    });
  };

  // ═══════════════════════════════════════════════════════════════
  // ML Analyze
  // ═══════════════════════════════════════════════════════════════

  const handleMlAnalyze = async () => {
    if (!mlSelectedCompany) return;
    setMlLoading(true);
    setMlError('');
    setMlResult(null);
    try {
      const res = await fetch('/api/ml/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companyId: mlSelectedCompany }),
      });
      const data = await res.json();
      if (data.error) throw new Error(data.message);
      setMlResult(data);
    } catch (e: unknown) {
      setMlError(e instanceof Error ? e.message : 'خطا در تحلیل');
    } finally {
      setMlLoading(false);
    }
  };

  // ═══════════════════════════════════════════════════════════════
  // Helper: Navigate from search
  // ═══════════════════════════════════════════════════════════════

  const goToCompanyReports = (companyId: number) => {
    setTab('warehouse');
    setWhSubTab('companies');
    setSelectedCompanyId(companyId);
    fetchCompanyReports(companyId);
    fetchCompanies();
  };

  // ═══════════════════════════════════════════════════════════════
  // Status Badge
  // ═══════════════════════════════════════════════════════════════

  const StatusBadge = ({ status }: { status: string }) => {
    const s = STATUS_MAP[status] || STATUS_MAP.pending;
    const isRunning = status === 'running';
    return (
      <span
        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-bold"
        style={{ background: s.bg, color: s.color }}
      >
        <span
          className="w-2 h-2 rounded-full flex-shrink-0"
          style={{ background: s.color, animation: isRunning ? 'pulse 2s infinite' : 'none' }}
        />
        {s.label}
      </span>
    );
  };

  // ═══════════════════════════════════════════════════════════════
  // Render: Dashboard Tab
  // ═══════════════════════════════════════════════════════════════

  const renderDashboard = () => (
    <div className="fade-in space-y-6">
      {/* Stat Cards */}
      <div className="grid grid-cols-2 gap-4">
        {/* Companies */}
        <div className="rounded-xl p-5" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold" style={{ color: 'var(--text-sub)' }}>شرکت‌ها</span>
            <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: 'rgba(56,189,248,0.1)' }}>
              <Building2 className="w-5 h-5" style={{ color: 'var(--c-blue)' }} />
            </div>
          </div>
          {statsLoading ? <Spinner /> : (
            <div className="text-3xl font-black" style={{ color: 'var(--c-blue)' }}>
              {stats?.totalCompanies?.toLocaleString('fa-IR') ?? '—'}
            </div>
          )}
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-sub)' }}>بُعد شرکت</div>
        </div>
        {/* Reports */}
        <div className="rounded-xl p-5" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold" style={{ color: 'var(--text-sub)' }}>گزارش‌ها</span>
            <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: 'rgba(52,211,153,0.1)' }}>
              <FileText className="w-5 h-5" style={{ color: 'var(--c-green)' }} />
            </div>
          </div>
          {statsLoading ? <Spinner /> : (
            <div className="text-3xl font-black" style={{ color: 'var(--c-green)' }}>
              {stats?.totalReports?.toLocaleString('fa-IR') ?? '—'}
            </div>
          )}
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-sub)' }}>جدول واقعی</div>
        </div>
        {/* Staging */}
        <div className="rounded-xl p-5" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold" style={{ color: 'var(--text-sub)' }}>داده خام</span>
            <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: 'rgba(251,191,36,0.1)' }}>
              <Archive className="w-5 h-5" style={{ color: 'var(--c-yellow)' }} />
            </div>
          </div>
          {statsLoading ? <Spinner /> : (
            <div className="text-3xl font-black" style={{ color: 'var(--c-yellow)' }}>
              {stats?.totalStaged?.toLocaleString('fa-IR') ?? '—'}
            </div>
          )}
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-sub)' }}>Staging Area</div>
        </div>
        {/* ETL Runs */}
        <div className="rounded-xl p-5" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
          <div className="flex items-center justify-between mb-3">
            <span className="text-xs font-bold" style={{ color: 'var(--text-sub)' }}>اجرای ETL</span>
            <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: 'rgba(167,139,250,0.1)' }}>
              <Workflow className="w-5 h-5" style={{ color: 'var(--c-purple)' }} />
            </div>
          </div>
          {statsLoading ? <Spinner /> : (
            <div className="text-3xl font-black" style={{ color: 'var(--c-purple)' }}>
              {stats?.etlStats?.totalRuns?.toLocaleString('fa-IR') ?? '—'}
            </div>
          )}
          <div className="text-[11px] mt-1" style={{ color: 'var(--text-sub)' }}>
            نرخ موفقیت: {stats?.etlStats?.successRate ?? 0}%
          </div>
        </div>
      </div>

      {statsError && (
        <div className="p-3 rounded-lg text-sm flex items-center gap-2" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.2)' }}>
          <XCircle className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--c-red)' }} />
          <span style={{ color: 'var(--c-red)' }}>{statsError}</span>
        </div>
      )}

      {/* Recent ETL Executions */}
      <div className="rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
        <div className="px-5 py-4 flex items-center justify-between" style={{ borderBottom: '1px solid var(--border-fin)' }}>
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4" style={{ color: 'var(--c-blue)' }} />
            <h3 className="text-sm font-bold m-0" style={{ color: 'var(--text-main)' }}>آخرین اجراهای ETL</h3>
          </div>
          <button
            onClick={() => setTab('etl')}
            className="text-xs font-bold"
            style={{ color: 'var(--c-blue)' }}
          >
            مشاهده همه ←
          </button>
        </div>
        <div className="overflow-x-auto">
          {recentLoading ? (
            <div className="p-8 flex justify-center"><Spinner /></div>
          ) : recentRuns.length === 0 ? (
            <div className="p-8 text-center text-sm" style={{ color: 'var(--text-sub)' }}>
              هنوز اجرایی ثبت نشده است
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead>
                <tr style={{ borderBottom: '1px solid var(--border-fin)' }}>
                  <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>پکیج</th>
                  <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>وضعیت</th>
                  <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>استخراج</th>
                  <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>بارگذاری</th>
                  <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>مدت</th>
                  <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>زمان</th>
                </tr>
              </thead>
              <tbody>
                {recentRuns.map((run) => (
                  <tr key={run.id} style={{ borderBottom: '1px solid rgba(51,65,85,0.5)' }}>
                    <td className="px-5 py-3 font-bold" style={{ color: 'var(--text-main)' }}>{run['package.name']}</td>
                    <td className="px-5 py-3"><StatusBadge status={run.status} /></td>
                    <td className="px-5 py-3" style={{ color: 'var(--text-sub)' }}>{run.recordsExtracted.toLocaleString('fa-IR')}</td>
                    <td className="px-5 py-3" style={{ color: 'var(--text-sub)' }}>{run.recordsLoaded.toLocaleString('fa-IR')}</td>
                    <td className="px-5 py-3 font-mono text-xs" style={{ color: 'var(--text-sub)' }}>{formatDuration(run.durationMs)}</td>
                    <td className="px-5 py-3 text-xs" style={{ color: 'var(--text-sub)' }}>{formatDate(run.startedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );

  // ═══════════════════════════════════════════════════════════════
  // Render: ETL Tab
  // ═══════════════════════════════════════════════════════════════

  const renderEtl = () => {
    const phase = etlStatus?.phase || '';
    const phases = ['extract', 'transform', 'load'] as const;
    const phaseLabels: Record<string, { label: string; icon: React.ElementType }> = {
      extract: { label: 'استخراج (Extract)', icon: Download },
      transform: { label: 'تبدیل (Transform)', icon: RefreshCw },
      load: { label: 'بارگذاری (Load)', icon: Upload },
    };
    const phaseRecords: Record<string, number> = {
      extract: etlStatus?.recordsExtracted || 0,
      transform: etlStatus?.recordsTransformed || 0,
      load: etlStatus?.recordsLoaded || 0,
    };

    const getPhaseStatus = (p: string) => {
      if (!etlStatus) return 'pending';
      if (etlStatus.status === 'failed' && phase === p) return 'error';
      if (etlStatus.status === 'success' || etlStatus.status === 'partial') return 'done';
      const phaseIdx = phases.indexOf(phase as typeof phases[number]);
      const pIdx = phases.indexOf(p as typeof phases[number]);
      if (pIdx < phaseIdx) return 'done';
      if (pIdx === phaseIdx) return 'running';
      return 'pending';
    };

    return (
      <div className="fade-in space-y-6">
        {/* Trigger Section */}
        <div className="rounded-xl p-5" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
          <h3 className="text-sm font-bold mb-4" style={{ color: 'var(--text-main)' }}>
            <Play className="w-4 h-4 inline-block ml-2" style={{ color: 'var(--c-blue)' }} />
            شروع اجرای ETL
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            {/* Package Type */}
            <div>
              <label className="block text-xs font-bold mb-2" style={{ color: 'var(--text-sub)' }}>نوع پکیج</label>
              <div className="relative">
                <select
                  value={etlPackage}
                  onChange={(e) => setEtlPackage(e.target.value as 'single_symbol' | 'full_sync')}
                  className="w-full h-10 rounded-lg px-3 text-sm appearance-none"
                  style={{
                    background: 'var(--bg-app)',
                    border: '1px solid var(--border-fin)',
                    color: 'var(--text-main)',
                  }}
                  dir="rtl"
                >
                  <option value="single_symbol">یک نماد</option>
                  <option value="full_sync">همه نمادها</option>
                </select>
                <ChevronDown className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-sub)' }} />
              </div>
            </div>
            {/* Symbol Input */}
            {etlPackage === 'single_symbol' && (
              <div className="relative" ref={etlSymbolRef}>
                <label className="block text-xs font-bold mb-2" style={{ color: 'var(--text-sub)' }}>نماد</label>
                <Input
                  value={etlSymbol}
                  onChange={(e) => handleEtlSymbolChange(e.target.value)}
                  placeholder="نام یا نماد شرکت..."
                  className="h-10"
                  style={{
                    background: 'var(--bg-app)',
                    border: '1px solid var(--border-fin)',
                    color: 'var(--text-main)',
                  }}
                  dir="rtl"
                  autoComplete="off"
                />
                {etlSymbolSuggestions.length > 0 && (
                  <div
                    className="absolute top-full left-0 right-0 mt-1 rounded-lg overflow-hidden z-50"
                    style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}
                  >
                    {etlSymbolSuggestions.map((s) => (
                      <button
                        key={s.symbol}
                        onClick={() => {
                          setEtlSymbol(s.symbol);
                          setEtlSymbolSuggestions([]);
                        }}
                        className="w-full px-4 py-2.5 text-right flex items-center justify-between gap-3 hover:bg-white/5 transition-colors"
                        dir="rtl"
                      >
                        <div>
                          <div className="text-sm font-bold" style={{ color: 'var(--text-main)' }}>{s.symbol}</div>
                          <div className="text-xs" style={{ color: 'var(--text-sub)' }}>{s.name}</div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded" style={{ background: 'rgba(56,189,248,0.1)', color: 'var(--c-blue)' }}>
                          {s.category}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
          {etlError && (
            <div className="mb-4 p-3 rounded-lg text-sm flex items-center gap-2" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.2)' }}>
              <XCircle className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--c-red)' }} />
              <span style={{ color: 'var(--c-red)' }}>{etlError}</span>
            </div>
          )}
          <Button
            onClick={handleStartEtl}
            disabled={etlStarting || (etlPackage === 'single_symbol' && !etlSymbol.trim())}
            className="w-full sm:w-auto h-11 px-8 text-sm font-bold gap-2"
            style={{ background: 'var(--c-blue)', color: '#0b1120' }}
          >
            {etlStarting ? <Spinner className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            شروع ETL
          </Button>
        </div>

        {/* Pipeline Visualization */}
        {etlStatus && (
          <div className="rounded-xl p-5" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
            <div className="flex items-center justify-between mb-5">
              <h3 className="text-sm font-bold m-0" style={{ color: 'var(--text-main)' }}>
                وضعیت اجرای #{etlStatus.id}
              </h3>
              <StatusBadge status={etlStatus.status} />
            </div>

            {/* Pipeline Steps */}
            <div className="flex items-center justify-between gap-2 mb-6">
              {phases.map((p, idx) => {
                const pStatus = getPhaseStatus(p);
                const PhaseIcon = phaseLabels[p]?.icon || Download;
                const isActive = pStatus === 'running';
                const isDone = pStatus === 'done';
                const isError = pStatus === 'error';
                return (
                  <div key={p} className="flex items-center gap-2 flex-1">
                    <div
                      className="flex-1 flex items-center gap-3 p-3 rounded-lg transition-all"
                      style={{
                        background: isActive ? 'rgba(56,189,248,0.1)' : isDone ? 'rgba(52,211,153,0.05)' : 'transparent',
                        border: `1px solid ${isActive ? 'rgba(56,189,248,0.3)' : isDone ? 'rgba(52,211,153,0.2)' : 'var(--border-fin)'}`,
                      }}
                    >
                      <div
                        className="w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{
                          background: isError ? 'rgba(248,113,113,0.1)' : isDone ? 'rgba(52,211,153,0.15)' : isActive ? 'rgba(56,189,248,0.15)' : 'rgba(148,163,184,0.1)',
                        }}
                      >
                        {isDone ? (
                          <CheckCircle2 className="w-5 h-5" style={{ color: 'var(--c-green)' }} />
                        ) : isError ? (
                          <XCircle className="w-5 h-5" style={{ color: 'var(--c-red)' }} />
                        ) : (
                          <PhaseIcon className={`w-5 h-5 ${isActive ? 'animate-pulse' : ''}`} style={{ color: isActive ? 'var(--c-blue)' : 'var(--text-sub)' }} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate" style={{ color: isActive ? 'var(--c-blue)' : isDone ? 'var(--c-green)' : 'var(--text-sub)' }}>
                          {phaseLabels[p]?.label || p}
                        </div>
                        <div className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--text-sub)' }}>
                          {phaseRecords[p].toLocaleString('fa-IR')} رکورد
                        </div>
                      </div>
                    </div>
                    {idx < phases.length - 1 && (
                      <ArrowLeft className="w-4 h-4 flex-shrink-0" style={{ color: isDone ? 'var(--c-green)' : 'var(--border-fin)' }} />
                    )}
                  </div>
                );
              })}
            </div>

            {/* Error Message */}
            {etlStatus.errorMessage && (
              <div className="p-3 rounded-lg text-sm flex items-start gap-2" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.2)' }}>
                <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: 'var(--c-red)' }} />
                <span style={{ color: 'var(--c-red)' }}>{etlStatus.errorMessage}</span>
              </div>
            )}

            {/* Meta */}
            <div className="flex flex-wrap gap-4 mt-4 text-xs" style={{ color: 'var(--text-sub)' }}>
              <span>مدت: <strong className="font-mono" style={{ color: 'var(--text-main)' }}>{formatDuration(etlStatus.durationMs)}</strong></span>
              {etlStatus.company && (
                <span>نماد: <strong style={{ color: 'var(--text-main)' }}>{etlStatus.company.symbol}</strong></span>
              )}
              <span>شروع: {formatDate(etlStatus.startedAt)}</span>
              {etlStatus.recordsError > 0 && (
                <span style={{ color: 'var(--c-red)' }}>خطا: {etlStatus.recordsError.toLocaleString('fa-IR')} رکورد</span>
              )}
            </div>
          </div>
        )}

        {!etlStatus && etlStatusLoading && (
          <div className="rounded-xl p-12 flex justify-center" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
            <Spinner className="w-8 h-8" />
          </div>
        )}

        {/* History Section */}
        <div className="rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
          <div className="px-5 py-4" style={{ borderBottom: '1px solid var(--border-fin)' }}>
            <h3 className="text-sm font-bold m-0" style={{ color: 'var(--text-main)' }}>
              تاریخچه اجراها
            </h3>
          </div>
          <div className="overflow-x-auto">
            {etlHistoryLoading ? (
              <div className="p-8 flex justify-center"><Spinner /></div>
            ) : etlHistory.length === 0 ? (
              <div className="p-8 text-center text-sm" style={{ color: 'var(--text-sub)' }}>
                هنوز اجرایی ثبت نشده است
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--border-fin)' }}>
                    <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>#</th>
                    <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>پکیج</th>
                    <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>وضعیت</th>
                    <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>استخراج</th>
                    <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>تبدیل</th>
                    <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>بارگذاری</th>
                    <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>مدت</th>
                    <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>زمان</th>
                  </tr>
                </thead>
                <tbody>
                  {etlHistory.map((run) => (
                    <tr key={run.id} style={{ borderBottom: '1px solid rgba(51,65,85,0.5)' }}>
                      <td className="px-5 py-3 font-mono text-xs" style={{ color: 'var(--text-sub)' }}>{run.id}</td>
                      <td className="px-5 py-3 font-bold" style={{ color: 'var(--text-main)' }}>{run['package.name']}</td>
                      <td className="px-5 py-3"><StatusBadge status={run.status} /></td>
                      <td className="px-5 py-3" style={{ color: 'var(--text-sub)' }}>{run.recordsExtracted.toLocaleString('fa-IR')}</td>
                      <td className="px-5 py-3" style={{ color: 'var(--text-sub)' }}>{run.recordsTransformed.toLocaleString('fa-IR')}</td>
                      <td className="px-5 py-3" style={{ color: 'var(--text-sub)' }}>{run.recordsLoaded.toLocaleString('fa-IR')}</td>
                      <td className="px-5 py-3 font-mono text-xs" style={{ color: 'var(--text-sub)' }}>{formatDuration(run.durationMs)}</td>
                      <td className="px-5 py-3 text-xs" style={{ color: 'var(--text-sub)' }}>{formatDate(run.startedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    );
  };

  // ═══════════════════════════════════════════════════════════════
  // Render: Warehouse Tab
  // ═══════════════════════════════════════════════════════════════

  const renderWarehouse = () => (
    <div className="fade-in space-y-4">
      {/* Sub-tabs */}
      <div className="flex gap-2">
        {([
          { id: 'companies' as const, label: 'شرکت‌ها' },
          { id: 'reports' as const, label: 'گزارش‌ها' },
        ]).map((st) => (
          <button
            key={st.id}
            onClick={() => setWhSubTab(st.id)}
            className="px-4 py-2 rounded-lg text-sm font-bold transition-colors"
            style={{
              background: whSubTab === st.id ? 'rgba(56,189,248,0.15)' : 'transparent',
              color: whSubTab === st.id ? 'var(--c-blue)' : 'var(--text-sub)',
              border: `1px solid ${whSubTab === st.id ? 'rgba(56,189,248,0.3)' : 'var(--border-fin)'}`,
            }}
          >
            {st.label}
          </button>
        ))}
      </div>

      {/* Companies Sub-tab */}
      {whSubTab === 'companies' && (
        <div className="space-y-4">
          {/* Back button when viewing reports */}
          {selectedCompanyId ? (
            <>
              <button
                onClick={handleBackToCompanies}
                className="flex items-center gap-2 text-sm font-bold"
                style={{ color: 'var(--c-blue)' }}
              >
                <ArrowLeft className="w-4 h-4" />
                بازگشت به لیست شرکت‌ها
              </button>
              <div className="rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
                <div className="px-5 py-4" style={{ borderBottom: '1px solid var(--border-fin)' }}>
                  <h3 className="text-sm font-bold m-0" style={{ color: 'var(--text-main)' }}>
                    گزارش‌های شرکت
                  </h3>
                </div>
                <div className="overflow-x-auto">
                  {companyReportsLoading ? (
                    <div className="p-8 flex justify-center"><Spinner /></div>
                  ) : companyReports.length === 0 ? (
                    <div className="p-8 text-center text-sm" style={{ color: 'var(--text-sub)' }}>
                      گزارشی یافت نشد
                    </div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--border-fin)' }}>
                          <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>نوع گزارش</th>
                          <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>دوره</th>
                          <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>تاریخ</th>
                          <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>حسابرسی</th>
                          <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>لینک</th>
                        </tr>
                      </thead>
                      <tbody>
                        {companyReports.map((r) => (
                          <tr key={r.id} style={{ borderBottom: '1px solid rgba(51,65,85,0.5)' }}>
                            <td className="px-5 py-3">
                              <div className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>{r.reportType?.title || '—'}</div>
                              <div className="text-[10px]" style={{ color: 'var(--text-sub)' }}>{r.reportType?.code || ''}</div>
                            </td>
                            <td className="px-5 py-3 text-xs" style={{ color: 'var(--text-sub)' }}>{r.period?.label || '—'}</td>
                            <td className="px-5 py-3 text-xs" style={{ color: 'var(--text-sub)' }}>{formatDate(r.publishDate)}</td>
                            <td className="px-5 py-3">
                              {r.isAudited ? (
                                <span className="px-2 py-0.5 rounded text-[10px] font-bold" style={{ background: 'rgba(52,211,153,0.1)', color: 'var(--c-green)' }}>حسابرسی‌شده</span>
                              ) : (
                                <span className="px-2 py-0.5 rounded text-[10px]" style={{ background: 'rgba(148,163,184,0.1)', color: 'var(--text-sub)' }}>غیر حسابرسی</span>
                              )}
                            </td>
                            <td className="px-5 py-3">
                              <a href={r.url} target="_blank" rel="noopener noreferrer">
                                <ExternalLink className="w-4 h-4" style={{ color: 'var(--c-blue)' }} />
                              </a>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Search */}
              <div className="relative">
                <Input
                  value={companiesSearch}
                  onChange={(e) => handleCompanySearch(e.target.value)}
                  placeholder="جستجوی شرکت..."
                  className="h-10"
                  style={{
                    background: 'var(--bg-app)',
                    border: '1px solid var(--border-fin)',
                    color: 'var(--text-main)',
                  }}
                  dir="rtl"
                />
              </div>
              {/* Companies Table */}
              <div className="rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
                <div className="overflow-x-auto">
                  {companiesLoading ? (
                    <div className="p-8 flex justify-center"><Spinner /></div>
                  ) : companies.length === 0 ? (
                    <div className="p-8 text-center text-sm" style={{ color: 'var(--text-sub)' }}>
                      شرکتی یافت نشد
                    </div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead>
                        <tr style={{ borderBottom: '1px solid var(--border-fin)' }}>
                          <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>نماد</th>
                          <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>نام</th>
                          <th className="text-right px-5 py-3 text-xs font-bold hidden sm:table-cell" style={{ color: 'var(--text-sub)' }}>صنعت</th>
                          <th className="text-right px-5 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>گزارش</th>
                        </tr>
                      </thead>
                      <tbody>
                        {companies.map((c) => (
                          <tr
                            key={c.id}
                            onClick={() => handleSelectCompany(c)}
                            className="cursor-pointer hover:bg-white/5 transition-colors"
                            style={{ borderBottom: '1px solid rgba(51,65,85,0.5)' }}
                          >
                            <td className="px-5 py-3">
                              <span className="px-2 py-1 rounded-md text-xs font-bold" style={{ background: 'rgba(56,189,248,0.1)', color: 'var(--c-blue)' }}>
                                {c.symbol}
                              </span>
                            </td>
                            <td className="px-5 py-3 font-bold" style={{ color: 'var(--text-main)' }}>{c.name}</td>
                            <td className="px-5 py-3 text-xs hidden sm:table-cell" style={{ color: 'var(--text-sub)' }}>{c.industry || '—'}</td>
                            <td className="px-5 py-3 text-xs font-mono" style={{ color: 'var(--text-sub)' }}>{c.reportCount.toLocaleString('fa-IR')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* Reports Sub-tab */}
      {whSubTab === 'reports' && (
        <div className="space-y-4">
          {/* Filters */}
          <div className="flex flex-wrap gap-3 items-end">
            <div>
              <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--text-sub)' }}>نوع گزارش</label>
              <div className="relative">
                <select
                  value={reportFilterType}
                  onChange={(e) => setReportFilterType(e.target.value)}
                  className="h-9 rounded-lg px-3 text-xs appearance-none min-w-[160px]"
                  style={{ background: 'var(--bg-app)', border: '1px solid var(--border-fin)', color: 'var(--text-main)' }}
                  dir="rtl"
                >
                  {REPORT_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
                <ChevronDown className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-sub)' }} />
              </div>
            </div>
            <div>
              <label className="block text-[11px] font-bold mb-1.5" style={{ color: 'var(--text-sub)' }}>سال</label>
              <Input
                value={reportFilterYear}
                onChange={(e) => setReportFilterYear(e.target.value)}
                placeholder="مثلاً 1403"
                className="h-9 w-24 text-xs"
                style={{ background: 'var(--bg-app)', border: '1px solid var(--border-fin)', color: 'var(--text-main)' }}
                dir="rtl"
              />
            </div>
            <button
              onClick={() => { setReportFilterAudited(!reportFilterAudited); }}
              className="h-9 px-3 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-colors"
              style={{
                background: reportFilterAudited ? 'rgba(52,211,153,0.15)' : 'var(--bg-app)',
                border: `1px solid ${reportFilterAudited ? 'rgba(52,211,153,0.3)' : 'var(--border-fin)'}`,
                color: reportFilterAudited ? 'var(--c-green)' : 'var(--text-sub)',
              }}
            >
              <CheckCircle2 className="w-3.5 h-3.5" />
              حسابرسی‌شده
            </button>
            <Button
              onClick={handleReportFilter}
              size="sm"
              className="h-9 gap-1.5"
              style={{ background: 'var(--c-blue)', color: '#0b1120' }}
            >
              <Filter className="w-3.5 h-3.5" />
              فیلتر
            </Button>
          </div>

          {/* Reports Table */}
          <div className="rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
            <div className="overflow-x-auto">
              {reportsLoading ? (
                <div className="p-8 flex justify-center"><Spinner /></div>
              ) : reports.length === 0 ? (
                <div className="p-8 text-center text-sm" style={{ color: 'var(--text-sub)' }}>
                  گزارشی یافت نشد
                </div>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border-fin)' }}>
                      <th className="text-right px-4 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>نماد</th>
                      <th className="text-right px-4 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>نوع</th>
                      <th className="text-right px-4 py-3 text-xs font-bold hidden md:table-cell" style={{ color: 'var(--text-sub)' }}>دوره</th>
                      <th className="text-right px-4 py-3 text-xs font-bold hidden sm:table-cell" style={{ color: 'var(--text-sub)' }}>تاریخ</th>
                      <th className="text-right px-4 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>وضعیت</th>
                      <th className="text-right px-4 py-3 text-xs font-bold" style={{ color: 'var(--text-sub)' }}>لینک</th>
                    </tr>
                  </thead>
                  <tbody>
                    {reports.map((r) => (
                      <tr key={r.id} style={{ borderBottom: '1px solid rgba(51,65,85,0.5)' }}>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded text-xs font-bold" style={{ background: 'rgba(56,189,248,0.1)', color: 'var(--c-blue)' }}>
                            {r.company?.symbol || '—'}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>{r.reportType?.title || '—'}</div>
                        </td>
                        <td className="px-4 py-3 text-xs hidden md:table-cell" style={{ color: 'var(--text-sub)' }}>{r.period?.label || '—'}</td>
                        <td className="px-4 py-3 text-xs hidden sm:table-cell" style={{ color: 'var(--text-sub)' }}>{formatDate(r.publishDate)}</td>
                        <td className="px-4 py-3">
                          {r.isAudited ? (
                            <span className="px-2 py-0.5 rounded text-[10px] font-bold" style={{ background: 'rgba(52,211,153,0.1)', color: 'var(--c-green)' }}>حسابرسی</span>
                          ) : (
                            <span className="px-2 py-0.5 rounded text-[10px]" style={{ background: 'rgba(148,163,184,0.1)', color: 'var(--text-sub)' }}>عادی</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <a href={r.url} target="_blank" rel="noopener noreferrer">
                            <ExternalLink className="w-4 h-4" style={{ color: 'var(--c-blue)' }} />
                          </a>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );

  // ═══════════════════════════════════════════════════════════════
  // Render: Search Tab
  // ═══════════════════════════════════════════════════════════════

  const renderSearch = () => (
    <div className="fade-in space-y-6">
      {/* Search Input */}
      <div className="max-w-2xl mx-auto">
        <div className="rounded-xl p-8" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
          <div className="text-center mb-6">
            <Search className="w-10 h-10 mx-auto mb-3" style={{ color: 'var(--c-blue)' }} />
            <h2 className="text-lg font-black m-0 mb-1" style={{ color: 'var(--text-main)' }}>جستجوی جامع</h2>
            <p className="text-xs m-0" style={{ color: 'var(--text-sub)' }}>شرکت‌ها و گزارش‌های مالی را جستجو کنید</p>
          </div>
          <div className="relative">
            <Input
              value={searchQuery}
              onChange={(e) => onSearchInputChange(e.target.value)}
              placeholder="نام شرکت، نماد یا نوع گزارش..."
              className="h-12 text-base"
              style={{
                background: 'var(--bg-app)',
                border: '1px solid var(--border-fin)',
                color: 'var(--text-main)',
              }}
              dir="rtl"
              autoFocus
            />
            {searchLoading && (
              <div className="absolute left-3 top-1/2 -translate-y-1/2">
                <Spinner className="w-5 h-5" />
              </div>
            )}
          </div>
        </div>
      </div>

      {searchError && (
        <div className="max-w-2xl mx-auto p-3 rounded-lg text-sm flex items-center gap-2" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.2)' }}>
          <XCircle className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--c-red)' }} />
          <span style={{ color: 'var(--c-red)' }}>{searchError}</span>
        </div>
      )}

      {/* Results */}
      {searchResults && (
        <div className="max-w-2xl mx-auto space-y-6">
          <div className="text-xs" style={{ color: 'var(--text-sub)' }}>
            {(searchResults.companies.length + searchResults.reports.length).toLocaleString('fa-IR')} نتیجه
          </div>

          {/* Companies */}
          {searchResults.companies.length > 0 && (
            <div className="rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              <div className="px-5 py-3 flex items-center gap-2" style={{ borderBottom: '1px solid var(--border-fin)' }}>
                <Building2 className="w-4 h-4" style={{ color: 'var(--c-blue)' }} />
                <span className="text-sm font-bold" style={{ color: 'var(--text-main)' }}>شرکت‌ها</span>
                <span className="text-xs px-2 py-0.5 rounded" style={{ background: 'rgba(56,189,248,0.1)', color: 'var(--c-blue)' }}>
                  {searchResults.companies.length}
                </span>
              </div>
              <div>
                {searchResults.companies.map((c) => (
                  <button
                    key={c.id}
                    onClick={() => goToCompanyReports(c.id)}
                    className="w-full px-5 py-3 flex items-center justify-between gap-3 hover:bg-white/5 transition-colors text-right"
                    style={{ borderBottom: '1px solid rgba(51,65,85,0.5)' }}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold" style={{ color: 'var(--text-main)' }}>{c.name}</span>
                        <span className="text-xs px-2 py-0.5 rounded font-bold" style={{ background: 'rgba(56,189,248,0.1)', color: 'var(--c-blue)' }}>
                          {c.symbol}
                        </span>
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-sub)' }}>
                        {c.industry} · {c.reportCount.toLocaleString('fa-IR')} گزارش
                      </div>
                    </div>
                    <ArrowLeft className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--text-sub)' }} />
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Reports */}
          {searchResults.reports.length > 0 && (
            <div className="rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              <div className="px-5 py-3 flex items-center gap-2" style={{ borderBottom: '1px solid var(--border-fin)' }}>
                <FileText className="w-4 h-4" style={{ color: 'var(--c-green)' }} />
                <span className="text-sm font-bold" style={{ color: 'var(--text-main)' }}>گزارش‌ها</span>
                <span className="text-xs px-2 py-0.5 rounded" style={{ background: 'rgba(52,211,153,0.1)', color: 'var(--c-green)' }}>
                  {searchResults.reports.length}
                </span>
              </div>
              <div>
                {searchResults.reports.map((r: any) => (
                  <div
                    key={r.id}
                    className="px-5 py-3 flex items-center justify-between gap-3"
                    style={{ borderBottom: '1px solid rgba(51,65,85,0.5)' }}
                  >
                    <div className="min-w-0 text-right">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs px-2 py-0.5 rounded font-bold" style={{ background: 'rgba(56,189,248,0.1)', color: 'var(--c-blue)' }}>
                          {r.company?.symbol}
                        </span>
                        <span className="text-sm font-bold" style={{ color: 'var(--text-main)' }}>
                          {r.reportType?.title || '—'}
                        </span>
                        {r.isAudited && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded font-bold" style={{ background: 'rgba(52,211,153,0.1)', color: 'var(--c-green)' }}>
                            حسابرسی
                          </span>
                        )}
                      </div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-sub)' }}>
                        {r.period?.label || ''} · {formatDate(r.publishDate)}
                      </div>
                    </div>
                    <a href={r.url} target="_blank" rel="noopener noreferrer" className="flex-shrink-0">
                      <ExternalLink className="w-4 h-4" style={{ color: 'var(--c-blue)' }} />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}

          {searchResults.companies.length === 0 && searchResults.reports.length === 0 && !searchLoading && searchQuery && (
            <div className="text-center py-8">
              <p className="text-sm" style={{ color: 'var(--text-sub)' }}>نتیجه‌ای یافت نشد</p>
            </div>
          )}
        </div>
      )}
    </div>
  );

  // ═══════════════════════════════════════════════════════════════
  // Render: ML Tab
  // ═══════════════════════════════════════════════════════════════

  const renderMl = () => {
    const scoreColor = (s: number) => {
      if (s >= 65) return 'var(--c-green)';
      if (s >= 40) return 'var(--c-yellow)';
      return 'var(--c-red)';
    };
    const riskColors: Record<string, { color: string; bg: string; label: string }> = {
      low: { color: 'var(--c-green)', bg: 'rgba(52,211,153,0.1)', label: 'کم‌ریسک' },
      medium: { color: 'var(--c-yellow)', bg: 'rgba(251,191,36,0.1)', label: 'ریسک متوسط' },
      high: { color: 'var(--c-red)', bg: 'rgba(248,113,113,0.1)', label: 'پرریسک' },
    };
    const priorityColors: Record<string, string> = {
      high: 'var(--c-red)',
      medium: 'var(--c-yellow)',
      low: 'var(--c-green)',
    };
    const priorityLabels: Record<string, string> = {
      high: 'بالا',
      medium: 'متوسط',
      low: 'پایین',
    };

    return (
      <div className="fade-in space-y-6">
        {/* Company Selector */}
        <div className="rounded-xl p-5" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
          <h3 className="text-sm font-bold mb-4" style={{ color: 'var(--text-main)' }}>
            <BrainCircuit className="w-4 h-4 inline-block ml-2" style={{ color: 'var(--c-purple)' }} />
            تحلیل هوشمند داده‌ها
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-end">
            <div>
              <label className="block text-xs font-bold mb-2" style={{ color: 'var(--text-sub)' }}>انتخاب شرکت</label>
              <div className="relative">
                <select
                  value={mlSelectedCompany || ''}
                  onChange={(e) => setMlSelectedCompany(e.target.value ? Number(e.target.value) : null)}
                  className="w-full h-10 rounded-lg px-3 text-sm appearance-none"
                  style={{ background: 'var(--bg-app)', border: '1px solid var(--border-fin)', color: 'var(--text-main)' }}
                  dir="rtl"
                >
                  <option value="">شرکت را انتخاب کنید...</option>
                  {mlCompanies.map((c) => (
                    <option key={c.id} value={c.id}>{c.symbol} — {c.name}</option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" style={{ color: 'var(--text-sub)' }} />
              </div>
            </div>
            <Button
              onClick={handleMlAnalyze}
              disabled={mlLoading || !mlSelectedCompany}
              className="h-10 gap-2 font-bold"
              style={{ background: 'var(--c-purple)', color: '#0b1120' }}
            >
              {mlLoading ? <Spinner className="w-4 h-4" /> : <BrainCircuit className="w-4 h-4" />}
              تحلیل کن
            </Button>
          </div>
        </div>

        {mlError && (
          <div className="p-3 rounded-lg text-sm flex items-center gap-2" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.2)' }}>
            <XCircle className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--c-red)' }} />
            <span style={{ color: 'var(--c-red)' }}>{mlError}</span>
          </div>
        )}

        {mlLoading && (
          <div className="rounded-xl p-12 flex flex-col items-center gap-3" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
            <Spinner className="w-8 h-8" />
            <span className="text-sm" style={{ color: 'var(--text-sub)' }}>در حال تحلیل...</span>
          </div>
        )}

        {/* ML Results */}
        {mlResult && !mlLoading && (
          <div className="space-y-4">
            {/* Score + Risk */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {/* Score Gauge */}
              <div className="rounded-xl p-5 flex flex-col items-center justify-center sm:col-span-1" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
                <div className="text-xs font-bold mb-3" style={{ color: 'var(--text-sub)' }}>امتیاز کلی</div>
                <div className="relative w-24 h-24">
                  <svg className="w-24 h-24 -rotate-90" viewBox="0 0 100 100">
                    <circle cx="50" cy="50" r="42" fill="none" stroke="var(--border-fin)" strokeWidth="8" />
                    <circle
                      cx="50" cy="50" r="42" fill="none"
                      stroke={scoreColor(mlResult.score)}
                      strokeWidth="8"
                      strokeLinecap="round"
                      strokeDasharray={`${(mlResult.score / 100) * 264} 264`}
                    />
                  </svg>
                  <div className="absolute inset-0 flex items-center justify-center">
                    <span className="text-2xl font-black" style={{ color: scoreColor(mlResult.score) }}>
                      {mlResult.score}
                    </span>
                  </div>
                </div>
                <div className="mt-2 text-xs" style={{ color: 'var(--text-sub)' }}>{mlResult.companyName}</div>
              </div>

              {/* Sub-scores */}
              <div className="rounded-xl p-5 sm:col-span-1" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
                <div className="text-xs font-bold mb-4" style={{ color: 'var(--text-sub)' }}>امتیازات جزئی</div>
                <div className="space-y-3">
                  {[
                    { key: 'completeness', label: 'تکمیلی', icon: Target },
                    { key: 'currency', label: 'به‌روزی', icon: TrendingUp },
                    { key: 'diversity', label: 'تنوع', icon: BarChart3 },
                    { key: 'reliability', label: 'قابلیت اعتماد', icon: Shield },
                  ].map(({ key, label, icon: Icon }) => {
                    const val = mlResult.scoreBreakdown[key as keyof typeof mlResult.scoreBreakdown] as number;
                    return (
                      <div key={key} className="flex items-center gap-2">
                        <Icon className="w-3.5 h-3.5 flex-shrink-0" style={{ color: scoreColor(val) }} />
                        <span className="text-xs flex-1" style={{ color: 'var(--text-sub)' }}>{label}</span>
                        <div className="w-16 h-1.5 rounded-full overflow-hidden" style={{ background: 'var(--border-fin)' }}>
                          <div className="h-full rounded-full transition-all" style={{ width: `${val}%`, background: scoreColor(val) }} />
                        </div>
                        <span className="text-xs font-mono w-8 text-left" style={{ color: scoreColor(val) }}>{val}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Risk + Meta */}
              <div className="rounded-xl p-5 sm:col-span-1" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
                <div className="text-xs font-bold mb-4" style={{ color: 'var(--text-sub)' }}>سطح ریسک</div>
                <div className="flex flex-col items-center justify-center mb-4">
                  <span
                    className="px-4 py-2 rounded-lg text-sm font-black"
                    style={{ background: riskColors[mlResult.riskLevel]?.bg, color: riskColors[mlResult.riskLevel]?.color }}
                  >
                    {riskColors[mlResult.riskLevel]?.label}
                  </span>
                </div>
                <div className="space-y-2 text-xs" style={{ color: 'var(--text-sub)' }}>
                  <div className="flex justify-between">
                    <span>تعداد گزارش‌ها</span>
                    <span className="font-mono" style={{ color: 'var(--text-main)' }}>{mlResult.reportCount.toLocaleString('fa-IR')}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>زمان تحلیل</span>
                    <span className="font-mono" style={{ color: 'var(--text-main)' }}>{formatDate(mlResult.analyzedAt)}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Insights */}
            <div className="rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              <div className="px-5 py-3 flex items-center gap-2" style={{ borderBottom: '1px solid var(--border-fin)' }}>
                <Eye className="w-4 h-4" style={{ color: 'var(--c-blue)' }} />
                <span className="text-sm font-bold" style={{ color: 'var(--text-main)' }}>بینش‌ها</span>
              </div>
              <div className="p-4 space-y-2">
                {mlResult.insights.map((insight, idx) => (
                  <div key={idx} className="flex items-start gap-3 p-3 rounded-lg" style={{ background: 'rgba(255,255,255,0.02)' }}>
                    <Lightbulb className="w-4 h-4 flex-shrink-0 mt-0.5" style={{ color: 'var(--c-yellow)' }} />
                    <div>
                      <div className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>{insight.metric}</div>
                      <div className="text-xs mt-0.5" style={{ color: 'var(--text-sub)' }}>{insight.detail}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Recommendations */}
            <div className="rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              <div className="px-5 py-3 flex items-center gap-2" style={{ borderBottom: '1px solid var(--border-fin)' }}>
                <Lightbulb className="w-4 h-4" style={{ color: 'var(--c-purple)' }} />
                <span className="text-sm font-bold" style={{ color: 'var(--text-main)' }}>توصیه‌ها</span>
              </div>
              <div className="p-4 space-y-2">
                {mlResult.recommendations.map((rec, idx) => (
                  <div key={idx} className="flex items-start gap-3 p-3 rounded-lg" style={{ background: 'rgba(255,255,255,0.02)' }}>
                    <div
                      className="w-2 h-2 rounded-full flex-shrink-0 mt-1.5"
                      style={{ background: priorityColors[rec.priority] || 'var(--text-sub)' }}
                    />
                    <div className="flex-1">
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-xs font-bold" style={{ color: 'var(--text-main)' }}>{rec.action}</span>
                        <span
                          className="text-[10px] px-1.5 py-0.5 rounded font-bold"
                          style={{ background: `${priorityColors[rec.priority]}20`, color: priorityColors[rec.priority] }}
                        >
                          {priorityLabels[rec.priority]}
                        </span>
                      </div>
                      <div className="text-xs" style={{ color: 'var(--text-sub)' }}>{rec.reason}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    );
  };

  // ═══════════════════════════════════════════════════════════════
  // Tab Content Router
  // ═══════════════════════════════════════════════════════════════

  const renderContent = () => {
    switch (tab) {
      case 'dashboard': return renderDashboard();
      case 'etl': return renderEtl();
      case 'warehouse': return renderWarehouse();
      case 'search': return renderSearch();
      case 'ml': return renderMl();
      default: return null;
    }
  };

  // ═══════════════════════════════════════════════════════════════
  // Main Layout
  // ═══════════════════════════════════════════════════════════════

  return (
    <div className="min-h-screen flex" dir="rtl" style={{ background: 'var(--bg-app)', fontFamily: "'Vazirmatn', sans-serif" }}>
      {/* ── Desktop Sidebar ── */}
      <aside
        className="hidden md:flex flex-col w-56 flex-shrink-0 border-l"
        style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-fin)' }}
      >
        {/* Logo */}
        <div className="px-5 py-6" style={{ borderBottom: '1px solid var(--border-fin)' }}>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg flex items-center justify-center" style={{ background: 'rgba(56,189,248,0.15)' }}>
              <Database className="w-4 h-4" style={{ color: 'var(--c-blue)' }} />
            </div>
            <div>
              <div className="text-sm font-black" style={{ color: 'var(--text-main)' }}>ETL Dashboard</div>
              <div className="text-[10px]" style={{ color: 'var(--text-sub)' }}>Data Warehouse</div>
            </div>
          </div>
        </div>

        {/* Nav */}
        <nav className="flex-1 px-3 py-4 space-y-1">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className="w-full px-3 py-2.5 rounded-md text-right text-sm flex items-center gap-2.5 transition-colors"
                style={active
                  ? { background: 'rgba(56,189,248,0.15)', color: 'var(--c-blue)', borderRight: '3px solid var(--c-blue)' }
                  : { color: 'var(--text-sub)', borderRight: '3px solid transparent' }
                }
              >
                <Icon className="w-4 h-4 flex-shrink-0" />
                <span className={active ? 'font-bold' : ''}>{t.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Footer */}
        <div className="px-5 py-4" style={{ borderTop: '1px solid var(--border-fin)' }}>
          <div className="text-[10px]" style={{ color: 'var(--text-sub)' }}>Financial Data Warehouse</div>
          <div className="text-[10px]" style={{ color: 'var(--text-sub)' }}>v1.0 · SSIS-like ETL</div>
        </div>
      </aside>

      {/* ── Main Content ── */}
      <main className="flex-1 min-w-0 pb-20 md:pb-0">
        {/* Page Title */}
        <div className="px-4 md:px-6 pt-6 pb-4">
          <h1 className="text-lg font-black m-0" style={{ color: 'var(--text-main)' }}>
            {TABS.find((t) => t.id === tab)?.label}
          </h1>
          <p className="text-xs m-0 mt-1" style={{ color: 'var(--text-sub)' }}>
            {tab === 'dashboard' && 'نمای کلی از وضعیت انبار داده و اجراهای ETL'}
            {tab === 'etl' && 'مدیریت و مانیتورینگ پایپ‌لاین ETL'}
            {tab === 'warehouse' && 'مرور و فیلتر شرکت‌ها و گزارش‌های مالی'}
            {tab === 'search' && 'جستجوی سریع در شرکت‌ها و گزارش‌ها'}
            {tab === 'ml' && 'تحلیل هوشمند کیفیت داده‌ها با الگوریتم‌های ML'}
          </p>
        </div>

        {/* Tab Content */}
        <div className="px-4 md:px-6">
          {renderContent()}
        </div>
      </main>

      {/* ── Mobile Bottom Tab Bar ── */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-50 border-t"
        style={{ background: 'var(--bg-sidebar)', borderColor: 'var(--border-fin)' }}
      >
        <div className="flex">
          {TABS.map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                onClick={() => setTab(t.id)}
                className="flex-1 py-2.5 flex flex-col items-center gap-1 transition-colors"
                style={{ color: active ? 'var(--c-blue)' : 'var(--text-sub)' }}
              >
                <Icon className="w-5 h-5" />
                <span className="text-[10px] font-bold">{t.label}</span>
                {active && (
                  <div className="w-5 h-0.5 rounded-full -mt-0.5" style={{ background: 'var(--c-blue)' }} />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}