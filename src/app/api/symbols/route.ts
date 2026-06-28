import { NextRequest, NextResponse } from 'next/server';
import { searchSymbols } from '@/lib/popular-symbols';

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get('q');
  if (!q || q.length < 1) {
    return NextResponse.json([]);
  }
  const results = searchSymbols(q.trim());
  return NextResponse.json(results);
}