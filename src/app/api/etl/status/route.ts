import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';

// ── Types ──
interface EtlExecutionRow {
  id: number;
  packageId: number;
  status: string;
  phase: string;
  currentStep: string;
  recordsExtracted: number;
  recordsTransformed: number;
  recordsLoaded: number;
  recordsError: number;
  durationMs: number;
  errorMessage: string;
  startedAt: string;
  finishedAt: string | null;
  companyId: number | null;
  package: { id: number; name: string; description: string };
  company: { id: number; symbol: string; name: string } | null;
}

interface StatusResponse {
  execution: EtlExecutionRow | null;
  recentHistory: EtlExecutionRow[];
}

// ── Serialize helper (converts Date to ISO string) ──
function serializeExecution(exec: any): EtlExecutionRow {
  return {
    id: exec.id,
    packageId: exec.packageId,
    status: exec.status,
    phase: exec.phase,
    currentStep: exec.currentStep,
    recordsExtracted: exec.recordsExtracted,
    recordsTransformed: exec.recordsTransformed,
    recordsLoaded: exec.recordsLoaded,
    recordsError: exec.recordsError,
    durationMs: exec.durationMs,
    errorMessage: exec.errorMessage,
    startedAt: exec.startedAt instanceof Date ? exec.startedAt.toISOString() : exec.startedAt,
    finishedAt: exec.finishedAt instanceof Date ? (exec.finishedAt?.toISOString() ?? null) : (exec.finishedAt ?? null),
    companyId: exec.companyId,
    package: {
      id: exec.package.id,
      name: exec.package.name,
      description: exec.package.description,
    },
    company: exec.company ? {
      id: exec.company.id,
      symbol: exec.company.symbol,
      name: exec.company.name,
    } : null,
  };
}

// ═══════════════════════════════════════════════════════════════
// GET /api/etl/status — Check ETL Status
// ═══════════════════════════════════════════════════════════════
export async function GET(req: NextRequest) {
  try {
    const executionId = req.nextUrl.searchParams.get('executionId');

    if (executionId) {
      // ── Specific execution status ──
      const id = parseInt(executionId, 10);
      if (isNaN(id)) {
        return NextResponse.json(
          { error: true, message: 'executionId must be a valid integer' },
          { status: 400 }
        );
      }

      const execution = await db.etlExecution.findUnique({
        where: { id },
        include: {
          package: { select: { id: true, name: true, description: true } },
          company: { select: { id: true, symbol: true, name: true } },
        },
      });

      if (!execution) {
        return NextResponse.json(
          { error: true, message: `Execution #${id} not found` },
          { status: 404 }
        );
      }

      // Also get 5 most recent executions for context
      const recentHistory = await db.etlExecution.findMany({
        take: 5,
        orderBy: { id: 'desc' },
        include: {
          package: { select: { id: true, name: true, description: true } },
          company: { select: { id: true, symbol: true, name: true } },
        },
      });

      const response: StatusResponse = {
        execution: serializeExecution(execution),
        recentHistory: recentHistory.map(serializeExecution),
      };

      return NextResponse.json(response);
    }

    // ── Latest execution status + recent history ──
    const [latestExecution, recentHistory] = await Promise.all([
      db.etlExecution.findFirst({
        orderBy: { id: 'desc' },
        include: {
          package: { select: { id: true, name: true, description: true } },
          company: { select: { id: true, symbol: true, name: true } },
        },
      }),
      db.etlExecution.findMany({
        take: 10,
        orderBy: { id: 'desc' },
        include: {
          package: { select: { id: true, name: true, description: true } },
          company: { select: { id: true, symbol: true, name: true } },
        },
      }),
    ]);

    const response: StatusResponse = {
      execution: latestExecution ? serializeExecution(latestExecution) : null,
      recentHistory: recentHistory.map(serializeExecution),
    };

    return NextResponse.json(response);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    console.error('[ETL /status] Error:', error);
    return NextResponse.json(
      { error: true, message: `Failed to fetch ETL status: ${message}` },
      { status: 500 }
    );
  }
}