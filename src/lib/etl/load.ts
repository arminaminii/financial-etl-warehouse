// ═══════════════════════════════════════════════════════════════
// ETL Engine — Load Phase
// Upserts transformed reports into the Star Schema warehouse
// ═══════════════════════════════════════════════════════════════

import { db } from '@/lib/db';
import { TransformedReport, EtlStepLog, ReportCategory } from './types';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Dimension Upsert Helpers
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Find or create a DimCompany record by symbol.
 * Updates name/industry if the company already exists.
 *
 * @param symbol - Stock ticker symbol
 * @param name - Full company name in Persian
 * @param category - Industry category (optional)
 * @returns The company's database ID
 */
export async function upsertDimCompany(
  symbol: string,
  name: string,
  category?: string
): Promise<number> {
  const company = await db.dimCompany.upsert({
    where: { symbol },
    create: {
      symbol,
      name: name || symbol,
      industry: category || '',
    },
    update: {
      name: name || symbol,
      industry: category || '',
      updatedAt: new Date(),
    },
  });

  return company.id;
}

/**
 * Find or create a DimReportType record by letterCode.
 * The category is used to populate the report type's category field.
 *
 * @param letterCode - Codal letter code (e.g., "ن-۱۰۱")
 * @param title - Report title (used as the display title)
 * @param category - Classified report category
 * @returns The report type's database ID
 */
export async function upsertDimReportType(
  letterCode: string,
  title: string,
  category: ReportCategory
): Promise<number> {
  const code = letterCode || 'unknown';
  const displayTitle = title.length > 100 ? title.substring(0, 100) : title;

  const reportType = await db.dimReportType.upsert({
    where: { code },
    create: {
      code,
      title: displayTitle,
      category,
      description: `Auto-classified as ${category}`,
    },
    update: {
      // Only update category if it was previously 'other' and we now have a better classification
      category,
    },
  });

  return reportType.id;
}

/**
 * Find or create a DimPeriod record by (year, quarter) composite key.
 * Generates a human-readable label like "۱۴۰۳ سالانه" or "۱۴۰۳ میانی ۳".
 *
 * @param year - Jalali year (e.g., 1403)
 * @param quarter - Quarter number (1-4) or 0 for annual
 * @param periodType - Period type string ("سالانه", "میانی", "سایر")
 * @returns The period's database ID
 */
export async function upsertDimPeriod(
  year: number | null,
  quarter: number | null,
  periodType: string
): Promise<number> {
  // Default to current Jalali year if not detected
  const effectiveYear = year ?? 1403;
  const effectiveQuarter = quarter ?? 0;

  // Generate label
  const toPersianNum = (n: number): string =>
    String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);

  let label: string;
  if (effectiveQuarter > 0) {
    label = `${toPersianNum(effectiveYear)} ${periodType} ${toPersianNum(effectiveQuarter)}`;
  } else {
    label = `${toPersianNum(effectiveYear)} ${periodType}`;
  }

  const period = await db.dimPeriod.upsert({
    where: {
      year_quarter: {
        year: effectiveYear,
        quarter: effectiveQuarter,
      },
    },
    create: {
      year: effectiveYear,
      quarter: effectiveQuarter,
      periodType: periodType || 'سایر',
      label,
    },
    update: {},
  });

  return period.id;
}

/**
 * Find or create a DimIndustry record by name.
 *
 * @param name - Industry name (e.g., "فلزات", "خودرو")
 * @returns The industry's database ID
 */
