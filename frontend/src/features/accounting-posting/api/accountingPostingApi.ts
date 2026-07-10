import axios from 'axios';
import type {
  PurchaseInvoice,
  SalesInvoice,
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
  params: FetchSalesParams = {}
): Promise<SalesInvoice[]> =>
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