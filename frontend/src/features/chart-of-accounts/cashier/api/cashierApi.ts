// src/features/cashier/api/cashierApi.ts
//
// Mock async layer standing in for real endpoints. Swap the bodies of these
// functions for `api.get(...)` / `api.post(...)` calls (see
// `src/lib/api.ts`) once the backend exposes Cashier endpoints. Consumers
// (the hooks below) are written against React Query so that swap is a
// drop-in change with no UI-layer edits required.

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import {
  MOCK_SI_EXPENSES,
  MOCK_PAYMENT_HISTORY,
  MOCK_CLIENTS,
  MOCK_CASHIERS,
} from './cashierMockData';
import type {
  SIExpense,
  PaymentHistoryRecord,
  SIExpenseFilters,
  PaymentHistoryFilters,
  MarkPaidPayload,
  CashierSummary,
} from '../types/cashier.types';

// In-memory store so "Mark as Paid" persists for the session.
let expensesStore: SIExpense[] = [...MOCK_SI_EXPENSES];
let historyStore: PaymentHistoryRecord[] = [...MOCK_PAYMENT_HISTORY];

const delay = (ms = 300) => new Promise((res) => setTimeout(res, ms));

function applyExpenseFilters(rows: SIExpense[], filters: Partial<SIExpenseFilters>) {
  return rows.filter((r) => {
    if (filters.search) {
      const q = filters.search.toLowerCase();
      const hay = `${r.expenseNo} ${r.salesInvoice} ${r.client} ${r.contactPerson}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.status && filters.status !== 'All' && r.status !== filters.status) return false;
    if (filters.client && r.client !== filters.client) return false;
    if (filters.dateRange) {
      const created = dayjs(r.createdDate);
      if (created.isBefore(dayjs(filters.dateRange[0]), 'day')) return false;
      if (created.isAfter(dayjs(filters.dateRange[1]), 'day')) return false;
    }
    return true;
  });
}

function applyHistoryFilters(rows: PaymentHistoryRecord[], filters: Partial<PaymentHistoryFilters>) {
  return rows.filter((r) => {
    if (filters.search) {
      const q = filters.search.toLowerCase();
      const hay = `${r.receiptNo} ${r.expenseNo} ${r.salesInvoice} ${r.client}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    if (filters.client && r.client !== filters.client) return false;
    if (filters.cashier && r.cashier !== filters.cashier) return false;
    if (filters.dateRange) {
      const paid = dayjs(r.paidDate);
      if (paid.isBefore(dayjs(filters.dateRange[0]), 'day')) return false;
      if (paid.isAfter(dayjs(filters.dateRange[1]), 'day')) return false;
    }
    return true;
  });
}

// ── Fetchers ────────────────────────────────────────────────────────────

async function fetchSIExpenses(filters: Partial<SIExpenseFilters>): Promise<SIExpense[]> {
  await delay();
  return applyExpenseFilters(expensesStore, filters);
}

async function fetchSummary(): Promise<CashierSummary> {
  await delay(150);
  const today = dayjs().format('YYYY-MM-DD');
  const pendingExpenses = expensesStore.filter((e) => e.status === 'Pending').length;
  const todaysPaid = historyStore.filter((h) => dayjs(h.paidDate).format('YYYY-MM-DD') === today);
  return {
    pendingExpenses,
    todaysPayments: todaysPaid.length,
    todaysPaymentAmount: todaysPaid.reduce((sum, h) => sum + h.amount, 0),
  };
}

async function fetchPaymentHistory(filters: Partial<PaymentHistoryFilters>): Promise<PaymentHistoryRecord[]> {
  await delay();
  return applyHistoryFilters(historyStore, filters);
}

async function markExpensePaid(payload: MarkPaidPayload): Promise<SIExpense> {
  await delay(400);
  const idx = expensesStore.findIndex((e) => e.id === payload.expenseId);
  if (idx === -1) throw new Error('Expense not found');

  const receiptNo = `RCPT-${5000 + payload.expenseId}`;
  const updated: SIExpense = {
    ...expensesStore[idx],
    status: 'Paid',
    paymentDate: payload.paymentDate,
    remarks: payload.remarks || null,
    cashierName: 'Current Cashier',
    receiptNo,
  };
  expensesStore = [...expensesStore.slice(0, idx), updated, ...expensesStore.slice(idx + 1)];

  historyStore = [
    {
      id: updated.id,
      receiptNo,
      expenseNo: updated.expenseNo,
      salesInvoice: updated.salesInvoice,
      client: updated.client,
      contactPerson: updated.contactPerson,
      amount: updated.expenseAmount,
      expenseType: updated.expenseType,
      paidDate: payload.paymentDate,
      cashier: 'Current Cashier',
      remarks: payload.remarks || null,
    },
    ...historyStore,
  ];

  return updated;
}

// ── Hooks ───────────────────────────────────────────────────────────────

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

export const cashierLookups = {
  clients: MOCK_CLIENTS,
  cashiers: MOCK_CASHIERS,
};
