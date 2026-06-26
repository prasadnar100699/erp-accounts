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
// FULL SYNC + HISTORY
// ---------------------------------------------------------------------

export const syncEverything = (): Promise<FullSyncResult> =>
  axios.post(`${BASE}/accounting/sync/full`).then((r) => r.data);

// History / Failed / Details (assuming these are in another controller)
export const fetchPostingHistory = (params?: any) =>
  axios.get(`${BASE}/journals`, { params }).then((r) => r.data);

export const fetchFailedPostings = (params?: any) =>
  axios.get(`${BASE}/journals`, { params: { ...params, status: 'FAILED' } }).then((r) => r.data);

export const fetchPostingDetails = (referenceId: number) =>
  axios.get(`${BASE}/journals/${referenceId}`).then((r) => r.data);

export const fetchSalesInvoiceDetails = (invoiceId: number) =>
  axios.get(`${BASE}/accounting/sync/sales/${invoiceId}/details`).then(r => r.data);