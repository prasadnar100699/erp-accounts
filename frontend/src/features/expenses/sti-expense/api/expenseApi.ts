// src/features/expense/api/sti-expenseApi.ts
import { useQuery, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import type { SIExpense, ExpenseFilters, ExpenseStatistics, PaymentStatus } from '../types/expense.types';

// ── Response shapes from the Nest API ───────────────────────────────────

interface ExpenseApiItem {
  id: string | number;
  expenseId: string | number;
  expenseNo: string;
  salesInvoiceId: string | number | null;
  salesInvoiceNo: string | null;
  clientId: string | number | null;
  clientName: string | null;
  contactPersonName: string | null;
  expenseAmount: number | string;
  expenseType: string | null;
  expenseStatus: string | null;
  paymentDate: string | null;
  remarks: string | null;
  receiptNo: string | null;
  paidBy: string | number;
  paidByName: string;
  paymentStatus: string;
  sourceSystem: string;
  createdAt: string;
  updatedAt: string;
}

interface ExpenseListApiResponse {
  success: boolean;
  message: string;
  data: ExpenseApiItem[];
  pagination: { page: number; limit: number; total: number; pages: number };
}

interface ExpenseDetailApiResponse {
  success: boolean;
  message: string;
  data: ExpenseApiItem;
}

// ── Mock data (used until backend endpoint is connected) ────────────────

const MOCK_EXPENSES: ExpenseApiItem[] = [
  {
    id: 1,
    expenseId: 7,
    expenseNo: 'STI_007',
    salesInvoiceId: 112,
    salesInvoiceNo: 'SIG_CSH000049_2026',
    clientId: 2,
    clientName: 'HPRC',
    contactPersonName: 'Ali',
    expenseAmount: 134,
    expenseType: '',
    expenseStatus: 'UNPAID',
    paymentDate: '2026-07-31',
    remarks: '',
    receiptNo: null,
    paidBy: 0,
    paidByName: 'Unknown',
    paymentStatus: 'PAID',
    sourceSystem: 'SALES',
    createdAt: '2026-07-31T17:12:53.000Z',
    updatedAt: '2026-07-31T17:12:53.000Z',
  },
];

function mapStatus(raw: string | null): PaymentStatus {
  if (!raw) return 'PENDING';
  const s = raw.toUpperCase();
  if (s === 'PAID') return 'PAID';
  if (s === 'CANCELLED' || s === 'CANCELED') return 'CANCELLED';
  return 'PENDING';
}

function mapExpense(item: ExpenseApiItem): SIExpense {
  return {
    id: Number(item.id),
    expenseId: Number(item.expenseId),
    expenseNo: item.expenseNo ?? '',
    salesInvoiceId: item.salesInvoiceId != null ? Number(item.salesInvoiceId) : null,
    salesInvoiceNo: item.salesInvoiceNo ?? '',
    clientId: item.clientId != null ? Number(item.clientId) : null,
    clientName: item.clientName ?? '',
    contactPerson: item.contactPersonName ?? '',
    expenseAmount: Number(item.expenseAmount ?? 0),
    expenseType: item.expenseType ?? '',
    expenseStatus: item.expenseStatus ?? '',
    paymentDate: item.paymentDate ?? null,
    remarks: item.remarks ?? null,
    receiptNo: item.receiptNo ?? null,
    paidBy: Number(item.paidBy ?? 0),
    paidByName: item.paidByName ?? '',
    paymentStatus: mapStatus(item.paymentStatus),
    sourceSystem: item.sourceSystem ?? '',
    createdAt: item.createdAt ?? '',
    updatedAt: item.updatedAt ?? '',
  };
}

const USE_MOCK = true; // flip to false once GET /expense/si-expenses is live

async function fetchExpenses(filters: Partial<ExpenseFilters>): Promise<SIExpense[]> {
  if (USE_MOCK) {
    let rows = MOCK_EXPENSES.map(mapExpense);
    if (filters.status && filters.status !== 'All') {
      rows = rows.filter((r) => r.paymentStatus === filters.status);
    }
    if (filters.client) {
      rows = rows.filter((r) => r.clientName === filters.client);
    }
    if (filters.search) {
      const s = filters.search.toLowerCase();
      rows = rows.filter(
        (r) =>
          r.expenseNo.toLowerCase().includes(s) ||
          r.salesInvoiceNo.toLowerCase().includes(s) ||
          r.clientName.toLowerCase().includes(s),
      );
    }
    return rows;
  }

  const params: Record<string, string | number> = { page: 1, limit: 100 };
  if (filters.search) params.search = filters.search;
  if (filters.status && filters.status !== 'All') params.status = filters.status;
  if (filters.client) params.client = filters.client;
  if (filters.dateRange?.[0]) params.fromDate = filters.dateRange[0];
  if (filters.dateRange?.[1]) params.toDate = filters.dateRange[1];

  const { data } = await api.get<ExpenseListApiResponse>('/expense/si-expenses', { params });
  return (data.data ?? []).map(mapExpense);
}

async function fetchExpenseById(id: number): Promise<SIExpense | null> {
  if (USE_MOCK) {
    const found = MOCK_EXPENSES.find((e) => Number(e.id) === id);
    return found ? mapExpense(found) : null;
  }

  const { data } = await api.get<ExpenseDetailApiResponse>(`/expense/si-expenses/${id}`);
  return data.data ? mapExpense(data.data) : null;
}

async function fetchStatistics(): Promise<ExpenseStatistics> {
  const expenses = await fetchExpenses({});
  const today = new Date().toISOString().slice(0, 10);

  return {
    confirmedPayments: expenses.filter((e) => e.paymentStatus === 'PAID').length,
    todaysExpenses: expenses.filter((e) => e.createdAt.slice(0, 10) === today).length,
    totalExpenseAmount: expenses.reduce((sum, e) => sum + e.expenseAmount, 0),
    pendingAccounting: expenses.filter((e) => e.paymentStatus === 'PAID').length, // Phase 1: no accounting posted yet, so all PAID rows are pending accounting
  };
}

// ── Hooks ────────────────────────────────────────────────────────────────

export function useSTIExpenses(filters: Partial<ExpenseFilters>) {
  return useQuery({
    queryKey: ['expense', 'si-expenses', filters],
    queryFn: () => fetchExpenses(filters),
    staleTime: 30 * 1000,
  });
}

export function useSTIExpenseDetail(id: number | null) {
  return useQuery({
    queryKey: ['expense', 'si-expenses', 'detail', id],
    queryFn: () => fetchExpenseById(id as number),
    enabled: id != null,
    staleTime: 30 * 1000,
  });
}

export function useExpenseStatistics() {
  return useQuery({
    queryKey: ['expense', 'statistics'],
    queryFn: fetchStatistics,
    staleTime: 30 * 1000,
  });
}

export function useRefreshExpenses() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: ['expense'] });
}

export const expenseLookups = {
  clients: [] as string[],
};