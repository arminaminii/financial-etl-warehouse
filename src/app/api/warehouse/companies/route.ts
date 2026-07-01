import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// ── Types ──
interface CompanyRow {
  id: number;
  symbol: string;
  name: string;
  nameEn: string;
  industry: string;
  sector: string;
  companyType: string;
  isActive: boolean;
  _count: { factReports: number };
}

interface CompaniesResponse {
  companies: Array<{
    id: number;
    symbol: string;
    name: string;
    nameEn: string;
    industry: string;
    sector: string;
    companyType: string;
    isActive: boolean;
    reportCount: number;
  }>;
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ═══════════════════════════════════════════════════════════════
// GET /api/warehouse/companies — List Companies from DimCompany
// ═══════════════════════════════════════════════════════════════
export async function GET(req: NextRequest) {
  try {
    const search = req.nextUrl.searchParams.get('search')?.trim() || '';
    const page = Math.max(1, parseInt(req.nextUrl.searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '50', 10)));
    const industry = req.nextUrl.searchParams.get('industry')?.trim() || undefined;
    const isActive = req.nextUrl.searchParams.get('isActive');

    // ── Build where clause ──
    const where: Record<string, unknown> = {};

    if (search) {
      where.OR = [
        { symbol: { contains: search } },
        { name: { contains: search } },
        { nameEn: { contains: search } },
      ];
    }

    if (industry) {
      where.industry = industry;
    }

    if (isActive !== null && isActive !== undefined && isActive !== '') {
      where.isActive = isActive === 'true';
    }

    // ── Count + data in parallel ──
    const [total, companies] = await Promise.all([
      db.dimCompany.count({ where }),
      db.dimCompany.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { name: 'asc' },
        include: {
          _count: {
            select: { factReports: true },
          },
        },
      }),
    ]);

    const totalPages = Math.ceil(total / limit);

    const mapped = companies.map((c: CompanyRow) => ({
      id: c.id,
      symbol: c.symbol,
      name: c.name,
      nameEn: c.nameEn,
      industry: c.industry,
      sector: c.sector,
      companyType: c.companyType,
      isActive: c.isActive,
      reportCount: c._count.factReports,
    }));

    const response: CompaniesResponse = {
      companies: mapped,
      total,
      page,
      limit,
      totalPages,
    };

    return NextResponse.json(response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[Warehouse /companies] Error:', error);
    return NextResponse.json(
      { error: true, message: `Failed to fetch companies: ${message}` },
      { status: 500 }
    );
  }
}