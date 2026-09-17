import api from '@/lib/api';
import type {
  PurchaseExpense,
  PurchaseExpenseFilters,
  PurchaseExpenseListResponse,
} from '../types/purchaseExpense.types';

const toNumOrNull = (value: unknown): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

function normalizePurchaseExpense(raw: any): PurchaseExpense {
  return {
    ...raw,
    expenseId: Number(raw.expenseId),
    companyKey: toNumOrNull(raw.companyKey),
    currencyKey: toNumOrNull(raw.currencyKey),
    userId: toNumOrNull(raw.userId),
    bankKey: toNumOrNull(raw.bankKey),
    parameterKeys: raw.parameterKeys,
    amount: raw.amount != null ? Number(raw.amount) : null,
    chequeAmount: raw.chequeAmount != null ? Number(raw.chequeAmount) : null,
    outstandingAmount:
      raw.outstandingAmount != null ? Number(raw.outstandingAmount) : undefined,
  };
}

export async function getPurchaseExpenses(
  companyKey: number | null,
  _filters: PurchaseExpenseFilters
): Promise<PurchaseExpenseListResponse> {
  const res = await api.get('/purchase-expenses', {
    params: {
      company_key: companyKey ?? undefined,
      // you can later pass more filters if the backend supports them
    },
  });

  const rawItems: any[] = Array.isArray(res.data) ? res.data : res.data?.items ?? [];
  const items = rawItems.map(normalizePurchaseExpense);

  return {
    items,
    total: items.length,
  };
}

export async function getPurchaseExpenseDetail(expenseId: number) {
  const res = await api.get(`/purchase-expenses/${expenseId}`);
  return res.data;
}