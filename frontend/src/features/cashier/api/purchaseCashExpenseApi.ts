import api from '@/lib/api';

export interface PurchaseCashExpense {
  expenseId: number;
  invoiceNumber: string | null;
  invoiceOrVoucherNumber: string | null;
  date: string | null;
  supportingAccountName?: string;
  amount: number | null;
  currencyCode?: string;
  paymentMethod?: string;
  transportMode?: string;
  remarks?: string | null;
  containerNo?: string | null;
  status?: string;
  paymentStatus?: string;
  paymentId?: number | null;
}

export async function getPurchaseCashExpenses(companyKey?: number | null) {
  const { data } = await api.get('/purchase-expenses/cash', {
    params: companyKey != null ? { company_key: companyKey } : undefined,
  });
  // backend may return array or { items }
  return Array.isArray(data) ? data : (data?.items ?? data?.data ?? []);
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