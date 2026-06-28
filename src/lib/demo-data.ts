import { FinancialData } from './financial-types';

export const DEMO_DATA: FinancialData = {
  symbol: 'فنر',
  companyName: 'پارس فنر',
  year: '۱۴۰۳',
  exchangeRate: 420000,
  codalMeta: {
    source: 'demo',
    totalReportsFound: 0,
    latestReportTitle: 'داده‌های نمونه',
    reports: [],
  },

  periods: [
    { year: '۹۹', revenue: 12000, netProfit: 3500, grossProfit: 4200, eps: 1000 },
    { year: '۰۰', revenue: 13500, netProfit: 3800, grossProfit: 4800, eps: 1200 },
    { year: '۰۱', revenue: 15200, netProfit: 4200, grossProfit: 5400, eps: 1300 },
    { year: '۰۲', revenue: 17400, netProfit: 5300, grossProfit: 6200, eps: 1484 },
    { year: '۰۳', revenue: 17900, netProfit: 3500, grossProfit: 6200, eps: 1169 },
  ],

  current: {
    // Income Statement (billion Rials)
    revenue: 17900,
    costOfGoodsSold: 11600,
    grossProfit: 6200,
    operatingExpenses: 1200,
    financialExpenses: 1400,
    operatingProfit: 3500,
    netProfit: 3500,
    eps: 1169,
    sharesOutstanding: 3000000000,

    // Balance Sheet
    totalAssets: 32000,
    currentAssets: 15000,
    inventory: 4500,
    cashAndEquivalents: 2800,
    receivables: 5200,
    fixedAssets: 14000,
    totalLiabilities: 10700,
    currentLiabilities: 9700,
    longTermDebt: 1000,
    shortTermDebt: 5400,
    totalEquity: 21300,
    retainedEarnings: 8500,

    // Cash Flow
    operatingCashFlow: 2300,
    investingCashFlow: -1300,
    financingCashFlow: -1600,
    freeCashFlow: 1000,

    // Working Capital
    daysReceivable: 55,
    daysInventory: 78,
    daysPayable: -9,
    cashConversionCycle: 142,

    // Ratios
    currentRatio: 1.61,
    quickRatio: 0.85,
    debtToEquity: 0.75,
    debtToAssets: 0.33,
    interestCoverage: 4.2,
    returnOnEquity: 24.5,
    returnOnAssets: 10.9,
    returnOnCapital: 28,
    netProfitMargin: 19.6,
    grossProfitMargin: 34.8,
    operatingMargin: 24,
    assetTurnover: 0.71,
    equityMultiplier: 1.75,
    wacc: 22,
    altmanZScore: 2.85,

    // Dupont
    dupontMargin: 19.6,
    dupontTurnover: 0.71,
    dupontLeverage: 1.75,

    // History
    leverageHistory: [
      { year: '۱۴۰۰', deRatio: 0.8 },
      { year: '۱۴۰۱', deRatio: 0.85 },
      { year: '۱۴۰۲', deRatio: 0.9 },
      { year: '۱۴۰۳', deRatio: 0.75 },
    ],
    zScoreHistory: [
      { year: '۹۹', score: 2.5 },
      { year: '۰۰', score: 2.6 },
      { year: '۰۱', score: 2.9 },
      { year: '۰۲', score: 3.1 },
      { year: '۰۳', score: 2.85 },
    ],
    cccHistory: [
      { year: '۱۴۰۰', days: 140 },
      { year: '۱۴۰۱', days: 145 },
      { year: '۱۴۰۲', days: 142 },
      { year: '۱۴۰۳', days: 142 },
    ],

    // Cost Breakdown (billion Rials)
    costBreakdown: {
      materials: 8300,
      overhead: 2000,
      labor: 1200,
      materialDetails: [
        { name: 'شمش فولادی', value: 4500 },
        { name: 'تسمه', value: 700 },
        { name: 'بیلت', value: 3100 },
      ],
    },

    // Debt Structure
    currentDebt: 9700,
    longTermDebtValue: 1000,

    // Valuation (trillion Rials)
    beginningCash: 1.4,
    operatingCash: 2.3,
    capitalExpenditure: -1.3,
    financingActivities: -1.6,
    endingCash: 0.8,

    // Breakeven
    fixedCosts: 3200,
    variableCostRatio: 0.47,

    // Health Radar
    healthScores: {
      profitability: 80,
      liquidity: 90,
      leverage: 60,
      efficiency: 75,
      growth: 85,
    },
    industryHealthScores: {
      profitability: 70,
      liquidity: 75,
      leverage: 70,
      efficiency: 60,
      growth: 70,
    },
  },

  products: [
    { name: 'فنر سبک', revenue: 5735, color: '#38bdf8' },
    { name: 'فنر نیمه سنگین', revenue: 3152, color: '#818cf8' },
    { name: 'فنر سنگین', revenue: 7320, color: '#0ea5e9' },
    { name: 'سایر', revenue: 1702, color: '#34d399' },
  ],
};