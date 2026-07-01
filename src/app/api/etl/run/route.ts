import { NextRequest, NextResponse } from 'next/server';
import { createEtlEngine } from '@/lib/etl/engine';

type EtlPackageType = 'full_sync' | 'single_symbol' | 'incremental';

interface RunEtlRequest {
  symbol?: string;
  package: EtlPackageType;
}

const VALID_PACKAGES: EtlPackageType[] = ['full_sync', 'single_symbol', 'incremental'];

// ═══════════════════════════════════════════════════════════════
// POST /api/etl/run — Trigger ETL Pipeline
// ═══════════════════════════════════════════════════════════════
export async function POST(req: NextRequest) {
  try {
    let body: RunEtlRequest;
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: true, message: 'Invalid JSON body' }, { status: 400 });
    }

    const { symbol, package: packageType } = body;

    if (!packageType || !VALID_PACKAGES.includes(packageType)) {
      return NextResponse.json(
        { error: true, message: `Invalid package. Must be: ${VALID_PACKAGES.join(', ')}` },
        { status: 400 }
      );
    }

    if (packageType === 'single_symbol' && !symbol?.trim()) {
      return NextResponse.json(
        { error: true, message: 'symbol is required for single_symbol package' },
        { status: 400 }
      );
    }

    const engine = createEtlEngine();

    // Run in background — don't await
    (async () => {
      try {
        await engine.runFullPipeline(symbol, packageType);
      } catch (err) {
        console.error(`[ETL /run] Pipeline failed:`, err);
      }
    })();

    return NextResponse.json({
      executionId: 0,
      status: 'running',
      message: packageType === 'single_symbol'
        ? `ETL pipeline started for "${symbol}"`
        : `ETL "${packageType}" pipeline started`,
    }, { status: 202 });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json({ error: true, message }, { status: 500 });
  }
}