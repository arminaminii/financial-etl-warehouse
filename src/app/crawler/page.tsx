'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import CrawlerPage from '@/components/financial/CrawlerPage';

function CrawlerPageWrapper() {
  const searchParams = useSearchParams();
  const symbol = searchParams.get('symbol') || undefined;

  return <CrawlerPage initialSymbol={symbol} />;
}

export default function CrawlerRoute() {
  return (
    <Suspense>
      <CrawlerPageWrapper />
    </Suspense>
  );
}