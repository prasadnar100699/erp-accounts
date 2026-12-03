import api from '@/lib/api';
import type { PendingAllocation } from '../types/cashAllocation.types';
import type { FilterQuery } from '../types/filters.types';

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
  query: FilterQuery = {},
): Promise<PendingAllocation[]> {
  const res = await api.get('/purchase-expense-payments/cash/pending-allocation', {
    params: { ...query, company_key: companyKey },
  });

  const rawItems = Array.isArray(res.data)
    ? res.data
    : res.data?.data ?? res.data?.items ?? [];

  return rawItems.map((raw: any): PendingAllocation => {
    const paymentIdRaw = raw.paymentId ?? raw.payment_id;
    return {
      ...raw,
      paymentId: paymentIdRaw != null ? Number(paymentIdRaw) : null,
      expenseId: Number(raw.expenseId ?? raw.expense_id ?? 0),
      amount: Number(raw.amount ?? 0),
      localAmount:
        raw.localAmount != null || raw.local_amount != null
          ? Number(raw.localAmount ?? raw.local_amount)
          : null,
      exchangeRate:
        raw.exchangeRate != null ? Number(raw.exchangeRate) : null,
      status: (raw.status ?? 'NOT_PAID') as PendingAllocation['status'],
      cashPaid: !!raw.cashPaid,
      cashAllocated: !!raw.cashAllocated,
      expenseBooked: !!raw.expenseBooked,
      expenseJournalPosted: !!raw.expenseJournalPosted,
      isPosted: !!raw.isPosted,
      paymentPosted: !!raw.paymentPosted,
      invoiceNumber: raw.invoiceNumber ?? null,
      invoiceDate: raw.invoiceDate ?? null,
      paymentDate: raw.paymentDate ?? null,
      payeeName: raw.payeeName ?? null,
      currencyCode: raw.currencyCode ?? null,
      localCurrency: raw.localCurrency ?? null,
      cashLedgerId:
        raw.cashLedgerId != null ? Number(raw.cashLedgerId) : null,
      cashTransactionId:
        raw.cashTransactionId != null ? Number(raw.cashTransactionId) : null,
      expenseVoucherNumber: raw.expenseVoucherNumber ?? null,
      paymentVoucherNumber: raw.paymentVoucherNumber ?? null,
    };
  });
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
