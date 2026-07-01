// ═══════════════════════════════════════════════════════════════
// ETL Engine — SSIS-like Control Flow Orchestrator
// Manages Extract → Transform → Load pipeline execution
// ═══════════════════════════════════════════════════════════════

import { db } from '@/lib/db';
import {
  EtlStatus,
  EtlPhase,
  EtlStepLog,
  EtlConfig,
  PhaseResult,
  PipelineResult,
  EtlPackageType,
  TransformedReport,
  CodalRawReport,
} from './types';
import { fetchCodalReports, fetchAllCompanySymbols, stageRawReports } from './extract';
import { transformReports, transformStagedReports } from './transform';
import { loadToWarehouse } from './load';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Package Registry — SSIS Package Definitions
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━══━━━━━━━━━━━━━━━━━━━━

/** Predefined ETL package configurations */
const PACKAGE_DEFINITIONS: Record<
  EtlPackageType,
  { name: string; description: string }
> = {
  full_sync: {
    name: 'full_sync',
    description: 'Full sync: Extract all symbols → Transform → Load',
  },
  single_symbol: {
    name: 'single_symbol',
    description: 'Single symbol: Extract one symbol → Transform → Load',
  },
  incremental: {
    name: 'incremental',
    description: 'Incremental: Only fetch new reports since last successful run',
  },
};

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━══━━━━━━━━━━━━━━━━━━━━━━
// Logging Helpers
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Append a step log entry to an in-memory array.
 */
function appendLog(logs: EtlStepLog[], log: EtlStepLog): void {
  logs.push(log);
}

/**
 * Persist the current log array to the EtlExecution record in the database.
 */
async function persistLogs(executionId: number, logs: EtlStepLog[]): Promise<void> {
  await db.etlExecution.update({
    where: { id: executionId },
    data: {
      log: JSON.stringify(logs, null, 0), // Compact JSON to save space
    },
  });
}

/**
 * Update the status and current phase of an ETL execution.
 */
