import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// ── Types ──
interface AnalyzeRequest {
  companyId: number;
}

interface Insight {
  category: string;
  metric: string;
  value: string | number;
  detail: string;
}

interface Recommendation {
  action: string;
  priority: 'high' | 'medium' | 'low';
  reason: string;
}

interface AnalyzeResponse {
  companyId: number;
  companyName: string;
  score: number;
  scoreBreakdown: {
    completeness: number;
    currency: number;
    diversity: number;
    reliability: number;
  };
  insights: Insight[];
  recommendations: Recommendation[];
  riskLevel: 'low' | 'medium' | 'high';
  analyzedAt: string;
  reportCount: number;
}

// ═══════════════════════════════════════════════════════════════
// Rule-Based Scoring Weights
// ═══════════════════════════════════════════════════════════════
const WEIGHTS = {
  completeness: 0.30,  // How many reports exist
  currency: 0.25,      // How recent the latest report is
  diversity: 0.25,     // Variety of report types
  reliability: 0.20,   // Audit status and quality
} as const;

// ── Scoring helpers ──
function scoreCompleteness(reportCount: number): number {
  // 0-10 reports → 0-60 points, 10-20 → 60-80, 20+ → 80-100
  if (reportCount === 0) return 0;
  if (reportCount <= 5) return reportCount * 12;
  if (reportCount <= 10) return 60 + (reportCount - 5) * 4;
  if (reportCount <= 20) return 80 + (reportCount - 10) * 2;
  return Math.min(100, 100);
}

function scoreCurrency(latestPublishDate: Date | null, now: Date): number {
  if (!latestPublishDate) return 0;

  const diffMs = now.getTime() - latestPublishDate.getTime();
  const diffDays = diffMs / (1000 * 60 * 60 * 24);

  // Within 30 days → 90-100
  if (diffDays <= 30) return 100 - Math.floor(diffDays * 0.33);
  // Within 90 days → 70-90
  if (diffDays <= 90) return 90 - Math.floor((diffDays - 30) * 0.67);
  // Within 180 days → 50-70
  if (diffDays <= 180) return 70 - Math.floor((diffDays - 90) * 0.33);
  // Within 365 days → 20-50
  if (diffDays <= 365) return 50 - Math.floor((diffDays - 180) * 0.17);
  // Older than 1 year → 0-20
  return Math.max(0, 20 - Math.floor((diffDays - 365) * 0.02));
}

function scoreDiversity(uniqueReportTypes: number, uniquePeriodTypes: number): number {
  // Combine report type diversity (60%) and period diversity (40%)
  const typeScore = Math.min(100, uniqueReportTypes * 20); // 5 types = 100
  const periodScore = Math.min(100, uniquePeriodTypes * 33); // 3 periods = 99

  return Math.round(typeScore * 0.6 + periodScore * 0.4);
}

function scoreReliability(totalReports: number, auditedCount: number, consolidatedCount: number): number {
  if (totalReports === 0) return 0;

  const auditRate = auditedCount / totalReports;
  const consolidatedRate = consolidatedCount / totalReports;

  // Audit rate contributes 70%, consolidated 30%
  return Math.round(auditRate * 70 + consolidatedRate * 30);
}

function determineRiskLevel(score: number): 'low' | 'medium' | 'high' {
  if (score >= 65) return 'low';
  if (score >= 40) return 'medium';
  return 'high';
}

