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
    expenseId: Number(raw.expenseId ?? raw.expense_id),
    companyKey: toNumOrNull(raw.companyKey ?? raw.company_key),
    currencyKey: toNumOrNull(raw.currencyKey ?? raw.currency_key),
    userId: toNumOrNull(raw.userId ?? raw.user_id),
    bankKey: toNumOrNull(raw.bankKey ?? raw.bank_key),
    parameterKeys: raw.parameterKeys ?? raw.parameter_keys,
    amount: raw.amount != null ? Number(raw.amount) : null,
    chequeAmount: raw.chequeAmount != null ? Number(raw.chequeAmount) : null,
    outstandingAmount:
      raw.outstandingAmount != null ? Number(raw.outstandingAmount) : undefined,

    // new field (backend may return snake_case or camelCase)
    reimbursementStatus:
      raw.reimbursementStatus ?? raw.reimbursement_status ?? null,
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