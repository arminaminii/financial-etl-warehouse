'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  FileText,
  ExternalLink,
  Download,
  Filter,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Building2,
  Calendar,
  Shield,
  Layers,
  Search,
  ArrowRightLeft,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Skeleton } from '@/components/ui/skeleton';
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

interface CrawlerViewProps {
  symbol: string;
  companyName: string;
  onSwitchToDashboard: () => void;
}

type SortField = 'date' | 'title' | 'reportType';
type SortDir = 'asc' | 'desc';

const REPORT_TYPE_COLORS: Record<string, string> = {
  'صورت‌های مالی': 'rgba(56,189,248,0.15)',
  'سود و زیان': 'rgba(52,211,153,0.15)',
  'ترازنامه': 'rgba(251,191,36,0.15)',
  'جریان وجوه نقد': 'rgba(168,85,247,0.15)',
  'تغییرات حقوق صاحبان': 'rgba(248,113,113,0.15)',
  'سایر': 'rgba(148,163,184,0.1)',
};

const REPORT_TYPE_TEXT_COLORS: Record<string, string> = {
  'صورت‌های مالی': 'var(--c-blue)',
  'سود و زیان': 'var(--c-green)',
  'ترازنامه': 'var(--c-yellow)',
  'جریان وجوه نقد': '#a855f7',
  'تغییرات حقوق صاحبان': 'var(--c-red)',
  'سایر': 'var(--text-sub)',
};

