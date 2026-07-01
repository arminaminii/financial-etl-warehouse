// ═══════════════════════════════════════════════════════════════
// ETL Engine — Transform Phase
// Classifies raw Codal reports and enriches with metadata
// ═══════════════════════════════════════════════════════════════

import { db } from '@/lib/db';
import {
  CodalRawReport,
  TransformedReport,
  ReportCategory,
  EtlStepLog,
} from './types';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Classification Rules
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Classify a report into a canonical ReportCategory based on its title.
 * Rules are evaluated in priority order (first match wins).
 *
 * @param title - The report title from Codal
 * @returns The classified ReportCategory
 */
export function classifyReportCategory(title: string): ReportCategory {
  // Order matters — more specific patterns first
  if (title.includes('صورت مالی') || title.includes('صورت\u200cهای مالی')) {
    return 'financial_statements';
  }
  if (title.includes('سود و زیان')) {
    return 'profit_loss';
  }
  if (title.includes('ترازنامه')) {
    return 'balance_sheet';
  }
  if (title.includes('جریان وجوه نقد')) {
    return 'cash_flow';
  }
  if (title.includes('تغییرات حقوق صاحبان') || title.includes('تغییرات سرمایه')) {
    return 'equity_changes';
  }
  if (title.includes('تفسیری')) {
    return 'interpretive_report';
  }
  return 'other';
}

/**
 * Determine the period type from a report title.
 *
 * @param title - The report title from Codal
 * @returns "سالانه" | "میانی" | "سایر"
 */
export function extractPeriodType(title: string): string {
  if (title.includes('سالانه')) return 'سالانه';
  if (title.includes('میانه') || title.includes('میانی')) return 'میانی';
  return 'سایر';
}

/**
 * Extract the Jalali year from a report title.
 * Matches 4-digit numbers starting with 13 or 14 (e.g., 1403, 1404, 1399).
 *
 * @param title - The report title from Codal
 * @returns The Jalali year as a number, or null if not found
 */
export function extractJalaliYear(title: string): number | null {
  // Match 4-digit Jalali year: starts with 13 or 14
  const match = title.match(/(1[34]\d{2})/);
  if (!match) return null;
  const year = parseInt(match[1], 10);
  // Sanity check: Jalali years should be between 1380 and 1410
  if (year >= 1380 && year <= 1420) return year;
  return null;
}

/**
 * Extract the quarter number from a report title.
 * Looks for Persian quarter patterns: سهماهه, ۳ ماهه, فصل ۱/۲/۳/۴, etc.
 *
 * @param title - The report title from Codal
 * @returns Quarter number (1-4), or null if not a quarterly report
 */
export function extractQuarter(title: string): number | null {
  // Pattern: "سهماهه اول/دوم/سوم/چهارم"
  const quarterWordMap: Record<string, number> = {
    'اول': 1,
    'دوم': 2,
    'سوم': 3,
    'چهارم': 4,
    'اولین': 1,
    'دومین': 2,
    'سومین': 3,
    'چهارمین': 4,
  };

  // Check for explicit "سهماهه" + ordinal word
  for (const [word, q] of Object.entries(quarterWordMap)) {
    if (title.includes(`سهماهه ${word}`)) return q;
  }

  // Check for "۳ ماهه" patterns with Persian digits or number
  if (title.includes('سهماهه') || title.includes('۳ ماهه') || title.includes('3 ماهه')) {
    // Try to find explicit quarter number after the pattern
    const qMatch = title.match(/(?:سهماهه|۳ ماهه|3 ماهه)\s*([۱۲۳۴1234])/);
    if (qMatch) {
      const digit = qMatch[1].replace(/[۱۲۳۴]/, (m) =>
        String('۱۲۳۴'.indexOf(m) + 1)
      );
      const q = parseInt(digit, 10);
      if (q >= 1 && q <= 4) return q;
    }
    // If "سهماهه" present but no explicit quarter, try ordinal
    for (const [word, q] of Object.entries(quarterWordMap)) {
      if (title.includes(word)) return q;
    }
  }

  // Check for "فصل" + number
  const faslMatch = title.match(/فصل\s*([۱۲۳۴1234])/);
  if (faslMatch) {
    const digit = faslMatch[1].replace(/[۱۲۳۴]/, (m) =>
      String('۱۲۳۴'.indexOf(m) + 1)
    );
    const q = parseInt(digit, 10);
    if (q >= 1 && q <= 4) return q;
  }

  return null;
}

/**
 * Detect whether a report is audited based on its title.
 *
 * @param title - The report title from Codal
 * @returns true if the title indicates the report is audited
 */
export function detectAudited(title: string): boolean {
  return (
    title.includes('حسابرسی شده') ||
    title.includes('حسابرسي شده') ||
    title.includes('حسابرسى شده') ||
    title.toLowerCase().includes('audit') ||
    title.includes('بازرس')
  );
}

/**
 * Detect whether a report is consolidated (تلفیقی) based on its title.
 *
 * @param title - The report title from Codal
 * @returns true if the title indicates the report is consolidated
 */
