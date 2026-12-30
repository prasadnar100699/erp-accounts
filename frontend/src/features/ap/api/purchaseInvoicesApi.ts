// frontend/src/features/ap/api/purchaseInvoicesApi.ts
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import api from '@/lib/api';

export type PostingStatus = 'POSTED' | 'NOT_POSTED';

export interface PurchaseInvoiceRow {
  id: number; // payment_waiting_id
  invoiceNumber: string;
  againstType?: string | null;
  proformaInvoiceNumber: string | null;
  commercialInvoiceAmount: number;
  currentRequestAmount: number;
  invoiceDate: string | null;
  invoiceCreationDate: string | null;
  createdAt?: string | null;
  localCurrency?: string | null;
  invoiceFxRate: number | null;
  fxRateMissing: boolean;
  fxConvertedAmount: number | null;
  companyKey?: number | null;
  supplierId: number;
  supplierName: string;
  supplierCategory: 'DOMESTIC' | 'INTERNATIONAL';
  currency: string;
  totalAmount: number;
  paidAmount: number;
  payableAmount: number;
  approvalStatus: string;
  paymentStatus: string;
  postingStatus: PostingStatus;
  journalEntryId: number | null;
  remark: string | null;
  bankKey: number | null;
  bankName: string | null;
  bankDetailsKey: number | null;
  bankBranchName: string | null;
  bankAccountNumber: string | null;
  ledgerAccountId: number | null;
  ledgerName: string | null;
  ledgerCode: string | null;
  bankMappingExists: boolean;
  slipTemplateExists: boolean;
  updatedAt?: string | null;
}

export interface CurrencyTotals {
  currency: string;
  totalAmount: number;
  notPostedAmount: number;
  unpaidAmount: number;
  paidAmount: number;
}

export interface PurchaseInvoiceSummary {
  totalCount: number;
  notPostedCount: number;
  unpaidCount: number;
  paidCount: number;
  /** amounts per currency (never summed across currencies) */
  byCurrency: CurrencyTotals[];
}

export interface PurchaseInvoiceParams {
  companyKey?: number;
  supplierIds: number[];
  category: 'all' | 'domestic' | 'international';
  postingStatus: PostingStatus | null;
  paymentStatuses: string[];
  search: string;
  dateRange: [string, string] | null;
  page: number;
  pageSize: number;
}

export interface PurchaseInvoiceResult {
  rows: PurchaseInvoiceRow[];
  total: number;
  summary: PurchaseInvoiceSummary | null;
}

function toQuery(p: PurchaseInvoiceParams): Record<string, string | number> {
  const q: Record<string, string | number> = { page: p.page, limit: p.pageSize };
  if (p.companyKey != null) q.companyKey = p.companyKey;
  if (p.supplierIds.length) q.supplierIds = p.supplierIds.join(',');
  if (p.category !== 'all') q.category = p.category;
  if (p.postingStatus) q.postingStatus = p.postingStatus;
  if (p.paymentStatuses.length) q.paymentStatus = p.paymentStatuses.join(',');
  if (p.search) q.search = p.search;
  if (p.dateRange) {
    q.fromDate = p.dateRange[0];
    q.toDate = p.dateRange[1];
  }
  return q;
}

export async function fetchPurchaseInvoices(
  p: PurchaseInvoiceParams,
): Promise<PurchaseInvoiceResult> {
  const { data } = await api.get('/ap/purchase-invoices', { params: toQuery(p) });
  return {
    rows: (data.data ?? []) as PurchaseInvoiceRow[],
    total: Number(data.pagination?.total ?? 0),
    summary: (data.summary ?? null) as PurchaseInvoiceSummary | null,
  };
}

export function usePurchaseInvoices(p: PurchaseInvoiceParams) {
  return useQuery({
    queryKey: ['ap', 'purchase-invoices', p],
    queryFn: () => fetchPurchaseInvoices(p),
    staleTime: 20_000,
    placeholderData: keepPreviousData,
  });
}

export interface PurchaseInvoiceFilterOptions {
  suppliers: { id: number; name: string; count: number }[];
}

export function usePurchaseInvoiceFilters(companyKey?: number) {
  return useQuery({
    queryKey: ['ap', 'purchase-invoice-filters', companyKey],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data } = await api.get('/ap/purchase-invoices/filters', {
        params: companyKey != null ? { companyKey } : {},
      });
      return data as PurchaseInvoiceFilterOptions;
    },
  });
}
