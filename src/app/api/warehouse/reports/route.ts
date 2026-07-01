import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// ── Types ──
interface ReportRow {
  id: number;
  companyId: number;
  reportTypeId: number;
  periodId: number;
  tracingNo: number;
  url: string;
  excelUrl: string;
  publishDate: Date;
  isAudited: boolean;
  isConsolidated: boolean;
  attachmentCount: number;
  mlScore: number;
  createdAt: Date;
  company: { symbol: string; name: string };
  reportType: { title: string; category: string; code: string };
  period: { label: string; year: number; quarter: number };
}

interface ReportsResponse {
  reports: Array<{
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
  }>;
  total: number;
  page: number;
  limit: number;
  filters: {
    companyId: number | null;
    reportType: string | null;
    year: number | null;
    audited: boolean | null;
    consolidated: boolean | null;
  };
}

// ═══════════════════════════════════════════════════════════════
// GET /api/warehouse/reports — List Reports from FactFinancialReport
// ═══════════════════════════════════════════════════════════════
export async function GET(req: NextRequest) {
  try {
    // ── Parse filters ──
    const companyIdParam = req.nextUrl.searchParams.get('companyId');
    const reportTypeParam = req.nextUrl.searchParams.get('reportType');
    const yearParam = req.nextUrl.searchParams.get('year');
    const auditedParam = req.nextUrl.searchParams.get('audited');
    const consolidatedParam = req.nextUrl.searchParams.get('consolidated');
    const page = Math.max(1, parseInt(req.nextUrl.searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '50', 10)));
    const sort = req.nextUrl.searchParams.get('sort') || 'publishDate';
    const order = req.nextUrl.searchParams.get('order') || 'desc';

    const companyId = companyIdParam ? parseInt(companyIdParam, 10) : null;
    const year = yearParam ? parseInt(yearParam, 10) : null;
    const audited = auditedParam !== null && auditedParam !== undefined && auditedParam !== ''
      ? auditedParam === 'true'
      : null;
    const consolidated = consolidatedParam !== null && consolidatedParam !== undefined && consolidatedParam !== ''
      ? consolidatedParam === 'true'
      : null;

    // ── Build where clause ──
    const where: Record<string, unknown> = {};

    if (companyId && !isNaN(companyId)) {
      where.companyId = companyId;
    }

    if (reportTypeParam) {
      where.reportType = {
        category: reportTypeParam,
      };
    }

    if (year && !isNaN(year)) {
      where.period = {
        year,
      };
    }

    if (audited !== null) {
      where.isAudited = audited;
    }

    if (consolidated !== null) {
      where.isConsolidated = consolidated;
    }

    // ── Sort config ──
    const allowedSortFields = ['publishDate', 'createdAt', 'mlScore', 'tracingNo'];
    const sortField = allowedSortFields.includes(sort) ? sort : 'publishDate';
    const orderDir = order === 'asc' ? 'asc' : 'desc';

    // ── Count + data in parallel ──
    const [total, reports] = await Promise.all([
      db.factFinancialReport.count({ where }),
      db.factFinancialReport.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { [sortField]: orderDir },
        include: {
          company: {
            select: { symbol: true, name: true },
          },
          reportType: {
            select: { title: true, category: true, code: true },
          },
          period: {
            select: { label: true, year: true, quarter: true },
          },
        },
      }),
    ]);

    const mapped = (reports as unknown as ReportRow[]).map((r) => ({
      id: r.id,
      companyId: r.companyId,
      tracingNo: r.tracingNo,
      url: r.url,
      excelUrl: r.excelUrl,
      publishDate: r.publishDate instanceof Date ? r.publishDate.toISOString() : String(r.publishDate),
      isAudited: r.isAudited,
      isConsolidated: r.isConsolidated,
      attachmentCount: r.attachmentCount,
      mlScore: r.mlScore,
      company: r.company,
      reportType: r.reportType,
      period: r.period,
    }));

    const response: ReportsResponse = {
      reports: mapped,
      total,
      page,
      limit,
      filters: {
        companyId,
        reportType: reportTypeParam,
        year,
        audited,
        consolidated,
      },
    };

    return NextResponse.json(response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Warehouse /reports] Error:', error);
    return NextResponse.json(
      { error: true, message: `Failed to fetch reports: ${message}` },
      { status: 500 }
    );
  }
}