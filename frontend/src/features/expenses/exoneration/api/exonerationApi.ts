import api from '@/lib/api';
import { getPurchaseExpenses } from '@/features/payables/purchase-expense/api/purchaseExpenseApi';
import type { PurchaseExpense } from '@/features/payables/purchase-expense/types/purchaseExpense.types';
import type { FilterQuery } from '@/features/payables/purchase-expense/types/filters.types';

export async function getExonerations(
  companyKey: number | null,
  query: FilterQuery = {},
): Promise<PurchaseExpense[]> {
  const res = await getPurchaseExpenses(companyKey, {
    ...query,
    type: 'Exoneration',
  });
  return (res.items ?? []).filter((item) => item.type === 'Exoneration');
}

export async function getPaymentIdForExoneration(
  exonerationId: number,
): Promise<number | null> {
  const res = await api.get(`/exoneration-payments/check/${exonerationId}`);
  return res.data?.payment_id != null ? Number(res.data.payment_id) : null;
}

export async function fetchExonerationVoucherPdf(
  paymentId: number,
): Promise<Blob> {
  const res = await api.get(`/exoneration-payments/${paymentId}/pdf`, {
    responseType: 'blob',
  });
  return new Blob([res.data]);
}

export type BookExonerationExpensePayload = {
  exoneration_id: number;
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

export async function bookExonerationExpense(
  payload: BookExonerationExpensePayload,
) {
  const res = await api.post('/exoneration-payments/book-expense', payload);
  return res.data;
}

export type CreateExonerationPaymentPayload = {
  exoneration_id: number;
  payment_mode: string;
  ledger_account_id: number;
  reference_no?: string;
  narration?: string;
  fiscal_period_id?: number;
  lines?: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
};

export async function createExonerationPayment(
  payload: CreateExonerationPaymentPayload,
) {
  const res = await api.post('/exoneration-payments', payload);
  return res.data;
}
