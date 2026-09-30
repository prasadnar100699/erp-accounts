import api from '@/lib/api';
import { getPendingCashAllocations } from '@/features/payables/purchase-expense/api/purchaseExpensePaymentApi';
import type { PendingAllocation } from '@/features/payables/purchase-expense/types/cashAllocation.types';

export type PurchaseCashExpense = PendingAllocation;

/** ALL cash purchase expenses with status (NOT_PAID / CASH_PAID / PAID). */
export async function getPurchaseCashExpenses(
  companyKey: number,
): Promise<PurchaseCashExpense[]> {
  return getPendingCashAllocations(companyKey);
}

export async function confirmCashPayment(payload: {
  expense_id: number;
  payment_date?: string;
  remarks?: string;
  ledger_account_id?: number;
}) {
  const { data } = await api.post('/purchase-expense-payments/cash', payload);
  return data;
}