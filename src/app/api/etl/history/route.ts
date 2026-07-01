import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// ── Types ──
interface HistoryItem {
  id: number;
  'package.name': string;
  status: string;
  recordsExtracted: number;
  recordsTransformed: number;
  recordsLoaded: number;
  durationMs: number;
  startedAt: string;
}

interface HistoryResponse {
  executions: HistoryItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// ═══════════════════════════════════════════════════════════════
// GET /api/etl/history — Paginated ETL Execution History
// ═══════════════════════════════════════════════════════════════
export async function GET(req: NextRequest) {
  try {
    const page = Math.max(1, parseInt(req.nextUrl.searchParams.get('page') || '1', 10));
    const limit = Math.min(100, Math.max(1, parseInt(req.nextUrl.searchParams.get('limit') || '20', 10)));
    const status = req.nextUrl.searchParams.get('status') || undefined;

    // ── Build where clause ──
    const where: Record<string, unknown> = {};
    if (status) {
      where.status = status;
    }

    // ── Count + data in parallel ──
    const [total, executions] = await Promise.all([
      db.etlExecution.count({ where }),
      db.etlExecution.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { id: 'desc' },
        select: {
          id: true,
          status: true,
          recordsExtracted: true,
          recordsTransformed: true,
          recordsLoaded: true,
          durationMs: true,
          startedAt: true,
          package: {
            select: { name: true },
          },
        },
      }),
    ]);

    const totalPages = Math.ceil(total / limit);

    const items: HistoryItem[] = executions.map((exec) => ({
      id: exec.id,
      'package.name': exec.package.name,
      status: exec.status,
      recordsExtracted: exec.recordsExtracted,
      recordsTransformed: exec.recordsTransformed,
      recordsLoaded: exec.recordsLoaded,
      durationMs: exec.durationMs,
      startedAt: exec.startedAt instanceof Date ? exec.startedAt.toISOString() : String(exec.startedAt),
    }));

    const response: HistoryResponse = {
      executions: items,
      total,
      page,
      limit,
      totalPages,
    };

    return NextResponse.json(response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[ETL /history] Error:', error);
    return NextResponse.json(
      { error: true, message: `Failed to fetch ETL history: ${message}` },
      { status: 500 }
    );
  }
}