export default function CrawlerView({ symbol, companyName, onSwitchToDashboard }: CrawlerViewProps) {
  const [reports, setReports] = useState<CodalReport[]>([]);
  const [tsetmcInfo, setTsetmcInfo] = useState<TsetmcInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [auditedFilter, setAuditedFilter] = useState<'all' | 'audited' | 'not-audited'>('all');
  const [periodFilter, setPeriodFilter] = useState<'all' | 'سالانه' | 'میانی' | 'سایر'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');
  const [expandedIdx, setExpandedIdx] = useState<number | null>(null);
  const [showFilters, setShowFilters] = useState(false);

  const fetchReports = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/codal/reports?symbol=${encodeURIComponent(symbol)}`);
      if (!res.ok) throw new Error('خطا در دریافت گزارش‌ها');
      const json = await res.json();
      if (json.error) throw new Error(json.message);
      setReports(json.reports || []);
      setTsetmcInfo(json.tsetmcInfo || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطای نامشخص');
    } finally {
      setLoading(false);
    }
  }, [symbol]);

  useEffect(() => {
    fetchReports();
  }, [fetchReports]);

  const reportTypes = useMemo(() => {
    const types = new Set(reports.map(r => r.reportType));
    return Array.from(types).sort();
  }, [reports]);

  const filtered = useMemo(() => {
    let result = reports;

    // Text search
    if (searchFilter.trim()) {
      const q = searchFilter.trim().toLowerCase();
      result = result.filter(r =>
        r.title.toLowerCase().includes(q) ||
        r.companyName.toLowerCase().includes(q) ||
        r.letterCode.toLowerCase().includes(q)
      );
    }

    // Audited filter
    if (auditedFilter === 'audited') result = result.filter(r => r.isAudited);
    else if (auditedFilter === 'not-audited') result = result.filter(r => !r.isAudited);

    // Period filter
    if (periodFilter !== 'all') result = result.filter(r => r.periodType === periodFilter);

    // Type filter
    if (typeFilter !== 'all') result = result.filter(r => r.reportType === typeFilter);

    // Sort
    result.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'date') {
        cmp = (a.date || '').localeCompare(b.date || '');
      } else if (sortField === 'title') {
        cmp = a.title.localeCompare(b.title, 'fa');
      } else {
        cmp = a.reportType.localeCompare(b.reportType, 'fa');
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });

    return result;
  }, [reports, searchFilter, auditedFilter, periodFilter, typeFilter, sortField, sortDir]);

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir(d => d === 'asc' ? 'desc' : 'asc');
    } else {
      setSortField(field);
      setSortDir('desc');
    }
  };

  const SortIcon = ({ field }: { field: SortField }) => {
    if (sortField !== field) return null;
    return sortDir === 'asc' ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />;
  };

  const formatDate = (dateStr: string) => {
    if (!dateStr) return '—';
    try {
      // Codal returns ISO dates like 2025-01-15T10:30:00
      const d = new Date(dateStr);
      if (isNaN(d.getTime())) return dateStr;
      return new Intl.DateTimeFormat('fa-IR', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      }).format(d);
    } catch {
      return dateStr;
    }
  };

  const formatNumber = (n: number) => {
    if (!n) return '—';
    return n.toLocaleString('fa-IR');
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg flex items-center justify-center" style={{ background: 'rgba(56,189,248,0.15)' }}>
            <FileText className="w-4.5 h-4.5" style={{ color: 'var(--c-blue)' }} />
          </div>
          <div>
            <h2 className="text-base font-bold text-white m-0">گزارش‌های کدال</h2>
            <span className="text-xs text-[var(--text-sub)]">
              {loading ? 'در حال بارگذاری...' : `${filtered.length} گزارش از ${reports.length} مورد`}
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={fetchReports}
            disabled={loading}
            className="gap-1.5 text-xs border-[var(--border-fin)] text-[var(--text-sub)] hover:text-white"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            بروزرسانی
          </Button>
          <Button
            size="sm"
            onClick={onSwitchToDashboard}
            className="gap-1.5 text-xs"
            style={{ background: 'var(--c-blue)', color: '#0b1120' }}
          >
            <ArrowRightLeft className="w-3.5 h-3.5" />
            داشبورد
          </Button>
        </div>
      </div>

      {/* TSETMC Info Card */}
      {tsetmcInfo && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          className="p-4 rounded-xl"
          style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}
        >
          <div className="flex items-center gap-2 mb-3">
            <Building2 className="w-4 h-4" style={{ color: 'var(--c-blue)' }} />
            <span className="text-sm font-bold text-white">اطلاعات شرکت (TSETMC)</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
            <InfoItem label="نام شرکت" value={tsetmcInfo.name} />
            <InfoItem label="نماد" value={tsetmcInfo.symbol} />
            <InfoItem label="سرمایه ثبت‌شده" value={formatNumber(tsetmcInfo.listedCapital)} />
            <InfoItem label="سال مالی" value={tsetmcInfo.financialYear || '—'} />
            <InfoItem label="صورت‌های مالی" value={tsetmcInfo.isic || '—'} />
          </div>
        </motion.div>
      )}

      {/* Filters Bar */}
      <div className="p-3 rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-[var(--text-sub)]" />
            <Input
              placeholder="جستجو در گزارش‌ها..."
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              className="h-9 pr-9 text-xs bg-[rgba(0,0,0,0.3)] border-[var(--border-fin)] text-white placeholder:text-[var(--text-sub)]"
              dir="rtl"
            />
          </div>

          <button
            onClick={() => setShowFilters(!showFilters)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-md text-xs border border-[var(--border-fin)] text-[var(--text-sub)] hover:text-white hover:bg-white/5 transition-colors"
          >
            <Filter className="w-3.5 h-3.5" />
            فیلترها
            {(auditedFilter !== 'all' || periodFilter !== 'all' || typeFilter !== 'all') && (
              <span className="w-2 h-2 rounded-full" style={{ background: 'var(--c-blue)' }} />
            )}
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
                {/* Audited filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[var(--text-sub)]">حسابرسی:</span>
                  {(['all', 'audited', 'not-audited'] as const).map(v => (
                    <button
                      key={v}
                      onClick={() => setAuditedFilter(v)}
                      className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                        auditedFilter === v
                          ? 'text-white'
                          : 'text-[var(--text-sub)] hover:text-white hover:bg-white/5'
                      }`}
                      style={auditedFilter === v ? { background: 'rgba(56,189,248,0.2)', color: 'var(--c-blue)' } : {}}
                    >
                      {v === 'all' ? 'همه' : v === 'audited' ? 'حسابرسی‌شده' : 'غیرحسابرسی'}
                    </button>
                  ))}
                </div>

                {/* Period filter */}
                <div className="flex items-center gap-1.5">
                  <span className="text-[10px] text-[var(--text-sub)]">دوره:</span>
                  {(['all', 'سالانه', 'میانی', 'سایر'] as const).map(v => (
                    <button
                      key={v}
                      onClick={() => setPeriodFilter(v)}
                      className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                        periodFilter === v ? 'text-white' : 'text-[var(--text-sub)] hover:text-white hover:bg-white/5'
                      }`}
                      style={periodFilter === v ? { background: 'rgba(56,189,248,0.2)', color: 'var(--c-blue)' } : {}}
                    >
                      {v === 'all' ? 'همه' : v}
                    </button>
                  ))}
                </div>

                {/* Report type filter */}
                {reportTypes.length > 1 && (
                  <div className="flex items-center gap-1.5">
                    <span className="text-[10px] text-[var(--text-sub)]">نوع:</span>
                    <button
                      onClick={() => setTypeFilter('all')}
                      className={`px-2 py-1 rounded text-[10px] font-bold transition-colors ${
                        typeFilter === 'all' ? 'text-white' : 'text-[var(--text-sub)] hover:text-white hover:bg-white/5'
                      }`}
                      style={typeFilter === 'all' ? { background: 'rgba(56,189,248,0.2)', color: 'var(--c-blue)' } : {}}
                    >
                      همه
                    </button>
                    {reportTypes.filter(t => t !== 'سایر').map(t => (
                      <button
                        key={t}
                        onClick={() => setTypeFilter(t)}
                        className="px-2 py-1 rounded text-[10px] font-bold transition-colors text-[var(--text-sub)] hover:text-white hover:bg-white/5"
                        style={typeFilter === t ? { background: REPORT_TYPE_COLORS[t] || 'rgba(56,189,248,0.2)', color: REPORT_TYPE_TEXT_COLORS[t] || 'var(--c-blue)' } : {}}
                      >
                        {t}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Error State */}
      {error && (
        <div className="p-4 rounded-xl flex items-center gap-3" style={{ background: 'rgba(248,113,113,0.08)', border: '1px solid rgba(248,113,113,0.2)' }}>
          <XCircle className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--c-red)' }} />
          <span className="text-sm" style={{ color: 'var(--c-red)' }}>{error}</span>
          <Button variant="ghost" size="sm" onClick={fetchReports} className="mr-auto text-xs">تلاش مجدد</Button>
        </div>
      )}

      {/* Loading Skeleton */}
      {loading && (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="p-4 rounded-lg" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              <div className="flex items-center gap-4">
                <Skeleton className="h-4 w-24 rounded" style={{ background: 'rgba(255,255,255,0.05)' }} />
                <Skeleton className="h-4 w-48 rounded flex-1" style={{ background: 'rgba(255,255,255,0.05)' }} />
                <Skeleton className="h-4 w-20 rounded" style={{ background: 'rgba(255,255,255,0.05)' }} />
                <Skeleton className="h-4 w-16 rounded" style={{ background: 'rgba(255,255,255,0.05)' }} />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Reports Table */}
      {!loading && !error && (
        <>
          {filtered.length === 0 ? (
            <div className="p-8 text-center rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              <FileText className="w-10 h-10 mx-auto mb-3 text-[var(--text-sub)]" />
              <p className="text-sm text-[var(--text-sub)]">
                {reports.length === 0 ? 'گزارشی یافت نشد' : 'گزارشی با فیلترهای انتخابی یافت نشد'}
              </p>
            </div>
          ) : (
            <div className="rounded-xl overflow-hidden" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
              {/* Table Header */}
              <div className="hidden sm:grid grid-cols-[1fr_120px_100px_100px_80px] gap-2 px-4 py-2.5 text-[10px] font-bold text-[var(--text-sub)] uppercase tracking-wider border-b border-[var(--border-fin)]">
                <button onClick={() => toggleSort('title')} className="flex items-center gap-1 text-right hover:text-white transition-colors">
                  عنوان گزارش <SortIcon field="title" />
                </button>
                <button onClick={() => toggleSort('date')} className="flex items-center gap-1 hover:text-white transition-colors">
                  تاریخ <SortIcon field="date" />
                </button>
                <div>نوع</div>
                <div>دوره</div>
                <div>وضعیت</div>
              </div>

              {/* Table Rows */}
              {filtered.map((report, idx) => (
                <motion.div
                  key={`${report.letterCode}-${idx}`}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ delay: Math.min(idx * 0.03, 0.3) }}
                >
                  {/* Main Row */}
                  <button
                    onClick={() => setExpandedIdx(expandedIdx === idx ? null : idx)}
                    className="w-full px-4 py-3 flex flex-col sm:grid sm:grid-cols-[1fr_120px_100px_100px_80px] gap-2 items-start sm:items-center text-right hover:bg-white/[0.03] transition-colors border-b border-[var(--border-fin)] last:border-b-0"
                  >
                    {/* Title */}
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <FileText className="w-3.5 h-3.5 flex-shrink-0 text-[var(--text-sub)]" />
                        <span className="text-sm text-white font-medium truncate">
                          {report.title}
                        </span>
                      </div>
                      {/* Mobile-only metadata */}
                      <div className="flex items-center gap-2 mt-1 sm:hidden">
                        <span className="text-[10px] text-[var(--text-sub)]">{formatDate(report.date)}</span>
                        <ReportTypeBadge type={report.reportType} />
                        <PeriodBadge period={report.periodType} />
                      </div>
                    </div>

                    {/* Date (desktop) */}
                    <div className="hidden sm:flex items-center gap-1.5 text-xs text-[var(--text-sub)]">
                      <Calendar className="w-3 h-3" />
                      {formatDate(report.date)}
                    </div>

                    {/* Report Type (desktop) */}
                    <div className="hidden sm:block">
                      <ReportTypeBadge type={report.reportType} />
                    </div>

                    {/* Period (desktop) */}
                    <div className="hidden sm:block">
                      <PeriodBadge period={report.periodType} />
                    </div>

                    {/* Status (desktop) */}
                    <div className="hidden sm:flex justify-end">
                      {report.isAudited ? (
                        <div className="flex items-center gap-1 text-[10px]" style={{ color: 'var(--c-green)' }}>
                          <Shield className="w-3 h-3" />
                          حسابرسی
                        </div>
                      ) : (
                        <div className="flex items-center gap-1 text-[10px] text-[var(--text-sub)]">
                          <Layers className="w-3 h-3" />
                          پیش‌نویس
                        </div>
                      )}
                    </div>
                  </button>

                  {/* Expanded Details */}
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
                            <div>
                              <div className="text-[10px] text-[var(--text-sub)] mb-0.5">کد نامه</div>
                              <div className="text-xs text-white font-mono">{report.letterCode || '—'}</div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[var(--text-sub)] mb-0.5">شماره پیگیری</div>
                              <div className="text-xs text-white font-mono">{report.tracingNo || '—'}</div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[var(--text-sub)] mb-0.5">نوع صورت‌ها</div>
                              <div className="text-xs text-white">
                                {report.isConsolidated ? 'تلفیقی' : 'غیرتلفیقی'}
                              </div>
                            </div>
                            <div>
                              <div className="text-[10px] text-[var(--text-sub)] mb-0.5">شرکت</div>
                              <div className="text-xs text-white">{report.companyName}</div>
                            </div>
                          </div>

                          {/* Action buttons */}
                          <div className="flex items-center gap-2">
                            {report.url && (
                              <a
                                href={report.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors hover:scale-[1.02]"
                                style={{ background: 'rgba(56,189,248,0.15)', color: 'var(--c-blue)', border: '1px solid rgba(56,189,248,0.2)' }}
                              >
                                <ExternalLink className="w-3 h-3" />
                                مشاهده در کدال
                              </a>
                            )}
                            {report.excelUrl && (
                              <a
                                href={report.excelUrl.startsWith('http') ? report.excelUrl : `https://excel.codal.ir${report.excelUrl}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) => e.stopPropagation()}
                                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors hover:scale-[1.02]"
                                style={{ background: 'rgba(52,211,153,0.15)', color: 'var(--c-green)', border: '1px solid rgba(52,211,153,0.2)' }}
                              >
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
          {filtered.length > 0 && (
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
        </>
      )}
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

function ReportTypeBadge({ type }: { type: string }) {
  return (
    <span
      className="inline-block px-2 py-0.5 rounded text-[10px] font-bold"
      style={{
        background: REPORT_TYPE_COLORS[type] || 'rgba(148,163,184,0.1)',
        color: REPORT_TYPE_TEXT_COLORS[type] || 'var(--text-sub)',
      }}
    >
      {type}
    </span>
  );
}

function PeriodBadge({ period }: { period: string }) {
  const isAnnual = period === 'سالانه';
  return (
    <span
      className="inline-block px-2 py-0.5 rounded text-[10px] font-bold"
      style={{
        background: isAnnual ? 'rgba(251,191,36,0.12)' : 'rgba(148,163,184,0.08)',
        color: isAnnual ? 'var(--c-yellow)' : 'var(--text-sub)',
      }}
    >
      {period}
    </span>
  );
}