import axios from 'axios';
import type {
  PurchaseInvoice,
  SalesInvoice,
  AgentInvoice,
  PostingHistoryRecord,
  FailedPosting,
  PostingDetails,
  PostingStatusSummary,
  SingleSyncResult,
  BatchSyncResult,
  FullSyncResult,
  PaginatedResponse,
} from '../types/posting.types';

const BASE = '/api/v1';

// ---------------------------------------------------------------------
// AGENT INVOICES
// ---------------------------------------------------------------------

export interface FetchAgentParams {
  search_invoice?: string;
  search_supplier?: string;
  status?: string;
  date_from?: string;
  date_to?: string;
}

// ---------------------------------------------------------------------
// Dashboard Status
// ---------------------------------------------------------------------

export const fetchPostingStatus = (): Promise<PostingStatusSummary> =>
  axios.get(`${BASE}/accounting/sync/status`).then((r) => r.data);

// ---------------------------------------------------------------------
// PURCHASE
// ---------------------------------------------------------------------

export interface FetchPurchaseParams {
  skip?: number;
  limit?: number;
  search_invoice?: string;
  search_supplier?: string;
  status?: string;
  date_from?: string;
  date_to?: string;
}

export const fetchPurchaseInvoices = (
  params: FetchPurchaseParams = {}
): Promise<PurchaseInvoice[]> =>
  axios
    .get(`${BASE}/accounting/sync/purchase/pending`, { params })
    .then((r) => r.data);

export const syncPurchaseInvoice = (
  invoiceId: number,
): Promise<SingleSyncResult> =>
  axios
    .post(`${BASE}/accounting/sync/purchase/${invoiceId}`)
    .then((r) => r.data);

export const syncPendingPurchases = (): Promise<BatchSyncResult> =>
  axios
    .post(`${BASE}/accounting/sync/purchase/post/pending`)
    .then((r) => r.data);

// ---------------------------------------------------------------------
// SALES
// ---------------------------------------------------------------------

export interface FetchSalesParams {
  skip?: number;
  limit?: number;
  search_invoice?: string;
  search_customer?: string;
  status?: string;
  date_from?: string;
  date_to?: string;
}

export const fetchSalesInvoices = (
  params: FetchSalesParams = {},
): Promise<PaginatedResponse<SalesInvoice>> =>
  axios
    .get(`${BASE}/accounting/sync/sales/pending`, { params })
    .then((r) => r.data);

export const syncSalesInvoice = (
  invoiceId: number,
): Promise<SingleSyncResult> =>
  axios
    .post(`${BASE}/accounting/sync/sales/${invoiceId}`)
    .then((r) => r.data);

export const syncPendingSales = (): Promise<BatchSyncResult> =>
  axios
    .post(`${BASE}/accounting/sync/sales/post/pending`)
    .then((r) => r.data);

// ---------------------------------------------------------------------
// FULL SYNC
// ---------------------------------------------------------------------

export const syncEverything = (): Promise<FullSyncResult> =>
  axios.post(`${BASE}/accounting/sync/full`).then((r) => r.data);

// ---------------------------------------------------------------------
// POSTING HISTORY (Updated)
// ---------------------------------------------------------------------

/**
 * Get Paginated Posting History with filters
 */
export const fetchPostingHistory = (params: any = {}): Promise<PaginatedResponse<PostingHistoryRecord>> =>
  axios
    .get(`${BASE}/accounting/sync/postings`, { params })
    .then((r) => r.data);

/**
 * Get Single Journal / Posting Details
 */
export const fetchPostingDetails = (journalId: number): Promise<PostingDetails> =>
  axios
    .get(`${BASE}/accounting/sync/postings/${journalId}`)
    .then((r) => r.data);

/**
 * Get Posting Summary Statistics
 */
export const fetchPostingSummary = (): Promise<any> =>
  axios
    .get(`${BASE}/accounting/sync/postings/summary`)
    .then((r) => r.data);

/**
 * Get Voucher by Voucher Number
 */
export const fetchVoucherByNumber = (voucherNumber: string): Promise<any> =>
  axios
    .get(`${BASE}/accounting/sync/postings/voucher/${voucherNumber}`)
    .then((r) => r.data);

/**
 * Get Posting History by Reference (e.g., PURCHASE/123 or SALES/456)
 */
export const fetchReferenceHistory = (
  referenceType: string,
  referenceId: number
): Promise<PostingHistoryRecord[]> =>
  axios
    .get(`${BASE}/accounting/sync/postings/reference/${referenceType}/${referenceId}`)
    .then((r) => r.data);

