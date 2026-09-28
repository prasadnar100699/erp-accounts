import api from '@/lib/api';
import type { PendingAllocation } from '../types/cashAllocation.types';

export async function getPaymentIdForExpense(expenseId: number): Promise<number | null> {
  const res = await api.get(`/purchase-expense-payments/check/${expenseId}`);
  return res.data?.payment_id != null ? Number(res.data.payment_id) : null;
}

export async function fetchVoucherPdf(paymentId: number): Promise<Blob> {
  const res = await api.get(`/purchase-expense-payments/${paymentId}/pdf`, {
    responseType: 'blob',
  });
  return new Blob([res.data]);
}

export async function getPendingCashAllocations(
  companyKey: number,
): Promise<PendingAllocation[]> {
  const res = await api.get('/purchase-expense-payments/cash/pending-allocation', {
    params: { company_key: companyKey },
  });
  return Array.isArray(res.data) ? res.data : res.data?.data ?? [];
}

export type BookExpensePayload = {
  expense_id: number;
  date: string;
  fiscal_period_id: number;
  narration: string;
  reference?: string;
  lines: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
};

export async function bookPurchaseExpense(payload: BookExpensePayload) {
  const res = await api.post('/purchase-expense-payments/book-expense', payload);
  return res.data;
}