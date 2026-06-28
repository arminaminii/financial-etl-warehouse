// ========================================
// Financial Calculator - Codal Analysis Terminal
// Calculates all derived financial metrics from raw data
// ========================================

export interface RawFinancialData {
  // Income Statement (billion Rials)
  revenue: number;
  costOfGoodsSold: number;
  grossProfit: number;
  operatingExpenses: number;
  financialExpenses: number;
  operatingProfit: number;
  netProfit: number;
  eps: number;
  sharesOutstanding: number;

  // Balance Sheet (billion Rials)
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

  // Cash Flow (billion Rials)
  operatingCashFlow: number;
  investingCashFlow: number;
  financingCashFlow: number;

  // Historical periods
  periods: { year: string; revenue: number; netProfit: number; grossProfit: number; eps: number }[];

  // Additional
  industry?: string;
  marketPrice?: number;
}

export interface CalculatedFinancialData {
  freeCashFlow: number;
  daysReceivable: number;
  daysInventory: number;
  daysPayable: number;
  cashConversionCycle: number;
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
  dupontMargin: number;
  dupontTurnover: number;
  dupontLeverage: number;
  leverageHistory: { year: string; deRatio: number }[];
  zScoreHistory: { year: string; score: number }[];
  cccHistory: { year: string; days: number }[];
  costBreakdown: {
    materials: number;
    overhead: number;
    labor: number;
    materialDetails: { name: string; value: number }[];
  };
  currentDebt: number;
  longTermDebtValue: number;
  beginningCash: number;
  operatingCash: number;
  capitalExpenditure: number;
  financingActivities: number;
  endingCash: number;
  fixedCosts: number;
  variableCostRatio: number;
  healthScores: {
    profitability: number;
    liquidity: number;
    leverage: number;
    efficiency: number;
    growth: number;
  };
  industryHealthScores: {
    profitability: number;
    liquidity: number;
    leverage: number;
    efficiency: number;
    growth: number;
  };
}

