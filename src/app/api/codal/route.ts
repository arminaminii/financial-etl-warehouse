import { NextRequest, NextResponse } from 'next/server';
import { fetchFinancialData } from '@/lib/codal/client';

export async function GET(request: NextRequest) {
  const symbol = request.nextUrl.searchParams.get('symbol');

  if (!symbol) {
    return NextResponse.json(
      { error: true, message: 'نماد یا نام شرکت را وارد کنید' },
      { status: 400 }
    );
  }

  const trimmedSymbol = symbol.trim();

  if (!trimmedSymbol || trimmedSymbol.length < 1) {
    return NextResponse.json(
      { error: true, message: 'نماد نامعتبر است' },
      { status: 400 }
    );
  }

  try {
    console.log(`[API /codal] Fetching REAL data for: ${trimmedSymbol}`);
    const data = await fetchFinancialData(trimmedSymbol);
    return NextResponse.json(data);
  } catch (error) {
    console.error('[API /codal] Error:', error);
    const errorMessage = error instanceof Error ? error.message : 'خطای نامشخص';

    // Distinguish between "not found" and "server error"
    const isClientError = errorMessage.includes('یافت نشد') || errorMessage.includes('استخراج نشد');
    const status = isClientError ? 404 : 500;

    return NextResponse.json(
      { error: true, message: errorMessage },
      { status }
    );
  }
}