// ========================================
// Financial Data Types - Codal Analysis Terminal
// ========================================

export interface CodalReportMeta {
  title: string;
  code: string;
  date: string;
  url: string;
  excelUrl: string;
  isAudited: boolean;
}

export interface CodalMeta {
  source: 'codal' | 'demo';
  totalReportsFound: number;
  latestReportTitle: string;
  reports: CodalReportMeta[];
  error?: string;
}

export interface FinancialData {
  symbol: string;
  companyName: string;
  year: string;
  exchangeRate: number;
  periods: YearlyData[];
  current: AnnualData;
  products: ProductSegment[];
  codalMeta?: CodalMeta;
}

export interface YearlyData {
  year: string;
  revenue: number;
  netProfit: number;
  grossProfit: number;
  eps: number;
}

export interface AnnualData {
  // Income Statement
  revenue: number;
  costOfGoodsSold: number;
  grossProfit: number;
  operatingExpenses: number;
  financialExpenses: number;
  operatingProfit: number;
  netProfit: number;
  eps: number;
  sharesOutstanding: number;

  // Balance Sheet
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

  // Cash Flow
  operatingCashFlow: number;
  investingCashFlow: number;
  financingCashFlow: number;
  freeCashFlow: number;

  // Working Capital
  daysReceivable: number;
  daysInventory: number;
  daysPayable: number;
  cashConversionCycle: number;

  // Ratios (calculated)
  currentRatio: number;
  quickRatio: number;
  debtToEquity: number;
  debtToAssets: number;
  interestCoverage: number;
  returnOnEquity: number;
  returnOnAssets: number;
  returnOnCapital: number;
  netProfitMargin: number;
  grossProfitMargin: number;
  operatingMargin: number;
  assetTurnover: number;
  equityMultiplier: number;
  wacc: number;
  altmanZScore: number;

  // Dupont Components
  dupontMargin: number;
  dupontTurnover: number;
  dupontLeverage: number;

  // Leverage History
  leverageHistory: { year: string; deRatio: number }[];

  // Z-Score History
  zScoreHistory: { year: string; score: number }[];

  // CCC History
  cccHistory: { year: string; days: number }[];

  // Cost Breakdown
  costBreakdown: {
    materials: number;
    overhead: number;
    labor: number;
    materialDetails: { name: string; value: number }[];
  };

  // Debt Structure
  currentDebt: number;
  longTermDebtValue: number;

  // Valuation
  beginningCash: number;
  operatingCash: number;
  capitalExpenditure: number;
  financingActivities: number;
  endingCash: number;

  // Fixed Costs (for breakeven)
  fixedCosts: number;
  variableCostRatio: number;

  // Health Radar (0-100 scores)
  healthScores: {
    profitability: number;
    liquidity: number;
    leverage: number;
    efficiency: number;
    growth: number;
  };

  // Industry averages for comparison
  industryHealthScores: {
    profitability: number;
    liquidity: number;
    leverage: number;
    efficiency: number;
    growth: number;
  };
}

export interface ProductSegment {
  name: string;
  revenue: number;
  color: string;
}

export interface KPIMetric {
  label: string;
  value: string;
  unit?: string;
  trend?: string;
  trendDirection?: 'up' | 'down' | 'neutral';
  color: 'blue' | 'red' | 'yellow' | 'green' | 'purple';
}

export type DashboardTab =
  | 'command-center'
  | 'pnl'
  | 'working-capital'
  | 'cost-structure'
  | 'financial-engineering'
  | 'dupont'
  | 'risk-health'
  | 'valuation'
  | 'sankey';

export const DASHBOARD_TABS: { id: DashboardTab; label: string; icon: string }[] = [
  { id: 'command-center', label: 'داشبورد کلان', icon: 'LayoutGrid' },
  { id: 'pnl', label: 'سود و زیان (P&L)', icon: 'TrendingUp' },
  { id: 'working-capital', label: 'سرمایه در گردش', icon: 'Coins' },
  { id: 'cost-structure', label: 'ساختار هزینه', icon: 'Package' },
  { id: 'financial-engineering', label: 'مهندسی مالی (WACC)', icon: 'Landmark' },
  { id: 'dupont', label: 'مدل دوپونت', icon: 'GitBranch' },
  { id: 'risk-health', label: 'ریسک و سلامت', icon: 'HeartPulse' },
  { id: 'valuation', label: 'ارزش‌گذاری', icon: 'Wallet' },
  { id: 'sankey', label: 'جریان درآمد (سانکی)', icon: 'Workflow' },
];
