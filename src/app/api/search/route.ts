import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// ── Types ──
type SearchType = 'all' | 'companies' | 'reports';

interface CompanyHit {
  id: number;
  symbol: string;
  name: string;
  nameEn: string;
  industry: string;
  companyType: string;
  reportCount: number;
}

interface ReportHit {
  id: number;
  tracingNo: number;
  publishDate: string;
  isAudited: boolean;
  company: { symbol: string; name: string };
  reportType: { title: string; category: string };
  period: { label: string };
}

interface SearchResponse {
  companies: CompanyHit[];
  reports: ReportHit[];
  totalResults: number;
  query: string;
  type: SearchType;
}

// ═══════════════════════════════════════════════════════════════
// GET /api/search — Unified Search Endpoint
// Target: < 200ms response
// ═══════════════════════════════════════════════════════════════
export async function GET(req: NextRequest) {
  try {
    const query = req.nextUrl.searchParams.get('q')?.trim();
    const typeParam = (req.nextUrl.searchParams.get('type') || 'all') as SearchType;

    if (!query) {
      return NextResponse.json(
        { error: true, message: 'Query parameter "q" is required' },
        { status: 400 }
      );
    }

    if (!['all', 'companies', 'reports'].includes(typeParam)) {
      return NextResponse.json(
        { error: true, message: 'type must be one of: all, companies, reports' },
        { status: 400 }
      );
    }

    const searchCompanies = typeParam === 'all' || typeParam === 'companies';
    const searchReports = typeParam === 'all' || typeParam === 'reports';

    // ── Run searches in parallel ──
    const [companies, reports] = await Promise.all([
      // Companies search (limited to 20 results)
      searchCompanies
        ? db.dimCompany.findMany({
            where: {
              OR: [
                { symbol: { contains: query } },
                { name: { contains: query } },
                { nameEn: { contains: query } },
              ],
            },
            take: 20,
            orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
            include: {
              _count: { select: { factReports: true } },
            },
          })
        : Promise.resolve([]),

      // Reports search (limited to 20 results)
      searchReports
        ? db.factFinancialReport.findMany({
            where: {
              OR: [
                { company: { symbol: { contains: query } } },
                { company: { name: { contains: query } } },
                { reportType: { title: { contains: query } } },
                { reportType: { code: { contains: query } } },
              ],
            },
            take: 20,
            orderBy: { publishDate: 'desc' },
            select: {
              id: true,
              tracingNo: true,
              publishDate: true,
              isAudited: true,
              company: { select: { symbol: true, name: true } },
              reportType: { select: { title: true, category: true } },
              period: { select: { label: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    // ── Map results ──
    const companyHits: CompanyHit[] = companies.map((c: any) => ({
      id: c.id,
      symbol: c.symbol,
      name: c.name,
      nameEn: c.nameEn,
      industry: c.industry,
      companyType: c.companyType,
      reportCount: c._count?.factReports || 0,
    }));

    const reportHits: ReportHit[] = (reports as any[]).map((r) => ({
      id: r.id,
      tracingNo: r.tracingNo,
      publishDate: r.publishDate instanceof Date ? r.publishDate.toISOString() : String(r.publishDate),
      isAudited: r.isAudited,
      company: r.company,
      reportType: r.reportType,
      period: r.period,
    }));

    const response: SearchResponse = {
      companies: companyHits,
      reports: reportHits,
      totalResults: companyHits.length + reportHits.length,
      query,
      type: typeParam,
    };

    return NextResponse.json(response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Search] Error:', error);
    return NextResponse.json(
      { error: true, message: `Search failed: ${message}` },
      { status: 500 }
    );
  }
}