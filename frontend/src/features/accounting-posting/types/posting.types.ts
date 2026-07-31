// ─── Enums ─────────────────────────────────────────────────────────────────

export type PostingStatus =
  | 'PENDING'
  | 'POSTING'
  | 'POSTED'
  | 'FAILED'
  | 'SKIPPED'
  | 'ALREADY_POSTED';

export type ReferenceType = 'PURCHASE' | 'SALES' | 'AGENT_INVOICE';

// ─── Purchase Invoice ───────────────────────────────────────────────────────

export interface PurchaseInvoice {
  invoiceId: number;
  invoiceNumber: string;
  invoiceDate: string;

  supplierKey: number;
  supplierName: string;

  totalAmount: number | string;
  taxAmount: number | null;
  grossAmount: number | string;

  companyKey: number;

  accountingPosted: number | null;
  accountingPostedAt?: string | null;
  journalEntryId?: number | null;

  paymentApprovalStatus?: string | null;
  shipmentStatus?: string | null;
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

// ─── Agent Invoice ──────────────────────────────────────────────────────────

export interface AgentInvoice {
  payment_waiting_id: number;
  invoiceId: number;           // alias of payment_waiting_id for table rowKey/actions
  invoiceNumber: string;
  invoiceDate: string;
  supplierName?: string;       // agent_name
  agentKey: number;
  grossAmount: number | string;
  totalAmount: number | string;
  companyKey: number;
  currencyCode?: string;
  paymentStatus: string;       // READY_FOR_PAYMENT | ACCOUNTED | ...
  accountingPosted: number | null; // derived: 1 if ACCOUNTED
}

// ─── KPI / Status ───────────────────────────────────────────────────────────

export interface PostingStatusSummary {
  pending_purchase_count: number;
  pending_sales_count: number;
  pending_agent_count: number;
  posted_today?: number;
  failed_count?: number;
  total_pending?: number;
  last_posting_time?: string | null;
  system_status?: 'HEALTHY' | 'DEGRADED' | 'ERROR';
}



// ─── Sync Responses ──────────────────────────────────────────────────────────
//
// Real API shape (confirmed from live response):
//
//   POST /accounting/sync/sales/pending  →  BatchSyncResult
//   {
//     "success": 0,
//     "failed": 1,
//     "total": 1,
//     "results": [
//       {
//         "invoiceId": "152",
//         "invoiceNo": null,
//         "status": "FAILED",
//         "error": "Structural Integrity Exception: Invoice instance 152 …"
//       }
//     ]
//   }

export interface BatchSyncResultItem {
  /** String or number — API returns invoiceId as a string */
  invoiceId: string | number;
  invoiceNo: string | null;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED' | 'ALREADY_POSTED';
  /** Present when status === 'FAILED' */
  error?: string;
  /** Present when status === 'SUCCESS' */
  voucherNumber?: string;
  journalEntryId?: number;
}

export interface BatchSyncResult {
  success: number;
  failed: number;
  total: number;
  results: BatchSyncResultItem[];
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


// ─── Helper Functions ───────────────────────────────────────────────────────

export const postingStatusTag = (status: PostingStatus) => {
  const map: Record<PostingStatus, { color: string; label: string }> = {
    PENDING: { color: 'orange', label: 'Pending' },
    POSTING: { color: 'processing', label: 'Posting…' },
    POSTED: { color: 'success', label: 'Posted' },
    FAILED: { color: 'error', label: 'Failed' },
    SKIPPED: { color: 'default', label: 'Skipped' },
    ALREADY_POSTED: { color: 'cyan', label: 'Already Posted' },
  };
  const cfg = map[status] ?? { color: 'default', label: status };
  return <Tag color={cfg.color}>{cfg.label}</Tag>;
};