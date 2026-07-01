import { NextResponse } from 'next/server';
import { db } from '@/lib/db';

// ── Types ──
interface TopCompany {
  symbol: string;
  name: string;
  reportCount: number;
}

interface EtlStats {
  totalRuns: number;
  successRate: number;
  lastRun: string | null;
}

interface WarehouseHealth {
  staleRecords: number;
  missingDimensions: number;
}

interface StatsResponse {
  totalCompanies: number;
  totalReports: number;
  totalStaged: number;
  totalProcessed: number;
  reportsByCategory: Record<string, number>;
  reportsByYear: Record<string, number>;
  topCompanies: TopCompany[];
  etlStats: EtlStats;
  warehouseHealth: WarehouseHealth;
}

// ═══════════════════════════════════════════════════════════════
// GET /api/warehouse/stats — Warehouse Statistics Dashboard
// ═══════════════════════════════════════════════════════════════
export async function GET() {
  try {
    // ── Run all independent queries in parallel ──
    const [
      totalCompanies,
      totalReports,
      totalStaged,
      totalProcessed,
      reportsByCategoryRaw,
      reportsByYearRaw,
      topCompaniesRaw,
      etlTotalRuns,
      etlSuccessRuns,
      lastEtlRun,
      staleCount,
      missingDimCount,
    ] = await Promise.all([
      // Total dimension companies
      db.dimCompany.count(),

      // Total fact reports
      db.factFinancialReport.count(),

      // Total staged records (unprocessed)
      db.stagingRaw.count({ where: { isProcessed: false } }),

      // Total processed staged records
      db.stagingRaw.count({ where: { isProcessed: true } }),

      // Reports grouped by report type category
      db.factFinancialReport.groupBy({
        by: ['reportTypeId'],
        _count: { id: true },
      }),

      // Reports grouped by period year
      db.factFinancialReport.groupBy({
        by: ['periodId'],
        _count: { id: true },
      }),

      // Top 10 companies by report count
      db.factFinancialReport.groupBy({
        by: ['companyId'],
        _count: { id: true },
        orderBy: { _count: { id: 'desc' } },
        take: 10,
      }),

      // ETL stats
      db.etlExecution.count(),
      db.etlExecution.count({ where: { status: 'success' } }),
      db.etlExecution.findFirst({
        orderBy: { id: 'desc' },
        select: { startedAt: true },
      }),

      // Warehouse health: reports older than 6 months with no recent updates
      db.factFinancialReport.count({
        where: {
          updatedAt: { lt: new Date(Date.now() - 180 * 24 * 60 * 60 * 1000) },
        },
      }),

      // Missing dimensions: staged records with process errors
      db.stagingRaw.count({
        where: {
          processError: { not: '' },
        },
      }),
    ]);

    // ── Resolve report type categories ──
    const reportTypeIds = reportsByCategoryRaw.map((r) => r.reportTypeId);
    const reportTypes = reportTypeIds.length > 0
      ? await db.dimReportType.findMany({
          where: { id: { in: reportTypeIds } },
          select: { id: true, category: true },
        })
      : [];

    const reportTypeMap = new Map(reportTypes.map((rt) => [rt.id, rt.category]));
    const reportsByCategory: Record<string, number> = {};
    for (const row of reportsByCategoryRaw) {
      const category = reportTypeMap.get(row.reportTypeId) || 'other';
      reportsByCategory[category] = (reportsByCategory[category] || 0) + row._count.id;
    }

    // ── Resolve period years ──
    const periodIds = reportsByYearRaw.map((r) => r.periodId);
    const periods = periodIds.length > 0
      ? await db.dimPeriod.findMany({
          where: { id: { in: periodIds } },
          select: { id: true, year: true },
        })
      : [];

    const periodMap = new Map(periods.map((p) => [p.id, p.year]));
    const reportsByYear: Record<string, number> = {};
    for (const row of reportsByYearRaw) {
      const year = String(periodMap.get(row.periodId) || 0);
      reportsByYear[year] = (reportsByYear[year] || 0) + row._count.id;
    }

    // ── Resolve top companies ──
    const topCompanyIds = topCompaniesRaw.map((c) => c.companyId);
    const topCompanyDetails = topCompanyIds.length > 0
      ? await db.dimCompany.findMany({
          where: { id: { in: topCompanyIds } },
          select: { id: true, symbol: true, name: true },
        })
      : [];

    const companyMap = new Map(topCompanyDetails.map((c) => [c.id, { symbol: c.symbol, name: c.name }]));
    const topCompanies: TopCompany[] = topCompaniesRaw.map((c) => {
      const detail = companyMap.get(c.companyId);
      return {
        symbol: detail?.symbol || 'Unknown',
        name: detail?.name || 'Unknown',
        reportCount: c._count.id,
      };
    });

    // ── ETL stats ──
    const etlStats: EtlStats = {
      totalRuns: etlTotalRuns,
      successRate: etlTotalRuns > 0 ? Math.round((etlSuccessRuns / etlTotalRuns) * 10000) / 100 : 0,
      lastRun: lastEtlRun?.startedAt instanceof Date
        ? lastEtlRun.startedAt.toISOString()
        : lastEtlRun?.startedAt
          ? String(lastEtlRun.startedAt)
          : null,
    };

    // ── Warehouse health ──
    const warehouseHealth: WarehouseHealth = {
      staleRecords: staleCount,
      missingDimensions: missingDimCount,
    };

    // ── Build response ──
    const response: StatsResponse = {
      totalCompanies,
      totalReports,
      totalStaged,
      totalProcessed,
      reportsByCategory,
      reportsByYear,
      topCompanies,
      etlStats,
      warehouseHealth,
    };

    return NextResponse.json(response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Warehouse /stats] Error:', error);
    return NextResponse.json(
      { error: true, message: `Failed to fetch warehouse stats: ${message}` },
      { status: 500 }
    );
  }
}