// ─── Enums ─────────────────────────────────────────────────────────────────

export type PostingStatus =
  | 'PENDING'
  | 'POSTING'
  | 'POSTED'
  | 'FAILED'
  | 'SKIPPED'
  | 'ALREADY_POSTED';

export type ReferenceType = 'PURCHASE' | 'SALES' | 'AGENT_INVOICE' | 'PURCHASE_EXPENSE';

// ─── Purchase Invoice ───────────────────────────────────────────────────────

export interface PurchaseInvoice {
  invoiceId: number;
  invoiceNumber: string;
  proformaInvoiceId?: number | null;
  proformaInvoiceNumber?: string | null;
  proformaInvoiceTotalAmount?: number | string | null;
  proformaInvoicePayableAmount?: number | string | null;
  invoiceDate: string;
  invoiceCreationDate?: string | null;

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

  currencyCode?: string | null;
  localCurrency?: string | null;
  invoiceFxRate?: number | null;
  fxRateMissing?: boolean;
  ledgerCreated?: boolean;
  ledgerName?: string | null;
}

// ─── Sales Invoice ──────────────────────────────────────────────────────────

export interface SalesInvoice {
  invoice_id: number;
  invoice_no: string;
  invoice_date: string;
  customer_name: string;
  ledger_name?: string | null;
  ledger_created?: boolean;
  currency: string;
  invoice_type?: string;
  invoice_amount: number;
  discount_amount: number;
  final_amount?: number;
  tax_amount?: number;
  posting_status: PostingStatus;
  voucher_number?: string;
  posted_at?: string;
}

// ─── Posting History ────────────────────────────────────────────────────────
//
// Fix: this interface previously declared snake_case fields
// (posting_date, reference_type, reference_no, voucher_number,
// journal_number, posted_by, duration_ms) but PostingHistoryTable.tsx has
// always consumed the camelCase shape the API actually returns
// (postingDate, referenceType, referenceNumber, voucherNumber, journalId,
// postedBy, balanced). The type now matches what's actually used/returned.

export interface PostingHistoryRecord {
  journalId: number;
  postingDate: string;
  referenceType: ReferenceType | string;
  referenceNumber: string | null;
  voucherNumber?: string | null;
  postedBy?: string | null;
  status: PostingStatus;
  balanced?: boolean;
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
  invoiceId: number; // alias of payment_waiting_id for table rowKey/actions
  invoiceNumber: string;
  invoiceDate: string;
  supplierName?: string; // agent_name
  agentKey: number;
  grossAmount: number | string;
  totalAmount: number | string;
  companyKey: number;
  paymentStatus: string; // READY_FOR_PAYMENT | ACCOUNTED | ...
  accountingPosted: number | null; // derived: 1 if ACCOUNTED

  /** Invoice currency (e.g. USD, EUR, BIF) */
  currencyCode?: string | null;
  /** Company local / base currency */
  localCurrency?: string | null;
  /** FX rate on invoice date (1 when local) */
  invoiceFxRate?: number | null;
  /** true when foreign currency has no daily rate for invoice date */
  fxRateMissing?: boolean;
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

// ─── Single Sync Response ───────────────────────────────────────────────────

export interface SingleSyncResult {
  invoiceId: number | string;
  invoiceNo?: string | null;
  status: 'SUCCESS' | 'FAILED' | 'SKIPPED' | 'ALREADY_POSTED' | 'DUPLICATE' | 'MISSING_CUSTOMER_LEDGER' | 'MISSING_SUPPLIER_LEDGER' | 'MISSING_AGENT_LEDGER';
  customerLedgerSetup?: { clientId: number; customerName: string; companyKey: string; coaCode: string; parentId: number };
  supplierLedgerSetup?: { supplierKey: number; supplierName: string; companyKey: string; coaCode: string; parentId: number };
  agentLedgerSetup?: { agentKey: number; agentName: string; companyKey: string; coaCode: string; parentId: number };
  journalEntryId?: number;
  voucherNumber?: string;
  error?: string;
  message?: string;
  reason?: string;
  /** FX fields returned after agent/purchase post */
  currency?: string;
  local_currency?: string;
  invoice_fx_rate?: number;
  total_amount?: number;
  total_amount_local?: number;
}