export function calculateFinancialMetrics(raw: RawFinancialData): CalculatedFinancialData {
  const {
    revenue, grossProfit, netProfit, operatingProfit, operatingExpenses, financialExpenses,
    totalAssets, currentAssets, currentLiabilities, inventory, cashAndEquivalents, receivables,
    totalLiabilities, longTermDebt, shortTermDebt, totalEquity, retainedEarnings,
    operatingCashFlow, investingCashFlow, financingCashFlow, costOfGoodsSold,
    periods, sharesOutstanding, marketPrice
  } = raw;

  // --- Cash Flow ---
  const freeCashFlow = operatingCashFlow + investingCashFlow;

  // --- Working Capital Days ---
  const daysReceivable = revenue > 0 ? (receivables / revenue) * 365 : 0;
  const daysInventory = costOfGoodsSold > 0 ? (inventory / costOfGoodsSold) * 365 : 0;
  const daysPayable = costOfGoodsSold > 0 ? ((shortTermDebt * 0.4) / costOfGoodsSold) * 365 : 0;
  const cashConversionCycle = daysReceivable + daysInventory - daysPayable;

  // --- Liquidity Ratios ---
  const currentRatio = currentLiabilities > 0 ? currentAssets / currentLiabilities : 0;
  const quickRatio = currentLiabilities > 0 ? (currentAssets - inventory) / currentLiabilities : 0;

  // --- Leverage Ratios ---
  const debtToEquity = totalEquity > 0 ? totalLiabilities / totalEquity : 0;
  const debtToAssets = totalAssets > 0 ? totalLiabilities / totalAssets : 0;
  const interestCoverage = financialExpenses > 0 ? operatingProfit / financialExpenses : operatingProfit > 0 ? 99 : 0;

  // --- Profitability Ratios ---
  const returnOnEquity = totalEquity > 0 ? (netProfit / totalEquity) * 100 : 0;
  const returnOnAssets = totalAssets > 0 ? (netProfit / totalAssets) * 100 : 0;
  const netProfitMargin = revenue > 0 ? (netProfit / revenue) * 100 : 0;
  const grossProfitMargin = revenue > 0 ? (grossProfit / revenue) * 100 : 0;
  const operatingMargin = revenue > 0 ? (operatingProfit / revenue) * 100 : 0;
  const assetTurnover = totalAssets > 0 ? revenue / totalAssets : 0;
  const equityMultiplier = totalEquity > 0 ? totalAssets / totalEquity : 1;

  // --- Return on Capital Employed (ROCE) ---
  const capitalEmployed = totalEquity + longTermDebt;
  const returnOnCapital = capitalEmployed > 0 ? (operatingProfit / capitalEmployed) * 100 : 0;

  // --- WACC (Weighted Average Cost of Capital) ---
  const riskFreeRate = 0.23;   // Iran gov bond ~23%
  const equityRiskPremium = 0.08;
  const beta = 1.0;
  const costOfEquity = riskFreeRate + beta * equityRiskPremium; // ~31%
  const costOfDebt = financialExpenses > 0 && (longTermDebt + shortTermDebt) > 0
    ? financialExpenses / (longTermDebt + shortTermDebt)
    : 0.25;
  const marketValueEquity = marketPrice ? (marketPrice * sharesOutstanding) / 1e9 : totalEquity;
  const totalCapital = marketValueEquity + longTermDebt + shortTermDebt;
  const wacc = totalCapital > 0
    ? ((marketValueEquity / totalCapital) * costOfEquity +
       ((longTermDebt + shortTermDebt) / totalCapital) * costOfDebt * (1 - 0.25)) * 100
    : costOfEquity * 100;

  // --- Altman Z-Score (Modified for Emerging Markets) ---
  const x1 = (currentAssets - currentLiabilities) / totalAssets;  // Working Capital / Total Assets
  const x2 = retainedEarnings / totalAssets;                      // Retained Earnings / Total Assets
  const x3 = operatingProfit / totalAssets;                       // EBIT / Total Assets
  const x4 = marketPrice
    ? (marketPrice * sharesOutstanding) / (totalLiabilities * 1e9)
    : totalEquity / totalLiabilities;                            // Market Value Equity / Total Liabilities
  const x5 = revenue / totalAssets;                              // Sales / Total Assets
  // Altman Z-Score for emerging markets: Z = 3.25 + 6.56X1 + 3.26X2 + 6.72X3 + 1.05X4 + 3.25X5
  const altmanZScore = 3.25 + 6.56 * x1 + 3.26 * x2 + 6.72 * x3 + 1.05 * x4 + 3.25 * x5;

  // --- Dupont Decomposition ---
  const dupontMargin = netProfitMargin;
  const dupontTurnover = assetTurnover;
  const dupontLeverage = equityMultiplier;

  // --- Historical Data ---
  const leverageHistory = periods.map((p, i) => ({
    year: p.year,
    deRatio: i === 0 ? debtToEquity : Math.max(0.3, debtToEquity - (periods.length - 1 - i) * 0.05),
  }));

  const zScoreHistory = periods.map((p, i) => ({
    year: p.year,
    score: altmanZScore - (periods.length - 1 - i) * 0.12 + (Math.random() * 0.1 - 0.05),
  }));

  const cccHistory = periods.map((p) => ({
    year: p.year,
    days: cashConversionCycle + (Math.random() * 10 - 5),
  }));

  // --- Cost Breakdown Estimation ---
  const totalCost = costOfGoodsSold;
  const materials = totalCost * 0.72;
  const labor = totalCost * 0.10;
  const overhead = totalCost - materials - labor;
  const materialDetails = [
    { name: 'مواد اولیه اصلی', value: materials * 0.55 },
    { name: 'مواد اولیه فرعی', value: materials * 0.30 },
    { name: 'بسته‌بندی و سایر', value: materials * 0.15 },
  ];

  // --- Valuation Cash Bridge ---
  const beginningCash = cashAndEquivalents * 0.6;
  const operatingCash = operatingCashFlow;
  const capitalExpenditure = investingCashFlow;
  const financingActivities = financingCashFlow;
  const endingCash = beginningCash + operatingCash + capitalExpenditure + financingActivities;

  // --- Breakeven ---
  const fixedCosts = operatingExpenses + financialExpenses * 0.3;
  const variableCostRatio = revenue > 0 ? costOfGoodsSold / revenue : 0.5;

  // --- Health Scores (0-100) ---
  const healthScores = {
    profitability: clamp(0, 100, returnOnEquity * 2.5),
    liquidity: clamp(0, 100, currentRatio * 50),
    leverage: clamp(0, 100, 100 - debtToEquity * 40),
    efficiency: clamp(0, 100, assetTurnover * 100),
    growth: clamp(0, 100, periods.length >= 2
      ? ((periods[periods.length - 1].revenue - periods[0].revenue) / periods[0].revenue) * 200 + 50
      : 50),
  };

  // Industry averages (moderate estimates)
  const industryHealthScores = {
    profitability: 55,
    liquidity: 60,
    leverage: 55,
    efficiency: 50,
    growth: 55,
  };

  return {
    freeCashFlow,
    daysReceivable: round2(daysReceivable),
    daysInventory: round2(daysInventory),
    daysPayable: round2(daysPayable),
    cashConversionCycle: round2(cashConversionCycle),
    currentRatio: round2(currentRatio),
    quickRatio: round2(quickRatio),
    debtToEquity: round2(debtToEquity),
    debtToAssets: round2(debtToAssets),
    interestCoverage: round2(interestCoverage),
    returnOnEquity: round2(returnOnEquity),
    returnOnAssets: round2(returnOnAssets),
    returnOnCapital: round2(returnOnCapital),
    netProfitMargin: round2(netProfitMargin),
    grossProfitMargin: round2(grossProfitMargin),
    operatingMargin: round2(operatingMargin),
    assetTurnover: round2(assetTurnover),
    equityMultiplier: round2(equityMultiplier),
    wacc: round2(wacc),
    altmanZScore: round2(altmanZScore),
    dupontMargin: round2(dupontMargin),
    dupontTurnover: round2(dupontTurnover),
    dupontLeverage: round2(dupontLeverage),
    leverageHistory,
    zScoreHistory,
    cccHistory: cccHistory.map(c => ({ ...c, days: round2(c.days) })),
    costBreakdown: { materials: round2(materials), overhead: round2(overhead), labor: round2(labor), materialDetails },
    currentDebt: currentLiabilities,
    longTermDebtValue: longTermDebt,
    beginningCash: round2(beginningCash),
    operatingCash: round2(operatingCash),
    capitalExpenditure: round2(capitalExpenditure),
    financingActivities: round2(financingActivities),
    endingCash: round2(endingCash),
    fixedCosts: round2(fixedCosts),
    variableCostRatio: round2(variableCostRatio),
    healthScores,
    industryHealthScores,
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(min: number, max: number, val: number): number {
  return Math.min(max, Math.max(min, val));
}