function generateInsights(
  reportCount: number,
  latestDate: Date | null,
  uniqueTypes: string[],
  auditRate: number,
  reportsPerYear: Record<string, number>,
): Insight[] {
  const insights: Insight[] = [];

  // Completeness insight
  insights.push({
    category: 'completeness',
    metric: 'totalReports',
    value: reportCount,
    detail: reportCount === 0
      ? 'هیچ گزارشی در انبار داده ثبت نشده است'
      : `${reportCount} گزارش در انبار داده موجود است`,
  });

  // Currency insight
  if (latestDate) {
    const daysDiff = Math.floor((Date.now() - latestDate.getTime()) / (1000 * 60 * 60 * 24));
    insights.push({
      category: 'currency',
      metric: 'daysSinceLastReport',
      value: daysDiff,
      detail: daysDiff <= 30
        ? `آخرین گزارش ${daysDiff} روز پیش منتشر شده — به‌روز`
        : `آخرین گزارش ${daysDiff} روز پیش منتشر شده — ${daysDiff > 180 ? 'قدیمی' : 'نیاز به به‌روزرسانی'}`,
    });
  } else {
    insights.push({
      category: 'currency',
      metric: 'daysSinceLastReport',
      value: 'N/A',
      detail: 'هیچ گزارشی یافت نشد',
    });
  }

  // Diversity insight
  insights.push({
    category: 'diversity',
    metric: 'uniqueReportTypes',
    value: uniqueTypes.length,
    detail: uniqueTypes.length === 0
      ? 'تنوع گزارشی صفر است'
      : `${uniqueTypes.length} نوع گزارش مختلف: ${uniqueTypes.slice(0, 5).join('، ')}`,
  });

  // Reliability insight
  insights.push({
    category: 'reliability',
    metric: 'auditRate',
    value: Math.round(auditRate * 100),
    detail: `${Math.round(auditRate * 100)}% گزارش‌ها حسابرسی شده`,
  });

  // Year coverage
  const years = Object.keys(reportsPerYear).sort().reverse();
  if (years.length > 0) {
    insights.push({
      category: 'coverage',
      metric: 'yearRange',
      value: years.length,
      detail: `پوشش سالانه: ${years.join(' تا ')}`,
    });
  }

  return insights;
}

function generateRecommendations(
  completenessScore: number,
  currencyScore: number,
  diversityScore: number,
  reliabilityScore: number,
  reportCount: number,
  uniqueTypes: string[],
  auditRate: number,
): Recommendation[] {
  const recs: Recommendation[] = [];

  if (completenessScore < 40) {
    recs.push({
      action: 'اجرای ETL کامل برای این شرکت',
      priority: 'high',
      reason: `فقط ${reportCount} گزارش موجود است — پایگاه داده ناقص است`,
    });
  }

  if (currencyScore < 50) {
    recs.push({
      action: 'بررسی و بروزرسانی گزارش‌های اخیر',
      priority: 'high',
      reason: 'آخرین گزارش بیش از ۳ ماه پیش منتشر شده — ممکن است گزارش‌های جدید در کدال وجود داشته باشد',
    });
  }

  if (diversityScore < 40) {
    recs.push({
      action: 'توسعه تنوع گزارش‌ها',
      priority: 'medium',
      reason: `فقط ${uniqueTypes.length} نوع گزارش — نیاز به صورت‌های مالی، سود و زیان و ترازنامه`,
    });
  }

  if (reliabilityScore < 30 && reportCount > 0) {
    recs.push({
      action: 'اولویت‌دهی به گزارش‌های حسابرسی‌شده',
      priority: 'medium',
      reason: `نرخ حسابرسی فقط ${Math.round(auditRate * 100)}% — دقت تحلیل محدود است`,
    });
  }

  if (recs.length === 0) {
    recs.push({
      action: 'مانیتورینگ دوره‌ای',
      priority: 'low',
      reason: 'وضعیت داده‌ها مطلوب است — به ادامه بروزرسانی ادامه دهید',
    });
  }

  return recs;
}

