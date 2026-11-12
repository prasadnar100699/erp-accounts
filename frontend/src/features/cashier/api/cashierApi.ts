// src/features/cashier/api/cashierApi.ts

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api'; // adjust path if your axios/fetch wrapper lives elsewhere
import type {
  SIExpense,
  PaymentHistoryRecord,
  SIExpenseFilters,
  PaymentHistoryFilters,
  MarkPaidPayload,
  CashierSummary,
} from '../types/cashier.types';

// ── Response shapes from the Nest API ───────────────────────────────────

interface SiExpenseApiItem {
  id: string | number;
  expenseNo: string;
  salesInvoiceNo: string;
  clientId: string | number;
  clientName: string;
  contactPerson: string | null;
  expenseAmount: number;
  expenseType: string | null;
  status: string | null;
  createdDate: string | null;
  invoiceDate: string | null;
  r1: string | null;
  r2: string | null;
  // present on /paid rows
  paymentDate?: string | null;
  paidByName?: string | null;
  receiptNo?: string | null;
  remarks?: string | null;
  createdAt?: string | null;
}

interface SiExpenseListApiResponse {
  success: boolean;
  message: string;
  data: SiExpenseApiItem[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    pages: number;
  };
}

// Matches ConfirmPaymentResponseDto from cashier.service.ts
interface ConfirmPaymentApiData {
  expenseId: number;
  expenseNo: string;
  paymentStatus: string;
}

interface ConfirmPaymentApiResponse {
  success: boolean;
  message: string;
  data: ConfirmPaymentApiData;
}

interface PaymentHistoryApiItem {
  id: number;
  receiptNo: string;
  expenseNo: string;
  salesInvoice: string;
  client: string;
  contactPerson: string;
  amount: number;
  direction: 'IN' | 'OUT';
  expenseType: string;
  paidDate: string;
  cashier: string;
  remarks?: string | null;
  sourceType?: string;
}

interface PaymentHistoryApiResponse {
  success: boolean;
  message: string;
  data: PaymentHistoryApiItem[];
  pagination: { page: number; limit: number; total: number; pages: number };
}

// ── Mappers ─────────────────────────────────────────────────────────────

function mapStatus(raw: string | null): SIExpense['status'] {
  if (!raw) return 'Pending';
  const s = raw.toUpperCase();
  if (s === 'UNPAID' || s === 'PENDING') return 'Pending';
  if (s === 'PAID') return 'Paid';
  if (s === 'CANCELLED' || s === 'CANCELED') return 'Cancelled';
  return 'Pending';
}

function mapSiExpense(item: SiExpenseApiItem): SIExpense {
  return {
    id: Number(item.id),
    expenseNo: item.expenseNo ?? '',
    salesInvoice: item.salesInvoiceNo ?? '',
    client: item.clientName ?? '',
    contactPerson: item.contactPerson ?? '',
    expenseAmount: Number(item.expenseAmount ?? 0),
    expenseType: item.expenseType ?? '',
    status: mapStatus(item.status),
    createdDate: item.createdDate ?? '',
    paymentDate: null,
    remarks: null,
    cashierName: null,
    receiptNo: null,
    r1: item.r1 ?? null,
    r2: item.r2 ?? null,
  };
}

// Extracts a readable message from the Nest error response shape
// ({ statusCode, message, error }) so callers can surface 400/404/409
// text (e.g. "Expense already confirmed.") instead of a generic failure.
function extractErrorMessage(error: unknown, fallback: string): string {
  const anyErr = error as { response?: { data?: { message?: string | string[] } } };
  const msg = anyErr?.response?.data?.message;
  if (Array.isArray(msg)) return msg.join(', ');
  if (typeof msg === 'string') return msg;
  return fallback;
}

// ── API calls ───────────────────────────────────────────────────────────

async function fetchSIExpenses(filters: Partial<SIExpenseFilters>): Promise<SIExpense[]> {
  const params: Record<string, string | number> = { page: 1, limit: 100 };
  if (filters.search) params.search = filters.search;
  if (filters.dateRange?.[0]) params.fromDate = filters.dateRange[0];
  if (filters.dateRange?.[1]) params.toDate = filters.dateRange[1];

  const wantPending = !filters.status || filters.status === 'All' || filters.status === 'Pending';
  const wantPaid = !filters.status || filters.status === 'All' || filters.status === 'Paid';

  const [pendingRes, paidRes] = await Promise.all([
    wantPending
      ? api.get<SiExpenseListApiResponse>('/cashier/si-expenses', { params })
      : null,
    wantPaid
      ? api.get<SiExpenseListApiResponse>('/cashier/si-expenses/paid', { params })
      : null,
  ]);

  let rows: SIExpense[] = [
    ...(pendingRes?.data.data ?? []).map(mapSiExpense),
    ...(paidRes?.data.data ?? []).map(mapPaidSiExpense),
  ];

  if (filters.status === 'Cancelled') rows = [];
  if (filters.client) rows = rows.filter((r) => r.client === filters.client);

  // newest first across both lists
  rows.sort(
    (a, b) =>
      new Date(b.createdDate || 0).getTime() - new Date(a.createdDate || 0).getTime(),
  );

  return rows;
}

