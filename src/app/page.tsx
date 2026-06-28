'use client';

import { useState, useCallback, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { StockSymbol } from '@/lib/popular-symbols';
import {
  Search,
  LayoutGrid,
  TrendingUp,
  Coins,
  Package,
  Landmark,
  GitBranch,
  HeartPulse,
  Wallet,
  Workflow,
  Menu,
  X,
  ArrowRightLeft,
  Database,
  BrainCircuit,
  CheckCircle2,
  AlertCircle,
  FileText,
} from 'lucide-react';
import { FinancialData, DashboardTab, DASHBOARD_TABS, AnnualData, YearlyData, ProductSegment } from '@/lib/financial-types';
import CommandCenter from '@/components/financial/dashboards/CommandCenter';
import PnLWaterfall from '@/components/financial/dashboards/PnLWaterfall';
import WorkingCapital from '@/components/financial/dashboards/WorkingCapital';
import CostStructure from '@/components/financial/dashboards/CostStructure';
import FinancialEngineering from '@/components/financial/dashboards/FinancialEngineering';
import DupontModel from '@/components/financial/dashboards/DupontModel';
import RiskHealth from '@/components/financial/dashboards/RiskHealth';
import ValuationBridge from '@/components/financial/dashboards/ValuationBridge';
import RevenueSankey from '@/components/financial/dashboards/RevenueSankey';
import CodalInfoBar from '@/components/financial/CodalInfoBar';
import CrawlerView from '@/components/financial/CrawlerView';

const ICON_MAP: Record<string, React.ElementType> = {
  LayoutGrid,
  TrendingUp,
  Coins,
  Package,
  Landmark,
  GitBranch,
  HeartPulse,
  Wallet,
  Workflow,
};

type PipelineStep = 'idle' | 'searching' | 'extracting' | 'calculating' | 'done' | 'error';

const PIPELINE_LABELS: Record<PipelineStep, string> = {
  idle: '',
  searching: 'جستجو در کدال و منابع مالی...',
  extracting: 'خواندن مقالات و استخراج داده‌ها...',
  calculating: 'محاسبه شاخص‌ها و نسبت‌ها...',
  done: 'آماده',
  error: 'خطا',
};

type ViewMode = 'dashboard' | 'crawler';

export default function Home() {
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(false);
  const [pipelineStep, setPipelineStep] = useState<PipelineStep>('idle');
  const [activeTab, setActiveTab] = useState<DashboardTab>('command-center');
  const [viewMode, setViewMode] = useState<ViewMode>('dashboard');
  const [financialData, setFinancialData] = useState<FinancialData | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<StockSymbol[]>([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedIdx, setSelectedIdx] = useState(-1);
  const searchRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<NodeJS.Timeout | null>(null);

  const handleSearch = useCallback(async (query?: string) => {
    const q = (query || searchQuery).trim();
    if (!q) return;
    setLoading(true);
    setError(null);
    setPipelineStep('searching');

    try {
      const response = await fetch(`/api/codal?symbol=${encodeURIComponent(q)}`);

      if (!response.ok) {
        throw new Error('خطا در دریافت اطلاعات از سرور');
      }

      setPipelineStep('extracting');
      const json = await response.json();

      // Handle API-level errors
      if (json.error) {
        throw new Error(json.message || 'خطا در دریافت داده');
      }

      const data: FinancialData = json;

      setPipelineStep('calculating');
      // Brief delay for UI feedback
      await new Promise(r => setTimeout(r, 300));

      setPipelineStep('done');
      setFinancialData(data);
      setActiveTab('command-center');
      setSidebarOpen(false);
    } catch {
      setError('خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.');
      setPipelineStep('error');
    } finally {
      setLoading(false);
      // Reset pipeline step after a delay
      setTimeout(() => setPipelineStep('idle'), 2000);
    }
  }, [searchQuery]);

  const handleChangeSymbol = () => {
    setFinancialData(null);
    setSearchQuery('');
    setError(null);
    setPipelineStep('idle');
    setShowSuggestions(false);
  };

  // Autocomplete
  const fetchSuggestions = useCallback(async (q: string) => {
    if (q.length < 1) { setSuggestions([]); setShowSuggestions(false); return; }
    try {
      const res = await fetch(`/api/symbols?q=${encodeURIComponent(q)}`);
      const data: StockSymbol[] = await res.json();
      setSuggestions(data);
      setShowSuggestions(data.length > 0);
      setSelectedIdx(-1);
    } catch { setSuggestions([]); }
  }, []);

  const handleInputChange = (value: string) => {
    setSearchQuery(value);
    setSelectedIdx(-1);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => fetchSuggestions(value), 200);
  };

  const handleSelectSuggestion = (s: StockSymbol) => {
    setSearchQuery(s.symbol);
    setShowSuggestions(false);
    setSuggestions([]);
    handleSearch(s.symbol);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (showSuggestions && suggestions.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setSelectedIdx(p => Math.min(p + 1, suggestions.length - 1)); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSelectedIdx(p => Math.max(p - 1, -1)); return; }
      if (e.key === 'Enter' && selectedIdx >= 0) { e.preventDefault(); handleSelectSuggestion(suggestions[selectedIdx]); return; }
    }
    if (e.key === 'Enter') handleSearch();
  };

  useEffect(() => {
    const handler = () => { setShowSuggestions(false); setSelectedIdx(-1); };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, []);

  // Search Screen
  if (!financialData) {
    return (
      <div className="min-h-screen flex items-center justify-center p-4">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
          className="w-full max-w-md"
        >
          {/* Logo / Title */}
          <div className="text-center mb-8">
            <div className="inline-flex items-center justify-center w-20 h-20 rounded-2xl mb-4" style={{ background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.2)' }}>
              <svg className="w-10 h-10" style={{ color: 'var(--c-blue)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M3 13.125C3 12.504 3.504 12 4.125 12h2.25c.621 0 1.125.504 1.125 1.125v6.75C7.5 20.496 6.996 21 6.375 21h-2.25A1.125 1.125 0 013 19.875v-6.75zM9.75 8.625c0-.621.504-1.125 1.125-1.125h2.25c.621 0 1.125.504 1.125 1.125v11.25c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V8.625zM16.5 4.125c0-.621.504-1.125 1.125-1.125h2.25C20.496 3 21 3.504 21 4.125v15.75c0 .621-.504 1.125-1.125 1.125h-2.25a1.125 1.125 0 01-1.125-1.125V4.125z" />
              </svg>
            </div>
            <h1 className="text-2xl font-black text-white mb-2">ترمینال تحلیل مالی</h1>
            <p className="text-sm text-[var(--text-sub)]">تحلیل داده‌های حسابرسی شده از سامانه کدال</p>
          </div>

          {/* Search Card */}
          <div className="p-6 rounded-xl" style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}>
            <div className="flex items-center gap-2 mb-4">
              <svg className="w-5 h-5" style={{ color: 'var(--c-blue)' }} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z" />
              </svg>
              <span className="text-sm font-bold text-white">جستجوی نماد بورسی</span>
            </div>

            <div className="relative">
              <div className="flex gap-2">
                <Input
                  ref={searchRef}
                  placeholder="نام شرکت یا نماد بورسی..."
                  value={searchQuery}
                  onChange={(e) => handleInputChange(e.target.value)}
                  onKeyDown={handleKeyDown}
                  onFocus={() => { if (suggestions.length > 0) setShowSuggestions(true); }}
                  className="bg-[rgba(0,0,0,0.3)] border-[var(--border-fin)] text-white placeholder:text-[var(--text-sub)] focus:border-[var(--c-blue)] h-11 text-right"
                  dir="rtl"
                  disabled={loading}
                  autoComplete="off"
                />
                <Button
                  onClick={() => handleSearch()}
                  disabled={loading || !searchQuery.trim()}
                  className="h-11 px-6 font-bold gap-2"
                  style={{ background: 'var(--c-blue)', color: '#0b1120' }}
                >
                  {loading ? (
                    <svg className="w-4 h-4 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                    </svg>
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span className="hidden sm:inline">تحلیل</span>
                </Button>
              </div>

              {/* Autocomplete Dropdown */}
              <AnimatePresence>
                {showSuggestions && suggestions.length > 0 && !loading && (
                  <motion.div
                    initial={{ opacity: 0, y: -4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    transition={{ duration: 0.15 }}
                    className="absolute top-full left-0 right-0 mt-1 rounded-lg overflow-hidden z-50"
                    style={{ background: 'var(--bg-card)', border: '1px solid var(--border-fin)' }}
                  >
                    {suggestions.map((s, i) => (
                      <button
                        key={s.symbol}
                        onClick={(e) => { e.stopPropagation(); handleSelectSuggestion(s); }}
                        onMouseEnter={() => setSelectedIdx(i)}
                        className={`w-full px-4 py-2.5 text-right flex items-center justify-between gap-3 transition-colors ${
                          i === selectedIdx ? 'bg-[rgba(56,189,248,0.15)]' : 'hover:bg-white/5'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-bold text-white">{s.symbol}</div>
                          <div className="text-xs text-[var(--text-sub)] truncate">{s.name}</div>
                        </div>
                        <span className="text-[10px] px-2 py-0.5 rounded flex-shrink-0" style={{ background: 'rgba(56,189,248,0.1)', color: 'var(--c-blue)' }}>
                          {s.category}
                        </span>
                      </button>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {error && (
              <div className="mt-3 p-2.5 rounded-lg text-sm flex items-center gap-2" style={{ background: 'rgba(248,113,113,0.1)', border: '1px solid rgba(248,113,113,0.2)' }}>
                <AlertCircle className="w-4 h-4 flex-shrink-0" style={{ color: 'var(--c-red)' }} />
                <span style={{ color: 'var(--c-red)' }}>{error}</span>
              </div>
            )}

            {/* Pipeline Progress */}
            {loading && (
              <div className="mt-4 space-y-3">
                <div className="flex items-center gap-2 text-xs">
                  <svg className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--c-blue)' }} fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  <span style={{ color: 'var(--c-blue)' }}>{PIPELINE_LABELS[pipelineStep]}</span>
                </div>

                {/* Step indicators */}
                <div className="flex flex-col gap-2">
                  {[
                    { step: 'searching' as PipelineStep, label: 'جستجو در کدال', icon: Database },
                    { step: 'extracting' as PipelineStep, label: 'استخراج صورت‌های مالی', icon: BrainCircuit },
                    { step: 'calculating' as PipelineStep, label: 'محاسبه نسبت‌ها', icon: CheckCircle2 },
                  ].map((item, i) => {
                    const stepOrder = ['searching', 'extracting', 'calculating', 'done'];
                    const currentIdx = stepOrder.indexOf(pipelineStep);
                    const itemIdx = stepOrder.indexOf(item.step);
                    const isActive = itemIdx === currentIdx;
                    const isDone = itemIdx < currentIdx;
                    const ItemIcon = item.icon;
                    return (
                      <div key={i} className="flex items-center gap-2 text-xs">
                        <div className={`w-5 h-5 rounded-full flex items-center justify-center flex-shrink-0 transition-all ${
                          isDone ? 'bg-[rgba(52,211,153,0.2)]' : isActive ? 'bg-[rgba(56,189,248,0.2)]' : 'bg-white/5'
                        }`}>
                          {isDone ? (
                            <CheckCircle2 className="w-3 h-3" style={{ color: 'var(--c-green)' }} />
                          ) : (
                            <ItemIcon className={`w-3 h-3 ${isActive ? 'animate-pulse' : ''}`} style={{ color: isActive ? 'var(--c-blue)' : 'var(--text-sub)' }} />
                          )}
                        </div>
                        <span className={isDone ? 'text-[var(--c-green)]' : isActive ? 'text-white font-bold' : 'text-[var(--text-sub)]'}>
                          {item.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Quick Examples */}
            <div className="mt-4 pt-4 border-t border-[var(--border-fin)]">
              <div className="text-xs text-[var(--text-sub)] mb-2">نمادهای پرکاربرد:</div>
              <div className="flex flex-wrap gap-2">
                {['فولاد', 'خودرو', 'فخوز', 'خگستر', 'شبندر', 'وترام'].map((sym) => (
                  <button
                    key={sym}
                    onClick={() => {
                      setSearchQuery(sym);
                      handleSearch(sym);
                    }}
                    disabled={loading}
                    className="px-3 py-1.5 rounded-md text-xs font-bold transition-all hover:scale-105 disabled:opacity-50 disabled:hover:scale-100"
                    style={{
                      background: 'rgba(56,189,248,0.1)',
                      color: 'var(--c-blue)',
                      border: '1px solid rgba(56,189,248,0.2)',
                    }}
                  >
                    {sym}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Footer Note */}
          <p className="text-center text-xs text-[var(--text-sub)] mt-6">
            داده‌ها از سامانه کدال و منابع مالی معتبر استخراج می‌شوند
          </p>
        </motion.div>
      </div>
    );
  }

  // Dashboard Layout
  const renderDashboard = () => {
    const { current, periods, products, codalMeta } = financialData;
    const commonProps = { data: current, periods };

    switch (activeTab) {
      case 'command-center':
        return <CommandCenter {...commonProps} products={products} />;
      case 'pnl':
        return <PnLWaterfall {...commonProps} />;
      case 'working-capital':
        return <WorkingCapital {...commonProps} />;
      case 'cost-structure':
        return <CostStructure {...commonProps} />;
      case 'financial-engineering':
        return <FinancialEngineering {...commonProps} />;
      case 'dupont':
        return <DupontModel {...commonProps} />;
      case 'risk-health':
        return <RiskHealth {...commonProps} />;
      case 'valuation':
        return <ValuationBridge {...commonProps} />;
      case 'sankey':
        return <RevenueSankey {...commonProps} products={products} />;
      default:
        return null;
    }
  };

  const operationalTabs = DASHBOARD_TABS.filter((_, i) => i < 4);
  const strategyTabs = DASHBOARD_TABS.filter((_, i) => i >= 4);

  return (
    <div className="min-h-screen flex">
      {/* Mobile Overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar — hidden in crawler mode on mobile, always visible on desktop */}
      <aside
        className={`fixed right-0 top-0 h-full z-50 w-[240px] overflow-y-auto transition-transform duration-300 ${
          viewMode === 'crawler' ? 'md:translate-x-0 translate-x-full' : 'md:translate-x-0'
        } ${sidebarOpen ? 'translate-x-0' : 'translate-x-full'}`}
        style={{ background: 'var(--bg-sidebar)', borderLeft: '1px solid var(--border-fin)' }}
      >
        <div className="p-4">
          {/* Company Header */}
          <div className="text-center mb-4 pb-3 border-b border-[var(--border-fin)]">
            <div className="text-lg font-black text-white tracking-wide">
              {financialData.symbol}
            </div>
            {financialData.companyName && financialData.companyName !== financialData.symbol && (
              <div className="text-xs text-[var(--text-sub)] mt-1">{financialData.companyName}</div>
            )}
            <div className="text-xs mt-1" style={{ color: 'var(--c-blue)' }}>
              Financial Terminal
            </div>
          </div>

          {/* Operational Dashboards */}
          <div className="mb-4">
            <div className="text-xs text-[var(--text-sub)] font-bold mb-2 px-2">
              داشبوردهای عملیاتی
            </div>
            {operationalTabs.map((tab) => {
              const Icon = ICON_MAP[tab.icon];
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 mb-1 rounded-md text-right text-sm flex items-center gap-2 transition-colors ${
                    activeTab === tab.id
                      ? 'font-bold'
                      : 'text-[var(--text-sub)] hover:bg-white/5 hover:text-white'
                  }`}
                  style={
                    activeTab === tab.id
                      ? {
                          background: 'rgba(56,189,248,0.15)',
                          color: 'var(--c-blue)',
                          borderRight: '3px solid var(--c-blue)',
                        }
                      : { borderRight: '3px solid transparent' }
                  }
                >
                  {Icon && <Icon className="w-4 h-4 flex-shrink-0" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Strategy Dashboards */}
          <div className="mb-4">
            <div className="text-xs text-[var(--text-sub)] font-bold mb-2 px-2">
              مهندسی و استراتژی
            </div>
            {strategyTabs.map((tab) => {
              const Icon = ICON_MAP[tab.icon];
              return (
                <button
                  key={tab.id}
                  onClick={() => {
                    setActiveTab(tab.id);
                    setSidebarOpen(false);
                  }}
                  className={`w-full px-3 py-2.5 mb-1 rounded-md text-right text-sm flex items-center gap-2 transition-colors ${
                    activeTab === tab.id
                      ? 'font-bold'
                      : 'text-[var(--text-sub)] hover:bg-white/5 hover:text-white'
                  }`}
                  style={
                    activeTab === tab.id
                      ? {
                          background: 'rgba(56,189,248,0.15)',
                          color: 'var(--c-blue)',
                          borderRight: '3px solid var(--c-blue)',
                        }
                      : { borderRight: '3px solid transparent' }
                  }
                >
                  {Icon && <Icon className="w-4 h-4 flex-shrink-0" />}
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 md:mr-[240px] min-h-screen">
        {/* Top Header */}
        <div className="sticky top-0 z-30 px-4 md:px-6 py-3 flex items-center justify-between border-b border-[var(--border-fin)]" style={{ background: 'var(--bg-app)' }}>
          <div className="flex items-center gap-3">
            {/* Mobile menu toggle */}
            <button
              onClick={() => setSidebarOpen(true)}
              className="md:hidden p-2 rounded-md hover:bg-white/5 transition-colors"
            >
              {sidebarOpen ? <X className="w-5 h-5 text-white" /> : <Menu className="w-5 h-5 text-white" />}
            </button>
            <div>
              <h4 className="text-sm font-bold text-white m-0">
                {financialData.companyName && financialData.companyName !== financialData.symbol
                  ? `${financialData.companyName} — گزارش ${financialData.year}`
                  : `گزارش جامع تحلیل مالی ${financialData.year}`
                }
              </h4>
              <span className="text-xs text-[var(--text-sub)]">
                داده‌های استخراج‌شده | نماد: {financialData.symbol}
              </span>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden sm:block text-left">
              <div className="text-xs text-[var(--text-sub)]">نرخ تسعیر</div>
              <div className="text-sm font-bold font-mono" style={{ color: 'var(--c-yellow)' }}>
                {financialData.exchangeRate.toLocaleString('fa-IR')} IRR
              </div>
            </div>
            {/* View mode toggle */}
            <div className="flex rounded-md overflow-hidden" style={{ border: '1px solid var(--border-fin)' }}>
              <button
                onClick={() => setViewMode('dashboard')}
                className="px-2.5 py-1.5 text-[10px] font-bold flex items-center gap-1 transition-colors"
                style={viewMode === 'dashboard'
                  ? { background: 'rgba(56,189,248,0.15)', color: 'var(--c-blue)' }
                  : { background: 'transparent', color: 'var(--text-sub)' }}
              >
                <LayoutGrid className="w-3 h-3" />
                <span className="hidden sm:inline">داشبورد</span>
              </button>
              <button
                onClick={() => setViewMode('crawler')}
                className="px-2.5 py-1.5 text-[10px] font-bold flex items-center gap-1 transition-colors"
                style={viewMode === 'crawler'
                  ? { background: 'rgba(56,189,248,0.15)', color: 'var(--c-blue)' }
                  : { background: 'transparent', color: 'var(--text-sub)' }}
              >
                <FileText className="w-3 h-3" />
                <span className="hidden sm:inline">گزارش‌ها</span>
              </button>
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleChangeSymbol}
              className="gap-1.5 text-xs border-[var(--border-fin)] text-[var(--text-sub)] hover:text-white hover:border-[var(--c-blue)]"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              تغییر نماد
            </Button>
          </div>
        </div>

        {/* Codal Info Bar — only in dashboard mode */}
        {viewMode === 'dashboard' && (
          <div className="px-4 md:px-6">
            <CodalInfoBar meta={financialData.codalMeta} />
          </div>
        )}

        {/* Main Content Area */}
        <div className="px-4 pb-4 md:px-6 md:pb-6">
          <AnimatePresence mode="wait">
            {viewMode === 'crawler' ? (
              <motion.div
                key="crawler"
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
              >
                <CrawlerView
                  symbol={financialData.symbol}
                  companyName={financialData.companyName}
                  onSwitchToDashboard={() => setViewMode('dashboard')}
                />
              </motion.div>
            ) : (
              <motion.div
                key={activeTab}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
              >
                {renderDashboard()}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}