// ═══════════════════════════════════════════════════════════════
// POST /api/ml/analyze — Rule-Based ML Analysis
// ═══════════════════════════════════════════════════════════════
export async function POST(req: NextRequest) {
  try {
    // ── Parse body ──
    let body: AnalyzeRequest;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json(
        { error: true, message: 'Invalid JSON body' },
        { status: 400 }
      );
    }

    const { companyId } = body;

    if (!companyId || typeof companyId !== 'number' || isNaN(companyId)) {
      return NextResponse.json(
        { error: true, message: 'companyId is required and must be a valid number' },
        { status: 400 }
      );
    }

    // ── Fetch company ──
    const company = await db.dimCompany.findUnique({
      where: { id: companyId },
      select: {
        id: true,
        symbol: true,
        name: true,
      },
    });

    if (!company) {
      return NextResponse.json(
        { error: true, message: `Company with id ${companyId} not found` },
        { status: 404 }
      );
    }

    // ── Fetch all reports for this company ──
    const reports = await db.factFinancialReport.findMany({
      where: { companyId },
      select: {
        id: true,
        publishDate: true,
        isAudited: true,
        isConsolidated: true,
        reportType: { select: { title: true, category: true, code: true } },
        period: { select: { year: true, quarter: true, periodType: true, label: true } },
      },
      orderBy: { publishDate: 'desc' },
    });

    const reportCount = reports.length;
    const now = new Date();

    // ── Extract metrics ──
    const latestPublishDate = reportCount > 0 ? reports[0].publishDate : null;

    const uniqueTypes = [...new Set(reports.map((r) => r.reportType?.category || r.reportType?.title || 'other'))];
    const uniquePeriodTypes = [...new Set(reports.map((r) => r.period?.periodType || 'unknown'))];

    const auditedCount = reports.filter((r) => r.isAudited).length;
    const consolidatedCount = reports.filter((r) => r.isConsolidated).length;
    const auditRate = reportCount > 0 ? auditedCount / reportCount : 0;

    // Reports per year
    const reportsPerYear: Record<string, number> = {};
    for (const r of reports) {
      const year = String(r.period?.year || 'unknown');
      reportsPerYear[year] = (reportsPerYear[year] || 0) + 1;
    }

    // ── Calculate scores ──
    const completenessScore = scoreCompleteness(reportCount);
    const currencyScore = scoreCurrency(latestPublishDate, now);
    const diversityScore = scoreDiversity(uniqueTypes.length, uniquePeriodTypes.length);
    const reliabilityScore = scoreReliability(reportCount, auditedCount, consolidatedCount);

    const overallScore = Math.round(
      completenessScore * WEIGHTS.completeness +
      currencyScore * WEIGHTS.currency +
      diversityScore * WEIGHTS.diversity +
      reliabilityScore * WEIGHTS.reliability
    );

    const riskLevel = determineRiskLevel(overallScore);

    // ── Generate insights & recommendations ──
    const insights = generateInsights(reportCount, latestPublishDate, uniqueTypes, auditRate, reportsPerYear);
    const recommendations = generateRecommendations(
      completenessScore, currencyScore, diversityScore, reliabilityScore,
      reportCount, uniqueTypes, auditRate,
    );

    // ── Update ML score on company's reports (optional: persist) ──
    if (reportCount > 0) {
      await db.factFinancialReport.updateMany({
        where: { companyId },
        data: {
          mlScore: overallScore,
          mlInsight: JSON.stringify({ insights, recommendations, riskLevel }),
        },
      }).catch(() => {
        // Non-critical — don't fail the request
        console.warn('[ML /analyze] Failed to persist ML score');
      });
    }

    // ── Build response ──
    const response: AnalyzeResponse = {
      companyId: company.id,
      companyName: company.name,
      score: overallScore,
      scoreBreakdown: {
        completeness: completenessScore,
        currency: currencyScore,
        diversity: diversityScore,
        reliability: reliabilityScore,
      },
      insights,
      recommendations,
      riskLevel,
      analyzedAt: now.toISOString(),
      reportCount,
    };

    return NextResponse.json(response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[ML /analyze] Error:', error);
    return NextResponse.json(
      { error: true, message: `ML analysis failed: ${message}` },
      { status: 500 }
    );
  }
}