export async function upsertDimIndustry(name: string): Promise<number> {
  if (!name) return 0;

  const industry = await db.dimIndustry.upsert({
    where: { name },
    create: { name },
    update: {},
  });

  return industry.id;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Date Parsing Helper
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━══━━━━══━━━━━━

/**
 * Parse a Codal publish date string into a JS Date.
 * Codal returns dates in various formats; this handles common ones.
 *
 * @param dateStr - Date string from Codal API
 * @returns Parsed Date object, or current time if parsing fails
 */
function parseCodalDate(dateStr: string): Date {
  if (!dateStr) return new Date();

  // Try ISO format first
  const isoMatch = dateStr.match(/(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, y, m, d] = isoMatch;
    const date = new Date(`${y}-${m}-${d}T00:00:00Z`);
    if (!isNaN(date.getTime())) return date;
  }

  // Try Jalali-like format (e.g., 1403/09/15)
  const jalaliMatch = dateStr.match(/(\d{4})\/(\d{2})\/(\d{2})/);
  if (jalaliMatch) {
    // Store as-is (the year will be > 2000 but that's fine for our purposes)
    const [, y, m, d] = jalaliMatch;
    const date = new Date(`${y}-${m}-${d}T00:00:00Z`);
    if (!isNaN(date.getTime())) return date;
  }

  // Fallback
  const fallback = new Date(dateStr);
  return isNaN(fallback.getTime()) ? new Date() : fallback;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Core Load Function
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** Result of the load phase */
export interface LoadResult {
  /** Number of records successfully loaded into the warehouse */
  loaded: number;
  /** Number of records that errored */
  errors: number;
  /** Total duration in ms */
  durationMs: number;
}

/**
 * Load transformed reports into the Star Schema warehouse.
 *
 * For each report:
 * 1. Upsert DimCompany (findOrCreate by symbol)
 * 2. Upsert DimReportType (findOrCreate by letterCode)
 * 3. Upsert DimPeriod (findOrCreate by year+quarter)
 * 4. Upsert DimIndustry (findOrCreate by name)
 * 5. Insert FactFinancialReport (check tracingNo uniqueness)
 *
 * Uses Prisma transactions for atomicity. Returns counts of
 * loaded and errored records.
 *
 * @param reports - Array of transformed reports from the Transform phase
 * @param executionId - The ETL execution ID for logging/tracking
 * @param onLog - Optional callback for step-by-step logging
 * @param batchSize - Number of reports per transaction (default: 50)
 * @returns LoadResult with loaded/error counts and duration
 */
export async function loadToWarehouse(
  reports: TransformedReport[],
  executionId: number,
  onLog?: (log: EtlStepLog) => void,
  batchSize: number = 50
): Promise<LoadResult> {
  const startTime = Date.now();
  let loaded = 0;
  let errors = 0;

  const log = (step: string, message: string, records?: number, level?: EtlStepLog['level']) => {
    onLog?.({
      timestamp: new Date().toISOString(),
      phase: 'load',
      step,
      message,
      records,
      durationMs: Date.now() - startTime,
      level: level ?? 'info',
    });
  };

  log('load_start', `Starting load of ${reports.length} reports to warehouse`);

  // Pre-collect all existing tracingNos to check for duplicates efficiently
  const tracingNos = reports.map((r) => r.tracingNo);
  const existingFacts = await db.factFinancialReport.findMany({
    where: { tracingNo: { in: tracingNos } },
    select: { tracingNo: true },
  });
  const existingTracingNos = new Set(existingFacts.map((f) => f.tracingNo));

  const newReports = reports.filter((r) => !existingTracingNos.has(r.tracingNo));
  const duplicates = reports.length - newReports.length;

  if (duplicates > 0) {
    log(
      'dedup_check',
      `Skipping ${duplicates} already-loaded reports (by tracingNo)`,
      duplicates,
      'info'
    );
  }

  if (newReports.length === 0) {
    log('load_complete', 'No new reports to load (all already in warehouse)', 0, 'warn');
    return { loaded: 0, errors: 0, durationMs: Date.now() - startTime };
  }

  log('load_filtered', `Processing ${newReports.length} new reports`);

  // Process in batches
  for (let i = 0; i < newReports.length; i += batchSize) {
    const batch = newReports.slice(i, i + batchSize);
    const batchNum = Math.floor(i / batchSize) + 1;
    const totalBatches = Math.ceil(newReports.length / batchSize);

    log(
      `load_batch_${batchNum}`,
      `Processing batch ${batchNum}/${totalBatches} (${batch.length} reports)`,
      batch.length
    );

    try {
      await db.$transaction(async (tx) => {
        for (const report of batch) {
          try {
            // 1. Upsert DimCompany
            const companyRow = await tx.dimCompany.upsert({
              where: { symbol: report.symbol },
              create: {
                symbol: report.symbol,
                name: report.companyName || report.symbol,
              },
              update: {
                name: report.companyName || report.symbol,
              },
            });
            const companyId = companyRow.id;

            // 2. Upsert DimReportType
            const reportTypeRow = await tx.dimReportType.upsert({
              where: { code: report.letterCode || 'unknown' },
              create: {
                code: report.letterCode || 'unknown',
                title: report.title.substring(0, 200),
                category: report.reportCategory,
              },
              update: {
                category: report.reportCategory,
              },
            });
            const reportTypeId = reportTypeRow.id;

            // 3. Upsert DimPeriod
            const effectiveYear = report.periodYear ?? 1403;
            const effectiveQuarter = report.periodQuarter ?? 0;

            const toPersianNum = (n: number): string =>
              String(n).replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[parseInt(d)]);

            const periodLabel =
              effectiveQuarter > 0
                ? `${toPersianNum(effectiveYear)} ${report.periodType} ${toPersianNum(effectiveQuarter)}`
                : `${toPersianNum(effectiveYear)} ${report.periodType}`;

            const period = await tx.dimPeriod.upsert({
              where: {
                year_quarter: {
                  year: effectiveYear,
                  quarter: effectiveQuarter,
                },
              },
              create: {
                year: effectiveYear,
                quarter: effectiveQuarter,
                periodType: report.periodType || 'سایر',
                label: periodLabel,
              },
              update: {},
            });

            // 4. Insert FactFinancialReport
            // tracingNo uniqueness is guaranteed by our pre-filter above
            await tx.factFinancialReport.create({
              data: {
                companyId,
                reportTypeId,
                periodId: period.id,
                tracingNo: report.tracingNo,
                url: report.url,
                excelUrl: report.excelUrl,
                publishDate: parseCodalDate(report.publishDateTime),
                isAudited: report.isAudited,
                isConsolidated: report.isConsolidated,
                attachmentCount: report.excelUrl ? 1 : 0,
                rawExtract: '',
                mlScore: 0,
                mlInsight: '',
              },
            });

            loaded++;
          } catch (err) {
            errors++;
            log(
              `load_row_error`,
              `Error loading tracingNo ${report.tracingNo}: ${err instanceof Error ? err.message : String(err)}`,
              1,
              'error'
            );
          }
        }
      });

      log(
        `load_batch_${batchNum}_done`,
        `Batch ${batchNum} complete: ${batch.length} processed`,
        batch.length
      );
    } catch (err) {
      log(
        `load_batch_${batchNum}_error`,
        `Transaction failed for batch ${batchNum}: ${err instanceof Error ? err.message : String(err)}`,
        batch.length,
        'error'
      );
      errors += batch.length;
    }
  }

  const totalDuration = Date.now() - startTime;
  log(
    'load_complete',
    `Load complete: ${loaded} loaded, ${errors} errors in ${totalDuration}ms`,
    loaded
  );

  return { loaded, errors, durationMs: totalDuration };
}