// ─── Enums ─────────────────────────────────────────────────────────────────

export type PostingStatus =
  | 'PENDING'
  | 'POSTING'
  | 'POSTED'
  | 'FAILED'
  | 'SKIPPED'
  | 'ALREADY_POSTED';

export type ReferenceType = 'PURCHASE' | 'SALES';

// ─── Purchase Invoice ───────────────────────────────────────────────────────

export interface PurchaseInvoice {
  invoice_id: number;
  invoice_no: string;
  invoice_date: string;
  supplier_name: string;
  currency: string;
  invoice_amount: number;
  posting_status: PostingStatus;
  voucher_number?: string;
  posted_at?: string;
}

// ─── Sales Invoice ──────────────────────────────────────────────────────────

export interface SalesInvoice {
  invoice_id: number;
  invoice_no: string;
  invoice_date: string;
  customer_name: string;
  currency: string;
  invoice_amount: number;
  posting_status: PostingStatus;
  voucher_number?: string;
  posted_at?: string;
}

// ─── Posting History ────────────────────────────────────────────────────────

export interface PostingHistoryRecord {
  posting_id: number;
  posting_date: string;
  reference_type: ReferenceType;
  reference_no: string;
  voucher_number: string;
  journal_number: string;
  posted_by: string;
  duration_ms: number;
  status: PostingStatus;
}

// ─── Failed Posting ─────────────────────────────────────────────────────────

export interface FailedPosting {
  posting_id: number;
  reference_no: string;
  reference_type: ReferenceType;
  failure_reason: string;
  attempts: number;
  last_attempt: string;
}

// ─── Posting Details Drawer ─────────────────────────────────────────────────

export interface LedgerLine {
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
}

export interface PostingDetails {
  // Invoice info
  reference_type: ReferenceType;
  reference_no: string;
  invoice_date: string;
  party_name: string;
  currency: string;
  invoice_amount: number;

  // Posting info
  posting_status: PostingStatus;
  posted_at?: string;
  posted_by?: string;
  duration_ms?: number;
  accounting_event?: string;

  // Journal / Voucher
  voucher_number?: string;
  journal_number?: string;

  // Ledger lines
  ledger_lines: LedgerLine[];
  debit_total: number;
  credit_total: number;
}

// ─── KPI / Status ───────────────────────────────────────────────────────────

export interface PostingStatusSummary {
  pending_purchase_count: number;
  pending_sales_count: number;
  posted_today: number;
  failed_count: number;
  total_pending: number;
  last_posting_time?: string;
  system_status: 'HEALTHY' | 'DEGRADED' | 'ERROR';
}

// ─── Sync Responses ─────────────────────────────────────────────────────────

export interface SingleSyncResult {
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED';
  journalEntryId?: number;
  voucherNumber?: string;
  message: string;
}

export interface BatchSyncResult {
  total: number;
  success: number;
  failed: number;
  results: SingleSyncResult[];
}

export interface FullSyncResult {
  purchase: BatchSyncResult;
  sales: BatchSyncResult;
  total: number;
  success: number;
  failed: number;
  startedAt: string;
  finishedAt: string;
  duration: string;
}

// ─── Paginated Response ─────────────────────────────────────────────────────

export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  skip: number;
  limit: number;
}