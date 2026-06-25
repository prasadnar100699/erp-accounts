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

// ─── Status / KPIs ──────────────────────────────────────────────────────────

export const fetchPostingStatus = (): Promise<PostingStatusSummary> =>
  axios.get(`${BASE}/accounting/sync/status`).then((r) => r.data);

// ─── Purchase Invoices ───────────────────────────────────────────────────────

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
  params: FetchPurchaseParams,
): Promise<PaginatedResponse<PurchaseInvoice>> =>
  axios.get(`${BASE}/accounting/purchase-invoices`, { params }).then((r) => r.data);

// ─── Sales Invoices ──────────────────────────────────────────────────────────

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
  params: FetchSalesParams,
): Promise<PaginatedResponse<SalesInvoice>> =>
  axios.get(`${BASE}/accounting/sales-invoices`, { params }).then((r) => r.data);

// ─── Posting History ─────────────────────────────────────────────────────────

export interface FetchHistoryParams {
  skip?: number;
  limit?: number;
  date_from?: string;
  date_to?: string;
  reference_type?: string;
}

export const fetchPostingHistory = (
  params: FetchHistoryParams,
): Promise<PaginatedResponse<PostingHistoryRecord>> =>
  axios.get(`${BASE}/accounting/posting-history`, { params }).then((r) => r.data);

// ─── Failed Postings ─────────────────────────────────────────────────────────

export const fetchFailedPostings = (params: {
  skip?: number;
  limit?: number;
}): Promise<PaginatedResponse<FailedPosting>> =>
  axios.get(`${BASE}/accounting/failed-postings`, { params }).then((r) => r.data);

// ─── Posting Details ─────────────────────────────────────────────────────────

export const fetchPostingDetails = (
  referenceType: 'PURCHASE' | 'SALES',
  referenceId: number,
): Promise<PostingDetails> =>
  axios
    .get(`${BASE}/accounting/posting-details`, {
      params: { reference_type: referenceType, reference_id: referenceId },
    })
    .then((r) => r.data);

// ─── Single Sync ─────────────────────────────────────────────────────────────

export const syncPurchaseInvoice = (invoiceId: number): Promise<SingleSyncResult> =>
  axios.post(`${BASE}/accounting/sync/purchase/${invoiceId}`).then((r) => r.data);

export const syncSalesInvoice = (invoiceId: number): Promise<SingleSyncResult> =>
  axios.post(`${BASE}/accounting/sync/sales/${invoiceId}`).then((r) => r.data);

// ─── Batch Sync ──────────────────────────────────────────────────────────────

export const syncPendingPurchases = (): Promise<BatchSyncResult> =>
  axios.post(`${BASE}/accounting/sync/purchase/pending`).then((r) => r.data);

export const syncPendingSales = (): Promise<BatchSyncResult> =>
  axios.post(`${BASE}/accounting/sync/sales/pending`).then((r) => r.data);

// ─── Full Sync ───────────────────────────────────────────────────────────────

export const syncEverything = (): Promise<FullSyncResult> =>
  axios.post(`${BASE}/accounting/sync/full`).then((r) => r.data);