async function updateExecutionStatus(
  executionId: number,
  status: EtlStatus,
  phase?: EtlPhase,
  step?: string
): Promise<void> {
  await db.etlExecution.update({
    where: { id: executionId },
    data: {
      status,
      phase: phase ?? '',
      currentStep: step ?? '',
    },
  });
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// EtlEngine Class — SSIS Control Flow
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━══━━━━━━━━━━━━

/**
 * Main ETL Engine implementing SSIS-like Control Flow.
 *
 * Supports three package types:
 * - `full_sync`: Extract all symbols → Transform → Load
 * - `single_symbol`: Extract one symbol → Transform → Load
 * - `incremental`: Only fetch new reports since last run
 *
 * Each phase (Extract, Transform, Load) creates/updates an EtlExecution record,
 * logs each step, and handles errors gracefully. Partial success is supported
 * via the 'partial' status.
 */
export class EtlEngine {
  private config: EtlConfig;

  constructor(config?: Partial<EtlConfig>) {
    this.config = {
      extractConfig: {
        maxPages: 50,
        pageSize: 100,
        useProxy: false,
        ...config?.extractConfig,
      },
      transformConfig: {
        skipProcessed: true,
        ...config?.transformConfig,
      },
      loadConfig: {
        batchSize: 50,
        failFast: false,
        upsertFacts: true,
        ...config?.loadConfig,
      },
    };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Full Pipeline Execution
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Run the complete ETL pipeline: Extract → Transform → Load.
   *
   * @param symbol - Optional single symbol. If omitted, runs for all known symbols.
   * @param packageType - Which SSIS package to execute (default: 'single_symbol' if symbol provided, 'full_sync' otherwise)
   * @returns PipelineResult with phase-level details
   */
  async runFullPipeline(
    symbol?: string,
    packageType?: EtlPackageType
  ): Promise<PipelineResult> {
    const effectivePackageType = packageType ?? (symbol ? 'single_symbol' : 'full_sync');
    const pipelineStart = Date.now();

    // 1. Ensure the EtlPackage record exists
    const pkgDef = PACKAGE_DEFINITIONS[effectivePackageType];
    const pkg = await db.etlPackage.upsert({
      where: { name: pkgDef.name },
      create: {
        name: pkgDef.name,
        description: pkgDef.description,
      },
      update: {},
    });

    // 2. Create EtlExecution record
    const execution = await db.etlExecution.create({
      data: {
        packageId: pkg.id,
        status: 'running',
        phase: 'extract',
        currentStep: 'initializing',
        companyId: symbol ? await this.resolveCompanyId(symbol) : null,
      },
    });

    const executionId = execution.id;
    const logs: EtlStepLog[] = [];

    appendLog(logs, {
      timestamp: new Date().toISOString(),
      phase: 'extract',
      step: 'pipeline_start',
      message: `Pipeline "${pkgDef.name}" started for ${symbol ?? 'all symbols'}`,
      level: 'info',
    });
    await persistLogs(executionId, logs);

    try {
      // ─── EXTRACT PHASE ───
      const extractResult = await this.runExtractPhase(executionId, symbol, logs);
      await db.etlExecution.update({
        where: { id: executionId },
        data: {
          recordsExtracted: extractResult.recordsProcessed,
          recordsError: extractResult.recordsError,
        },
      });

      // If extract found nothing, mark as success (no-op is fine)
      if (extractResult.recordsProcessed === 0) {
        await this.finalizeExecution(executionId, 'success', logs, pipelineStart, {
          extract: extractResult,
          transform: { recordsProcessed: 0, recordsError: 0, durationMs: 0, logs: [] },
          load: { recordsProcessed: 0, recordsError: 0, durationMs: 0, logs: [] },
        });
        return {
          executionId,
          status: 'success',
          extract: extractResult,
          transform: { recordsProcessed: 0, recordsError: 0, durationMs: 0, logs: [] },
          load: { recordsProcessed: 0, recordsError: 0, durationMs: 0, logs: [] },
          totalDurationMs: Date.now() - pipelineStart,
        };
      }

      // ─── TRANSFORM PHASE ───
      const transformResult = await this.runTransformPhase(executionId, logs);
      await db.etlExecution.update({
        where: { id: executionId },
        data: {
          recordsTransformed: transformResult.recordsProcessed,
        },
      });

      if (transformResult.recordsProcessed === 0) {
        await this.finalizeExecution(executionId, 'partial', logs, pipelineStart, {
          extract: extractResult,
          transform: transformResult,
          load: { recordsProcessed: 0, recordsError: 0, durationMs: 0, logs: [] },
        });
        return {
          executionId,
          status: 'partial',
          extract: extractResult,
          transform: transformResult,
          load: { recordsProcessed: 0, recordsError: 0, durationMs: 0, logs: [] },
          totalDurationMs: Date.now() - pipelineStart,
        };
      }

      // ─── LOAD PHASE ───
      const loadResult = await this.runLoadPhase(executionId, logs);
      await db.etlExecution.update({
        where: { id: executionId },
        data: {
          recordsLoaded: loadResult.recordsProcessed,
          recordsError: loadResult.recordsError,
        },
      });

      // Determine final status
      const totalErrors =
        extractResult.recordsError + transformResult.recordsError + loadResult.recordsError;
      const finalStatus: EtlStatus =
        totalErrors === 0 ? 'success' : loadResult.recordsProcessed > 0 ? 'partial' : 'failed';

      await this.finalizeExecution(executionId, finalStatus, logs, pipelineStart, {
        extract: extractResult,
        transform: transformResult,
        load: loadResult,
      });

      return {
        executionId,
        status: finalStatus,
        extract: extractResult,
        transform: transformResult,
        load: loadResult,
        totalDurationMs: Date.now() - pipelineStart,
      };
    } catch (err) {
      // Unhandled pipeline error
      appendLog(logs, {
        timestamp: new Date().toISOString(),
        phase: 'extract',
        step: 'pipeline_error',
        message: `Pipeline failed: ${err instanceof Error ? err.message : String(err)}`,
        level: 'error',
      });

      await db.etlExecution.update({
        where: { id: executionId },
        data: {
          status: 'failed',
          errorMessage: err instanceof Error ? err.message : String(err),
          log: JSON.stringify(logs),
          finishedAt: new Date(),
          durationMs: Date.now() - pipelineStart,
        },
      });

      throw err;
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Individual Phase Execution
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Run only the Extract phase: fetch from Codal and stage raw data.
   *
   * @param executionId - ETL execution ID
   * @param symbol - Optional symbol to extract
   * @param externalLogs - External log array to append to
   * @returns PhaseResult for the extract phase
   */
  async runExtractPhase(
    executionId: number,
    symbol?: string,
    externalLogs?: EtlStepLog[]
  ): Promise<PhaseResult> {
    const startTime = Date.now();
    const logs = externalLogs ?? [];
    let recordsProcessed = 0;
    let recordsError = 0;

    await updateExecutionStatus(executionId, 'running', 'extract', 'fetching_reports');

    const log = (step: string, message: string, records?: number, level?: EtlStepLog['level']) => {
      const entry: EtlStepLog = {
        timestamp: new Date().toISOString(),
        phase: 'extract',
        step,
        message,
        records,
        durationMs: Date.now() - startTime,
        level: level ?? 'info',
      };
      appendLog(logs, entry);
    };

    // Adapter: sub-functions expect (log: EtlStepLog) => void
    const onLog = (entry: EtlStepLog) => appendLog(logs, entry);

    try {
      let allReports: CodalRawReport[] = [];

      if (symbol) {
        // Single symbol extraction
        log('extract_single', `Extracting reports for symbol: ${symbol}`);
        const reports = await fetchCodalReports(symbol, this.config.extractConfig.maxPages, onLog);
        allReports = reports;
      } else {
        // All symbols extraction
        log('extract_all', 'Fetching company symbol list');
        const symbols = await fetchAllCompanySymbols();
        log('extract_all', `Found ${symbols.length} symbols to process`, symbols.length);

        for (let i = 0; i < symbols.length; i++) {
          const sym = symbols[i];
          log(
            `extract_symbol_${i + 1}`,
            `Extracting ${sym.symbol} (${i + 1}/${symbols.length})`
          );

          try {
            const reports = await fetchCodalReports(
              sym.symbol,
              this.config.extractConfig.maxPages,
              onLog
            );
            allReports.push(...reports);
          } catch (err) {
            recordsError++;
            log(
              `extract_symbol_${i + 1}_error`,
              `Failed to extract ${sym.symbol}: ${err instanceof Error ? err.message : String(err)}`,
              0,
              'error'
            );
          }
        }
      }

      recordsProcessed = allReports.length;

      // Stage to database
      if (allReports.length > 0) {
        const execution = await db.etlExecution.findUnique({
          where: { id: executionId },
          select: { packageId: true },
        });

        if (execution) {
          log('staging', `Staging ${allReports.length} raw reports to StagingRaw table`);
          const staged = await stageRawReports(allReports, execution.packageId);
          log('staging_complete', `Staged ${staged} records`, staged);
        }
      }

      log(
        'extract_phase_complete',
        `Extract phase complete: ${recordsProcessed} records (${recordsError} errors) in ${Date.now() - startTime}ms`,
        recordsProcessed
      );

      await persistLogs(executionId, logs);
      return { recordsProcessed, recordsError, durationMs: Date.now() - startTime, logs: [] };
    } catch (err) {
      log(
        'extract_phase_error',
        `Extract phase failed: ${err instanceof Error ? err.message : String(err)}`,
        0,
        'error'
      );
      await persistLogs(executionId, logs);
      return { recordsProcessed: 0, recordsError: 1, durationMs: Date.now() - startTime, logs: [] };
    }
  }

  /**
   * Run only the Transform phase: classify and enrich staged raw data.
   *
   * @param executionId - ETL execution ID
   * @param externalLogs - External log array to append to
   * @returns PhaseResult for the transform phase
   */
  async runTransformPhase(
    executionId: number,
    externalLogs?: EtlStepLog[]
  ): Promise<PhaseResult> {
    const startTime = Date.now();
    const logs = externalLogs ?? [];

    await updateExecutionStatus(executionId, 'running', 'transform', 'classifying_reports');

    const log = (step: string, message: string, records?: number, level?: EtlStepLog['level']) => {
      const entry: EtlStepLog = {
        timestamp: new Date().toISOString(),
        phase: 'transform',
        step,
        message,
        records,
        durationMs: Date.now() - startTime,
        level: level ?? 'info',
      };
      appendLog(logs, entry);
    };

    // Adapter: sub-functions expect (log: EtlStepLog) => void
    const onLog = (entry: EtlStepLog) => appendLog(logs, entry);

    try {
      // Get pipeline ID from execution
      const execution = await db.etlExecution.findUnique({
        where: { id: executionId },
        select: { packageId: true },
      });

      if (!execution) {
        log('transform_error', `Execution ${executionId} not found`, 0, 'error');
        return { recordsProcessed: 0, recordsError: 1, durationMs: Date.now() - startTime, logs: [] };
      }

      // Transform from staging
      const transformed = await transformStagedReports(execution.packageId, onLog);

      log(
        'transform_phase_complete',
        `Transform phase complete: ${transformed.length} reports in ${Date.now() - startTime}ms`,
        transformed.length
      );

      await persistLogs(executionId, logs);
      return { recordsProcessed: transformed.length, recordsError: 0, durationMs: Date.now() - startTime, logs: [] };
    } catch (err) {
      log(
        'transform_phase_error',
        `Transform phase failed: ${err instanceof Error ? err.message : String(err)}`,
        0,
        'error'
      );
      await persistLogs(executionId, logs);
      return { recordsProcessed: 0, recordsError: 1, durationMs: Date.now() - startTime, logs: [] };
    }
  }

  /**
   * Run only the Load phase: upsert transformed data into the warehouse.
   *
   * @param executionId - ETL execution ID
   * @param externalLogs - External log array to append to
   * @returns PhaseResult for the load phase
   */
  async runLoadPhase(
    executionId: number,
    externalLogs?: EtlStepLog[]
  ): Promise<PhaseResult> {
    const startTime = Date.now();
    const logs = externalLogs ?? [];

    await updateExecutionStatus(executionId, 'running', 'load', 'loading_warehouse');

    const log = (step: string, message: string, records?: number, level?: EtlStepLog['level']) => {
      const entry: EtlStepLog = {
        timestamp: new Date().toISOString(),
        phase: 'load',
        step,
        message,
        records,
        durationMs: Date.now() - startTime,
        level: level ?? 'info',
      };
      appendLog(logs, entry);
    };

    // Adapter: sub-functions expect (log: EtlStepLog) => void
    const onLog = (entry: EtlStepLog) => appendLog(logs, entry);

    try {
      // Get pipeline ID from execution
      const execution = await db.etlExecution.findUnique({
        where: { id: executionId },
        select: { packageId: true },
      });

      if (!execution) {
        log('load_error', `Execution ${executionId} not found`, 0, 'error');
        return { recordsProcessed: 0, recordsError: 1, durationMs: Date.now() - startTime, logs: [] };
      }

      // Re-transform staging records (they're already marked processed, so we need raw data)
      // Instead, read from staging and transform in-memory
      const stagingRecords = await db.stagingRaw.findMany({
        where: {
          pipelineId: execution.packageId,
          isProcessed: true,
        },
        orderBy: { id: 'asc' },
      });

      if (stagingRecords.length === 0) {
        log('load_empty', 'No processed staging records found to load', 0, 'warn');
        return { recordsProcessed: 0, recordsError: 0, durationMs: Date.now() - startTime, logs: [] };
      }

      // Import transform functions inline (to avoid re-processing staging marks)
      const { transformReports } = await import('./transform');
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

      const transformed: TransformedReport[] = await transformReports(rawReports, onLog);

      // Load to warehouse
      const result = await loadToWarehouse(
        transformed,
        executionId,
        onLog,
        this.config.loadConfig.batchSize
      );

      log(
        'load_phase_complete',
        `Load phase complete: ${result.loaded} loaded, ${result.errors} errors in ${result.durationMs}ms`,
        result.loaded
      );

      await persistLogs(executionId, logs);
      return {
        recordsProcessed: result.loaded,
        recordsError: result.errors,
        durationMs: Date.now() - startTime,
        logs: [],
      };
    } catch (err) {
      log(
        'load_phase_error',
        `Load phase failed: ${err instanceof Error ? err.message : String(err)}`,
        0,
        'error'
      );
      await persistLogs(executionId, logs);
      return { recordsProcessed: 0, recordsError: 1, durationMs: Date.now() - startTime, logs: [] };
    }
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Status & History Queries
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Get the current status and details of an ETL execution.
   *
   * @param executionId - The ETL execution ID
   * @returns Full EtlExecution record with parsed logs, or null
   */
  async getStatus(executionId: number) {
    const execution = await db.etlExecution.findUnique({
      where: { id: executionId },
      include: {
        package: true,
        company: {
          select: { symbol: true, name: true },
        },
      },
    });

    if (!execution) return null;

    // Parse the JSON log array
    let parsedLogs: EtlStepLog[] = [];
    try {
      parsedLogs = JSON.parse(execution.log || '[]');
    } catch {
      parsedLogs = [];
    }

    return {
      ...execution,
      parsedLogs,
    };
  }

  /**
   * Get the full ETL execution history, most recent first.
   *
   * @param limit - Maximum records to return (default: 50)
   * @returns Array of ETL execution records with package info
   */
  async getHistory(limit: number = 50) {
    return db.etlExecution.findMany({
      take: limit,
      orderBy: { id: 'desc' },
      include: {
        package: {
          select: { name: true, description: true },
        },
        company: {
          select: { symbol: true, name: true },
        },
      },
    });
  }

  /**
   * Get the most recent successful execution for a given package.
   * Used for incremental sync to determine the "since" point.
   *
   * @param packageType - The package type to query
   * @returns The most recent successful EtlExecution, or null
   */
  async getLastSuccessfulRun(packageType: EtlPackageType) {
    const pkgDef = PACKAGE_DEFINITIONS[packageType];

    return db.etlExecution.findFirst({
      where: {
        package: { name: pkgDef.name },
        status: 'success',
      },
      orderBy: { id: 'desc' },
    });
  }

  /**
   * Get warehouse statistics: counts of dimension and fact records.
   *
   * @returns Object with counts for each table
   */
  async getWarehouseStats() {
    const [
      companies,
      reportTypes,
      periods,
      industries,
      facts,
      staging,
      executions,
    ] = await Promise.all([
      db.dimCompany.count(),
      db.dimReportType.count(),
      db.dimPeriod.count(),
      db.dimIndustry.count(),
      db.factFinancialReport.count(),
      db.stagingRaw.count(),
      db.etlExecution.count(),
    ]);

    return {
      dimCompanies: companies,
      dimReportTypes: reportTypes,
      dimPeriods: periods,
      dimIndustries: industries,
      factReports: facts,
      stagingRecords: staging,
      etlExecutions: executions,
    };
  }

  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  // Private Helpers
  // ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

  /**
   * Resolve a symbol string to a DimCompany ID.
   * Returns null if the company doesn't exist yet.
   */
  private async resolveCompanyId(symbol: string): Promise<number | null> {
    if (!symbol) return null;
    const company = await db.dimCompany.findUnique({
      where: { symbol },
      select: { id: true },
    });
    return company?.id ?? null;
  }

  /**
   * Finalize an execution: set status, finish time, duration, persist logs.
   */
  private async finalizeExecution(
    executionId: number,
    status: EtlStatus,
    logs: EtlStepLog[],
    pipelineStart: number,
    phases: { extract: PhaseResult; transform: PhaseResult; load: PhaseResult }
  ): Promise<void> {
    await db.etlExecution.update({
      where: { id: executionId },
      data: {
        status,
        phase: '',
        currentStep: 'completed',
        recordsExtracted: phases.extract.recordsProcessed,
        recordsTransformed: phases.transform.recordsProcessed,
        recordsLoaded: phases.load.recordsProcessed,
        recordsError:
          phases.extract.recordsError +
          phases.transform.recordsError +
          phases.load.recordsError,
        durationMs: Date.now() - pipelineStart,
        log: JSON.stringify(logs),
        finishedAt: new Date(),
      },
    });
  }
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Convenience Exports
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/** Create a default ETL engine instance */
export function createEtlEngine(config?: Partial<EtlConfig>): EtlEngine {
  return new EtlEngine(config);
}