async function markExpensePaid(payload: MarkPaidPayload): Promise<SIExpense> {
  try {
    const { data } = await api.post<ConfirmPaymentApiResponse>(
      `/cashier/si-expenses/${payload.expenseId}/confirm`,
      {
        paymentDate: payload.paymentDate,
        remarks: payload.remarks,
      },
    );

    // Backend Phase 1 only returns { expenseId, expenseNo, paymentStatus } --
    // not the full expense row -- so the rest of this object is filled from
    // what the caller already had (payload) rather than fabricated data.
    // The list is invalidated/refetched right after (see onSuccess below),
    // which is what actually brings back the authoritative row.
    return {
      id: data.data.expenseId,
      expenseNo: data.data.expenseNo,
      salesInvoice: '',
      client: '',
      contactPerson: '',
      expenseAmount: 0,
      expenseType: '',
      status: 'Paid',
      createdDate: '',
      paymentDate: payload.paymentDate,
      remarks: payload.remarks ?? null,
      cashierName: null,
      receiptNo: null,
    };
  } catch (error) {
    // Normalize 400 (not approved / already paid), 404 (not found), and 409
    // (already confirmed) into a plain Error so UI code can just read
    // error.message instead of digging into the axios response shape.
    throw new Error(extractErrorMessage(error, 'Failed to confirm payment.'));
  }
}

// ── Hooks (unchanged signatures) ───────────────────────────────────────

export function useSIExpenses(filters: Partial<SIExpenseFilters>) {
  return useQuery({
    queryKey: ['cashier', 'si-expenses', filters],
    queryFn: () => fetchSIExpenses(filters),
    staleTime: 30 * 1000,
  });
}

export function useCashierSummary() {
  return useQuery({
    queryKey: ['cashier', 'summary'],
    queryFn: fetchSummary,
    staleTime: 30 * 1000,
  });
}

export function usePaymentHistory(filters: Partial<PaymentHistoryFilters>) {
  return useQuery({
    queryKey: ['cashier', 'payment-history', filters],
    queryFn: () => fetchPaymentHistory(filters),
    staleTime: 30 * 1000,
  });
}

export function useMarkExpensePaid() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: markExpensePaid,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['cashier'] });
    },
  });
}

// Client dropdown – derive from the live list (or keep a static list if preferred)
export const cashierLookups = {
  clients: [] as string[], // populated dynamically below if needed
  cashiers: [] as string[],
};

interface CashierSummaryApiResponse {
  success: boolean;
  message: string;
  data: CashierSummary;
}

async function fetchSummary(): Promise<CashierSummary> {
  const { data } = await api.get<CashierSummaryApiResponse>('/cashier/summary');
  return data.data;
}


async function fetchPaymentHistory(
  filters: Partial<PaymentHistoryFilters>,
): Promise<PaymentHistoryRecord[]> {
  const params: Record<string, string | number> = {
    page: 1,
    limit: 100,
  };
  if (filters.search) params.search = filters.search;
  if (filters.client) params.search = filters.search
    ? `${filters.search} ${filters.client}`
    : filters.client;
  if (filters.cashier) params.cashier = filters.cashier;
  if (filters.dateRange?.[0]) params.fromDate = filters.dateRange[0];
  if (filters.dateRange?.[1]) params.toDate = filters.dateRange[1];

  const { data } = await api.get<PaymentHistoryApiResponse>(
    '/cashier/payment-history',
    { params },
  );

  return (data.data ?? []).map((item) => ({
    id: item.id,
    receiptNo: item.receiptNo,
    expenseNo: item.expenseNo,
    salesInvoice: item.salesInvoice || item.expenseType || '',
    client: item.client,
    contactPerson: item.contactPerson ?? '',
    amount: Number(item.amount ?? 0),
    direction: item.direction,
    expenseType: item.expenseType ?? item.sourceType ?? '',
    paidDate: item.paidDate,
    cashier: item.cashier,
    remarks: item.remarks ?? null,
  }));
}

function mapPaidSiExpense(item: SiExpenseApiItem): SIExpense {
  return {
    id: Number(item.id),
    expenseNo: item.expenseNo ?? '',
    salesInvoice: item.salesInvoiceNo ?? '',
    client: item.clientName ?? '',
    contactPerson: item.contactPerson ?? '',
    expenseAmount: Number(item.expenseAmount ?? 0),
    expenseType: item.expenseType ?? '',
    status: 'Paid',
    createdDate: item.createdAt ?? item.createdDate ?? '',
    paymentDate: item.paymentDate ?? null,
    remarks: item.remarks ?? null,
    cashierName: item.paidByName ?? null,
    receiptNo: item.receiptNo ?? null,
    r1: item.r1 ?? null,
    r2: item.r2 ?? null,
  };
}