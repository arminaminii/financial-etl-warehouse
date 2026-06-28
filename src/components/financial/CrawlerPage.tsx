'use client';

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText,
  ExternalLink,
  Download,
  Filter,
  ChevronDown,
  ChevronUp,
  XCircle,
  RefreshCw,
  Building2,
  Calendar,
  Shield,
  Layers,
  Search,
  ArrowRight,
  BarChart3,
  Loader2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface CodalReport {
  title: string;
  letterCode: string;
  date: string;
  url: string;
  excelUrl: string;
  tracingNo: string;
  symbol: string;
  companyName: string;
  isAudited: boolean;
  isConsolidated: boolean;
  periodType: string;
  reportType: string;
}

interface TsetmcInfo {
  name: string;
  symbol: string;
  listedCapital: number;
  financialYear: string;
  isic: string;
  auditorName: string;
}

interface CrawlerPageProps {
  initialSymbol?: string;
}

type SortField = 'date' | 'title' | 'reportType';
type SortDir = 'asc' | 'desc';

const REPORT_TYPE_COLORS: Record<string, string> = {
  'صورت\u200cهای مالی': 'rgba(56,189,248,0.15)',
  'سود و زیان': 'rgba(52,211,153,0.15)',
  'ترازنامه': 'rgba(251,191,36,0.15)',
  'جریان وجوه نقد': 'rgba(168,85,247,0.15)',
  'تغییرات حقوق صاحبان': 'rgba(248,113,113,0.15)',
  'سایر': 'rgba(148,163,184,0.1)',
};

const REPORT_TYPE_TEXT_COLORS: Record<string, string> = {
  'صورت\u200cهای مالی': 'var(--c-blue)',
  'سود و زیان': 'var(--c-green)',
  'ترازنامه': 'var(--c-yellow)',
  'جریان وجوه نقد': '#a855f7',
  'تغییرات حقوق صاحبان': 'var(--c-red)',
  'سایر': 'var(--text-sub)',
};

