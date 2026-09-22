import api from '@/lib/api';
import type { PendingAllocation } from '../types/cashAllocation.types';

/** Returns the payment id linked to an expense, or null when no payment exists yet. */
export async function getPaymentIdForExpense(expenseId: number): Promise<number | null> {
  const res = await api.get(`/purchase-expense-payments/check/${expenseId}`);
  return res.data?.payment_id != null ? Number(res.data.payment_id) : null;
}

export async function generateBankSlip(paymentId: number): Promise<void> {
  await api.post(`/purchase-expense-payments/${paymentId}/generate-bank-slip`);
}

export async function fetchBankSlipPdf(paymentId: number): Promise<Blob> {
  const res = await api.get(`/purchase-expense-payments/${paymentId}/bank-slip`, {
    responseType: 'blob',
  });
  return new Blob([res.data]);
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