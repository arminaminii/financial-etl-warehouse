// ═══════════════════════════════════════════════════════════════
// ETL Engine — Core Type Definitions
// SSIS-like Control Flow + Data Flow Architecture
// ═══════════════════════════════════════════════════════════════

/**
 * ETL pipeline phase identifiers.
 * Maps to SSIS Data Flow task types.
 */
export type EtlPhase = 'extract' | 'transform' | 'load' | 'ml';

/**
 * Execution status for an ETL pipeline run.
 * - pending: queued but not started
 * - running: currently executing
 * - success: all records processed without error
 * - failed: pipeline crashed or all records errored
 * - partial: some records succeeded, some failed
 */
export type EtlStatus = 'pending' | 'running' | 'success' | 'failed' | 'partial';

/**
 * A single log entry emitted during ETL execution.
 * Stored as JSON array in EtlExecution.log.
 */
export interface EtlStepLog {
  /** ISO 8601 timestamp */
  timestamp: string;
  /** Pipeline phase that generated this log */
  phase: EtlPhase;
  /** Step name (e.g., "fetch_page_1", "classify_reports", "upsert_dim_company") */
  step: string;
  /** Human-readable message */
  message: string;
  /** Number of records processed in this step (if applicable) */
  records?: number;
  /** Duration of this step in milliseconds */
  durationMs?: number;
  /** 'info' | 'warn' | 'error' */
  level?: 'info' | 'warn' | 'error';
}

/**
 * Full ETL pipeline configuration.
 * Each sub-config controls its respective phase behavior.
 */
export interface EtlConfig {
  extractConfig: {
    /** Single symbol to extract, or undefined for all */
    symbol?: string;
    /** Max pages to paginate through (default: 50) */
    maxPages?: number;
    /** Records per page (default: 100) */
    pageSize?: number;
    /** Whether to use proxy for extraction */
    useProxy?: boolean;
  };
  transformConfig: {
    /** Whether to skip already-processed records */
    skipProcessed?: boolean;
    /** Custom category overrides keyed by letterCode */
    categoryOverrides?: Record<string, ReportCategory>;
  };
  loadConfig: {
    /** Commit batch size for Prisma transactions (default: 50) */
    batchSize?: number;
    /** Whether to fail the entire pipeline on first error */
    failFast?: boolean;
    /** Whether to upsert FactFinancialReport (default: true) */
    upsertFacts?: boolean;
  };
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Report Category Taxonomy
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Canonical report categories derived from Codal title classification.
 */
export type ReportCategory =
  | 'financial_statements'
  | 'profit_loss'
  | 'balance_sheet'
  | 'cash_flow'
  | 'equity_changes'
  | 'interpretive_report'
  | 'other';

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// Data Flow: Extract → Transform → Load record shapes
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Raw report record as extracted from Codal.ir search API.
 * This is the output of the Extract phase and input to the Transform phase.
 */
export interface CodalRawReport {
  /** Ticker symbol (e.g., "فولاد") */
  symbol: string;
  /** Full company name in Persian (e.g., "فولاد مبارکه اصفهان") */
  companyName: string;
  /** Report title as shown on Codal */
  title: string;
  /** Codal letter code (e.g., "ن-۱۰۱") */
  letterCode: string;
  /** Unique tracing number for the report */
  tracingNo: number;
  /** Direct URL to the report page on codal.ir */
  url: string;
  /** URL to the Excel attachment (if available) */
  excelUrl: string;
  /** Publish date/time string from Codal API */
  publishDateTime: string;
  /** Raw XML/JSON content (optional, for detailed extraction) */
  rawContent: string;
}

/**
 * Enriched report record after the Transform phase.
 * Extends CodalRawReport with classified metadata fields.
 * This is the input to the Load phase.
 */
export interface TransformedReport extends CodalRawReport {
  /** Classified report category */
  reportCategory: ReportCategory;
  /** Period type: سالانه (annual), میانی (interim), سایر (other) */
  periodType: string;
  /** Jalali year (e.g., 1403) */
  periodYear: number | null;
  /** Quarter number (1-4), or null if annual/unknown */
  periodQuarter: number | null;
  /** Whether the report is audited */
  isAudited: boolean;
  /** Whether the report is consolidated (تلفیقی) */
  isConsolidated: boolean;
}

/**
 * Warehouse-ready fact record.
 * Contains foreign keys to dimension tables plus fact fields.
 * This is the final shape loaded into FactFinancialReport.
 */
export interface WarehouseReport {
  /** FK to DimCompany */
  companyId: number;
  /** FK to DimReportType */
  reportTypeId: number;
  /** FK to DimPeriod */
  periodId: number;
  /** Unique Codal tracing number */
  tracingNo: number;
  /** Direct URL to the report */
  url: string;
  /** URL to Excel attachment */
  excelUrl: string;
  /** Report publish date */
  publishDate: Date;
  /** Audited flag */
  isAudited: boolean;
  /** Consolidated flag */
  isConsolidated: boolean;
  /** Number of attachments */
  attachmentCount: number;
  /** JSON string of extracted financial figures */
  rawExtract: string;
  /** ML health score 0-100 */
  mlScore: number;
  /** JSON of ML insights */
  mlInsight: string;
}

// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
// SSIS Package Definitions
// ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

/**
 * Predefined SSIS-like package types.
 * Each defines a different control flow pattern.
 */
export type EtlPackageType = 'full_sync' | 'single_symbol' | 'incremental';

/**
 * Result returned from each pipeline phase.
 */
export interface PhaseResult {
  /** Number of records successfully processed */
  recordsProcessed: number;
  /** Number of records that errored */
  recordsError: number;
  /** Total wall-clock duration in ms */
  durationMs: number;
  /** Step-by-step logs */
  logs: EtlStepLog[];
}

/**
 * Result returned from the full pipeline execution.
 */
export interface PipelineResult {
  /** ETL execution ID in the database */
  executionId: number;
  /** Final pipeline status */
  status: EtlStatus;
  /** Extract phase result */
  extract: PhaseResult;
  /** Transform phase result */
  transform: PhaseResult;
  /** Load phase result */
  load: PhaseResult;
  /** Total pipeline duration in ms */
  totalDurationMs: number;
}