export default function CrawlerPage({ initialSymbol }: CrawlerPageProps) {
  const router = useRouter();
  const hasAutoSearched = useRef(false);

  // --- Search state ---
  const [searchQuery, setSearchQuery] = useState(initialSymbol || '');
  const [searchLoading, setSearchLoading] = useState(false);
  const [activeSymbol, setActiveSymbol] = useState('');
  const [activeCompanyName, setActiveCompanyName] = useState('');

  // --- Data state ---
  const [reports, setReports] = useState<CodalReport[]>([]);
  const [tsetmcInfo, setTsetmcInfo] = useState<TsetmcInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // --- Filter/sort state ---
  const [searchFilter, setSearchFilter] = useState('');
  const [auditedFilter, setAuditedFilter] = useState<'all' | 'audited' | 'not-audited'>('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'سالانه' | 'میانی' | 'سایر'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  // Auto-search when initialSymbol is provided
  useEffect(() => {
    if (initialSymbol && !hasAutoSearched.current) {
      hasAutoSearched.current = true;
      setSearchLoading(true);
      setError(null);
      (async () => {
        try {
          const res = await fetch(`/api/codal/reports?symbol=${encodeURIComponent(initialSymbol)}`);
          if (!res.ok) throw new Error('خطا در دریافت اطلاعات');
          const json = await res.json();
          if (json.error) throw new Error(json.message);
          setReports(json.reports || []);
          setTsetmcInfo(json.tsetmcInfo || null);
          setActiveSymbol(json.symbol || initialSymbol);
          setActiveCompanyName(json.companyName || initialSymbol);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'خطای نامشخص');
          setReports([]);
          setTsetmcInfo(null);
          setActiveSymbol(initialSymbol);
          setActiveCompanyName(initialSymbol);
        } finally {
          setSearchLoading(false);
        }
      })();
    }
  }, [initialSymbol]);

  const doSearch = useCallback(async (query?: string) => {
    const q = (query || searchQuery).trim();
    if (!q) return;

    setSearchLoading(true);
    setError(null);

    try {
      const res = await fetch(`/api/codal/reports?symbol=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('خطا در دریافت اطلاعات');
      const json = await res.json();
      if (json.error) throw new Error(json.message);

      setReports(json.reports || []);
      setTsetmcInfo(json.tsetmcInfo || null);
      setActiveSymbol(json.symbol || q);
      setActiveCompanyName(json.companyName || q);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطای نامشخص');
      setReports([]);
      setTsetmcInfo(null);
      setActiveSymbol(q);
      setActiveCompanyName(q);
    } finally {
      setSearchLoading(false);
    }
  }, [searchQuery]);

  const refreshReports = useCallback(async () => {
    if (!activeSymbol) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/codal/reports?symbol=${encodeURIComponent(activeSymbol)}`);
      if (!res.ok) throw new Error('خطا در دریافت اطلاعات');
      const json = await res.json();
      if (json.error) throw new Error(json.message);
      setReports(json.reports || []);
      setTsetmcInfo(json.tsetmcInfo || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطای نامشخص');
    } finally {
      setLoading(false);
    }
  }, [activeSymbol]);

  const reportTypes = useMemo(() => {
    const types = new Set(reports.map(r => r.reportType));
    return Array.from(types).sort();
  }, [reports]);

  const filtered = useMemo(() => {
    let result = reports;
    if (searchFilter.trim()) {
      const q = searchFilter.trim().toLowerCase();
      result = result.filter(r =>
        r.title.toLowerCase().includes(q) ||
        r.companyName.toLowerCase().includes(q) ||
        r.letterCode.toLowerCase().includes(q)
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

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return <span className="w-3 inline-block" />;
    return sortDir === 'asc'
      ? <ChevronUp className="w-3 h-3 inline-block" />
      : <ChevronDown className="w-3 h-3 inline-block" />;
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '—';
    try {
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return new Intl.DateTimeFormat('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' }).format(d);
    } catch { return dateStr; }
  };

  const hasFilters = auditedFilter !== 'all' || periodFilter !== 'all' || typeFilter !== 'all';

  return (
    <div className="min-h-screen flex flex-col" style={{ background: 'var(--bg-app)' }}>
      {/* ===== PAGE HEADER ===== */}
      <header
        className="sticky top-0 z-30 px-4 md:px-8 py-4 border-b"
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
              <FileText className="w-5 h-5" style={{ color: 'var(--c-blue)' }} />
              <h1 className="text-base font-black text-white m-0">استخراج گزارشات کدال</h1>
            </div>
          </div>

          {activeSymbol && (
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                onClick={() => router.push('/')}
                className="gap-1.5 text-xs"
                style={{ background: 'rgba(56,189,248,0.15)', color: 'var(--c-blue)', border: '1px solid rgba(56,189,248,0.25)' }}
                variant="outline"
              >
                <BarChart3 className="w-3.5 h-3.5" />
                داشبورد تحلیلی
              </Button>
            </div>
          )}
        </div>
      </header>

      {/* ===== SEARCH BAR ===== */}
      <div className="px-4 md:px-8 py-5 border-b" style={{ borderColor: 'var(--border-fin)' }}>
        <div className="max-w-7xl mx-auto">
          <div className="flex gap-3 max-w-xl">
            <div className="relative flex-1">
              <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-sub)]" />
              <Input
                placeholder="نام شرکت یا نماد بورسی..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') doSearch(); }}
                className="h-11 pr-10 text-sm bg-[rgba(0,0,0,0.3)] border-[var(--border-fin)] text-white placeholder:text-[var(--text-sub)] focus:border-[var(--c-blue)]"
                dir="rtl"
                disabled={searchLoading}
                autoComplete="off"
              />
            </div>
            <Button
              onClick={() => doSearch()}
              disabled={searchLoading || !searchQuery.trim()}
              className="h-11 px-6 font-bold gap-2"
              style={{ background: 'var(--c-blue)', color: '#0b1120' }}
            >
              {searchLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              جستجو
            </Button>
          </div>
          {error && !activeSymbol && (
            <div className="mt-3 p-2.5 rounded-lg text-sm flex items-center gap-2" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)' }}>
              <XCircle className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--c-red)' }} />
              <span style={{ color: 'var(--c-red)' }}>{error}</span>
            </div>
          )}
        </div>
      </div>

      {/* ===== RESULTS AREA ===== */}
      <main className="flex-1 px-4 md:px-8 py-5">
        <div className="max-w-7xl mx-auto space-y-4">

          {/* Active symbol header + TSETMC info */}
          {activeSymbol && (
            <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 mb-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg flex items-center justify-center" style={{ background: 'rgba(56,189,248,0.15)' }}>
                    <Building2 className="w-5 h-5" style={{ color: 'var(--c-blue)' }} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-lg font-black text-white">{activeSymbol}</span>
                      {activeCompanyName !== activeSymbol && (
                        <span className="text-sm text-[var(--text-sub)]">— {activeCompanyName}</span>
                      )}
                    </div>
                    <span className="text-xs text-[var(--text-sub)]">
                      {loading ? 'در حال بارگذاری...' : `${filtered.length} گزارش از ${reports.length} مورد`}
                    </span>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={refreshReports}
                  disabled={loading}
                  className="gap-1.5 text-xs border-[var(--border-fin)] text-[var(--text-sub)] hover:text-white"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  بروزرسانی
                </Button>
              </div>

              {/* TSETMC Card */}
              {tsetmcInfo && (
                <div className="p-4 rounded-xl mb-4" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
                    <InfoItem label="نام شرکت" value={tsetmcInfo.name} />
                    <InfoItem label="نماد" value={tsetmcInfo.symbol} />
                    <InfoItem label="سرمایه ثبت‌شده" value={tsetmcInfo.listedCapital ? tsetmcInfo.listedCapital.toLocaleString('fa-IR') : '—'} />
                    <InfoItem label="سال مالی" value={tsetmcInfo.financialYear || '—'} />
                    <InfoItem label="صورت‌های مالی" value={tsetmcInfo.isic || '—'} />
                  </div>
                </div>
              )}
            </motion.div>
          )}

          {/* Error after search */}
          {error && activeSymbol && (
            <div className="p-4 rounded-xl flex items-center gap-3" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)' }}>
              <XCircle className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--c-red)' }} />
              <span className="text-sm" style={{ color: 'var(--c-red)' }}>{error}</span>
              <Button variant="ghost" size="sm" onClick={refreshReports} className="mr-auto text-xs">تلاش مجدد</Button>
            </div>
          )}

          {/* Loading Skeleton */}
          {loading && (
            <div className="space-y-2">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="p-4 rounded-lg" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
                  <div className="flex items-center gap-4">
                    <div className="h-4 w-24 rounded bg-white/5 animate-pulse" />
                    <div className="h-4 w-56 rounded bg-white/5 animate-pulse flex-1" />
                    <div className="h-4 w-20 rounded bg-white/5 animate-pulse" />
                    <div className="h-4 w-16 rounded bg-white/5 animate-pulse" />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Empty state — no search yet */}
          {!activeSymbol && !error && (
            <div className="py-16 text-center">
              <FileText className="w-14 h-14 mx-auto mb-4 text-[var(--text-sub)] opacity-40" />
              <p className="text-sm text-[var(--text-sub)] mb-1">نماد بورسی را جستجو کنید</p>
              <p className="text-xs text-[var(--text-sub)] opacity-60">لیست تمام گزارش‌های کدال با لینک مستقیم نمایش داده می‌شود</p>
            </div>
          )}

          {/* No results */}
          {!loading && activeSymbol && !error && reports.length === 0 && (
            <div className="p-8 text-center rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              <FileText className="w-10 h-10 mx-auto mb-3 text-[var(--text-sub)]" />
              <p className="text-sm text-[var(--text-sub)]">گزارشی یافت نشد</p>
            </div>
          )}

          {/* ===== FILTERS ===== */}
          {!loading && filtered.length > 0 && (
            <div className="p-3 rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              <div className="flex items-center gap-3 flex-wrap">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-sub)]" />
                  <Input
                    placeholder="فیلتر عنوان گزارش..."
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

          {/* ===== REPORTS TABLE ===== */}
          {!loading && !error && filtered.length > 0 && (
            <div className="rounded-xl overflow-hidden" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              {/* Table Header */}
              <div className="hidden sm:grid grid-cols-[1fr_130px_110px_90px_90px] gap-2 px-4 py-2.5 text-[10px] font-bold text-[var(--text-sub)] uppercase tracking-wider border-b" style={{ borderColor: 'var(--border-fin)' }}>
                <button onClick={() => toggleSort('title')} className="flex items-center gap-1 text-right hover:text-white transition-colors">
                  عنوان گزارش <SortIcon field="title" />
                </button>
                <button onClick={() => toggleSort('date')} className="flex items-center gap-1 hover:text-white transition-colors">
                  تاریخ <SortIcon field="date" />
                </button>
                <div>نوع گزارش</div>
                <div>دوره</div>
                <div>وضعیت</div>
              </div>

              {/* Rows */}
              {filtered.map((report, idx) => (
                <motion.div
                  key={`${report.letterCode}-${idx}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: Math.min(idx * 0.02, 0.3) }}
                >
                  <button
                    onClick={() => setExpandedIdx(expandedIdx === idx ? null : idx)}
                    className="w-full px-4 py-3 flex flex-col sm:grid sm:grid-cols-[1fr_130px_110px_90px_90px] gap-2 items-start sm:items-center text-right hover:bg-white/[0.03] transition-colors border-b last:border-b-0"
                    style={{ borderColor: 'var(--border-fin)' }}
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 flex-shrink-0 text-[var(--text-sub)]" />
                        <span className="text-sm text-white font-medium truncate">{report.title}</span>
                      </div>
                      <div className="flex items-center gap-2 mt-1 sm:hidden">
                        <span className="text-[10px] text-[var(--text-sub)]">{formatDate(report.date)}</span>
                        <TypeBadge type={report.reportType} />
                        <PeriodBadge period={report.periodType} />
                      </div>
                    </div>
                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-[var(--text-sub)]">
                      <Calendar className="w-3 h-3" />
                      {formatDate(report.date)}
                    </div>
                    <div className="hidden sm:block"><TypeBadge type={report.reportType} /></div>
                    <div className="hidden sm:block"><PeriodBadge period={report.periodType} /></div>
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
                  </button>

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
                          <div className="flex items-center gap-2">
                            {report.url && (
                              <a href={report.url} target="_blank" rel="noopener noreferrer"
                                onClick={e => e.stopPropagation()}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors hover:scale-[1.02]"
                                style={{ background: 'rgba(56,189,248,0.15)', color: 'var(--c-blue)', border: '1px solid rgba(56,189,248,0.2)' }}>
                                <ExternalLink className="w-3 h-3" />
                                مشاهده در کدال
                              </a>
                            )}
                            {report.excelUrl && (
                              <a href={report.excelUrl.startsWith('http') ? report.excelUrl : `https://excel.codal.ir${report.excelUrl}`}
                                target="_blank" rel="noopener noreferrer"
                                onClick={e => e.stopPropagation()}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors hover:scale-[1.02]"
                                style={{ background: 'rgba(52,211,153,0.15)', color: 'var(--c-green)', border: '1px solid rgba(52,211,153,0.2)' }}>
                                <Download className="w-3 h-3" />
                                دانلود اکسل
                              </a>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.div>
              ))}
            </div>
          )}

          {/* Summary Footer */}
          {!loading && filtered.length > 0 && (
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

      {/* ===== STICKY FOOTER ===== */}
      <footer className="sticky bottom-0 px-4 md:px-8 py-3 border-t text-center" style={{ background: 'var(--bg-app)', borderColor: 'var(--border-fin)' }}>
        <p className="text-[10px] text-[var(--text-sub)] m-0">
          داده‌ها مستقیماً از سامانه کدال (codal.ir) استخراج می‌شوند
        </p>
      </footer>
    </div>
  );
}

// ─── Sub-components ───

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-[10px] text-[var(--text-sub)]">{label}</div>
      <div className="text-xs text-white font-bold mt-0.5">{value}</div>
    </div>
  );
}

function DetailItem({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-[10px] text-[var(--text-sub)]">{label}</div>
      <div className={`text-xs text-white mt-0.5 ${mono ? 'font-mono' : ''}`}>{value || '—'}</div>
    </div>
  );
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