export function detectConsolidated(title: string): boolean {
  return title.includes('تلفیقی') || title.includes('تلفيقي');
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Core Transform Function
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Transform an array of raw Codal reports into enriched TransformedReports.
 * Each report is classified, enriched with period metadata, and flagged.
 *
 * @param reports - Array of raw Codal reports from the Extract phase
 * @param onLog - Optional callback for step-by-step logging
 * @returns Array of transformed reports ready for the Load phase
 */
export async function transformReports(
  reports: CodalRawReport[],
  onLog?: (log: EtlStepLog) => void
): Promise<TransformedReport[]> {
  const startTime = Date.now();
  const transformed: TransformedReport[] = [];

  // Category distribution counter for logging
  const categoryCounts: Record<string, number> = {};

  const log = (step: string, message: string, records?: number, level?: EtlStepLog['level']) => {
    onLog?.({
      timestamp: new Date().toISOString(),
      phase: 'transform',
      step,
      message,
      records,
      durationMs: Date.now() - startTime,
      level: level ?? 'info',
    });
  };

  log('transform_start', `Starting transformation of ${reports.length} reports`);

  for (const report of reports) {
    const title = report.title;

    const reportCategory = classifyReportCategory(title);
    const periodType = extractPeriodType(title);
    const periodYear = extractJalaliYear(title);
    const periodQuarter = extractQuarter(title);
    const isAudited = detectAudited(title);
    const isConsolidated = detectConsolidated(title);

    // Track category distribution
    categoryCounts[reportCategory] = (categoryCounts[reportCategory] || 0) + 1;

    transformed.push({
      ...report,
      reportCategory,
      periodType,
      periodYear,
      periodQuarter,
      isAudited,
      isConsolidated,
    });
  }

  // Log category distribution
  const categorySummary = Object.entries(categoryCounts)
    .sort(([, a], [, b]) => b - a)
    .map(([cat, count]) => `${cat}: ${count}`)
    .join(', ');
  log('classify_reports', `Category distribution: ${categorySummary}`, transformed.length);

  // Log period type distribution
  const periodCounts: Record<string, number> = {};
  for (const r of transformed) {
    periodCounts[r.periodType] = (periodCounts[r.periodType] || 0) + 1;
  }
  const periodSummary = Object.entries(periodCounts)
    .map(([pt, count]) => `${pt}: ${count}`)
    .join(', ');
  log('extract_periods', `Period distribution: ${periodSummary}`);

  // Log year distribution
  const yearCounts: Record<string, number> = {};
  for (const r of transformed) {
    const key = r.periodYear ? String(r.periodYear) : 'unknown';
    yearCounts[key] = (yearCounts[key] || 0) + 1;
  }
  const yearSummary = Object.entries(yearCounts)
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([y, count]) => `${y}: ${count}`)
    .join(', ');
  log('extract_years', `Year distribution: ${yearSummary}`);

  log(
    'transform_complete',
    `Transformation complete: ${transformed.length} reports in ${Date.now() - startTime}ms`,
    transformed.length
  );

  return transformed;
}

/**
 * Transform reports from the StagingRaw table (database-backed transform).
 * Reads unprocessed staging records, applies transformation, and marks them processed.
 *
 * @param pipelineId - The ETL package ID to filter staging records
 * @param onLog - Optional callback for step-by-step logging
 * @returns Array of transformed reports
 */
export async function transformStagedReports(
  pipelineId: number,
  onLog?: (log: EtlStepLog) => void
): Promise<TransformedReport[]> {
  const startTime = Date.now();

  const log = (step: string, message: string, records?: number, level?: EtlStepLog['level']) => {
    onLog?.({
      timestamp: new Date().toISOString(),
      phase: 'transform',
      step,
      message,
      records,
      durationMs: Date.now() - startTime,
      level: level ?? 'info',
    });
  };

  // Fetch all unprocessed staging records for this pipeline
  const stagingRecords = await db.stagingRaw.findMany({
    where: {
      pipelineId,
      isProcessed: false,
    },
    orderBy: { id: 'asc' },
  });

  if (stagingRecords.length === 0) {
    log('transform_staged', 'No unprocessed staging records found', 0, 'warn');
    return [];
  }

  log('transform_staged', `Found ${stagingRecords.length} unprocessed staging records`);

  // Convert StagingRaw → CodalRawReport
  const rawReports: CodalRawReport[] = stagingRecords.map((r) => ({
    symbol: r.symbol,
    companyName: r.companyName,
    title: r.title,
    letterCode: r.letterCode,
    tracingNo: r.tracingNo,
    url: r.url,
    excelUrl: r.excelUrl,
    publishDateTime: r.publishDateTime,
    rawContent: r.rawContent,
  }));

  // Apply transformation
  const transformed = await transformReports(rawReports, onLog);

  // Mark staging records as processed
  const stagingIds = stagingRecords.map((r) => r.id);
  await db.stagingRaw.updateMany({
    where: { id: { in: stagingIds } },
    data: {
      isProcessed: true,
      processedAt: new Date(),
    },
  });

  log(
    'transform_staged_complete',
    `Marked ${stagingIds.length} staging records as processed`,
    stagingIds.length
  );

  return transformed;
}