/**
 * Get Failed Postings (filter history by status=FAILED)
 */
export const fetchFailedPostings = (params: any = {}): Promise<PaginatedResponse<FailedPosting>> =>
  axios
    .get(`${BASE}/accounting/sync/postings`, {
      params: { ...params, status: 'FAILED' },
    })
    .then((r) => r.data);

// ---------------------------------------------------------------------
// SALES INVOICE DETAILS (for preview)
// ---------------------------------------------------------------------

export const fetchSalesInvoiceDetails = (invoiceId: number) =>
  axios.get(`${BASE}/accounting/sync/sales/${invoiceId}/details`).then(r => r.data);

// ---------------------------------------------------------------------
// PURCHASE INVOICE DETAILS (for preview)
// ---------------------------------------------------------------------

export const fetchPurchaseInvoiceDetails = (invoiceId: number) =>
  axios
    .get(`${BASE}/accounting/sync/purchase/${invoiceId}/details`)
    .then((r) => r.data);

export const fetchAgentInvoices = (
  params: FetchAgentParams = {},
): Promise<AgentInvoice[]> =>
  axios
    .get(`${BASE}/accounting/sync/agent/pending`, { params })
    .then((r) =>
      (r.data ?? []).map((row: any) => ({
        payment_waiting_id: row.payment_waiting_id,
        invoiceId: row.payment_waiting_id,
        invoiceNumber: row.invoice_number,
        invoiceDate: row.invoice_date,
        supplierName: row.agent_name,
        agentKey: row.forwarding_agent_key,
        grossAmount: row.invoice_amount ?? row.total_amount,
        totalAmount: row.total_amount,
        companyKey: row.company_key,
        paymentStatus: row.payment_status,
        accountingPosted: row.payment_status === 'ACCOUNTED' ? 1 : 0,
        currencyCode: row.currencyCode ?? row.currency_code ?? null,
        localCurrency: row.localCurrency ?? row.local_currency ?? null,
        invoiceFxRate:
          row.invoiceFxRate != null
            ? Number(row.invoiceFxRate)
            : row.invoice_fx_rate != null
              ? Number(row.invoice_fx_rate)
              : null,
        fxRateMissing: !!(row.fxRateMissing ?? row.fx_rate_missing),
      })),
    );

export const fetchAgentInvoiceAccountingPreview = (paymentWaitingId: number) =>
  axios
    .get(`${BASE}/accounting/sync/agent/${paymentWaitingId}/accounting-preview`)
    .then((r) => r.data);

export const syncAgentInvoice = (
  paymentWaitingId: number,
): Promise<SingleSyncResult> =>
  axios
    .post(`${BASE}/accounting/sync/agent/${paymentWaitingId}`)
    .then((r) => r.data);

export const syncPendingAgentInvoices = (): Promise<BatchSyncResult> =>
  axios
    .post(`${BASE}/accounting/sync/agent/post/pending`)
    .then((r) => r.data);

export const fetchPendingAgentCount = (): Promise<{ count: number }> =>
  axios
    .get(`${BASE}/accounting/sync/agent/pending/count`)
    .then((r) => r.data);

// ---------------------------------------------------------------------
// PURCHASE EXPENSE
// ---------------------------------------------------------------------

export const fetchPendingPurchaseExpenses = async (): Promise<PurchaseExpensePosting[]> => {
  const res = await axios.get(`${BASE}/accounting/sync/purchase-expense/pending`);
  return res.data ?? [];
};

export const fetchPurchaseExpensePendingCount = async (): Promise<number> => {
  const res = await axios.get(`${BASE}/accounting/sync/purchase-expense/pending/count`);
  return res.data?.count ?? 0;
};

export const syncPurchaseExpense = async (expenseId: number): Promise<SingleSyncResult> => {
  const res = await axios.post(`${BASE}/accounting/sync/purchase-expense/${expenseId}`);
  return res.data;
};

export const syncPendingPurchaseExpenses = async (): Promise<BatchSyncResult> => {
  const res = await axios.post(`${BASE}/accounting/sync/purchase-expense/post/pending`);
  return res.data;
};

export const fetchPurchaseExpenseDetails = async (expenseId: number) => {
  const res = await axios.get(`${BASE}/accounting/sync/purchase-expense/${expenseId}/details`);
  return res.data;
};