import api from '@/lib/api';
import type {
  PurchaseExpense,
  PurchaseExpenseFilters,
  PurchaseExpenseListResponse,
} from '../types/purchaseExpense.types';

const toNumOrNull = (value: unknown): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

/** Handle MySQL bit(1) which can arrive as boolean, 0/1, or Buffer */
function toBool(value: unknown): boolean {
  if (value === true || value === 1 || value === '1') return true;
  if (typeof value === 'object' && value !== null && 'data' in (value as any)) {
    // Buffer-like: { type: 'Buffer', data: [0|1] }
    return Number((value as any).data?.[0]) === 1;
  }
  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(value)) {
    return value[0] === 1;
  }
  return false;
}

function normalizePurchaseExpense(raw: any): PurchaseExpense {
  const isReimbursementClaim = toBool(
    raw.isReimbursementClaim ?? raw.is_reimbursement_claim,
  );

  const reimbursementStatus =
    raw.reimbursementStatus ??
    raw.reimbursement_status ??
    (isReimbursementClaim ? 'Reimbursable' : 'Normal');

  const reimbursableAmount =
    raw.reimbursableAmount != null
      ? Number(raw.reimbursableAmount)
      : raw.reimbursable_amount != null
        ? Number(raw.reimbursable_amount)
        : isReimbursementClaim && raw.amount != null
          ? Number(raw.amount)
          : 0;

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

    isReimbursementClaim,
    reimbursementStatus,
    reimbursableAmount,

    expenseBooked: !!(raw.expenseBooked ?? raw.expense_booked),
    expenseVoucherNumber: raw.expenseVoucherNumber ?? raw.expense_voucher_number ?? null,
    expenseJournalEntryId:
      raw.expenseJournalEntryId != null
        ? Number(raw.expenseJournalEntryId)
        : raw.expense_journal_entry_id != null
          ? Number(raw.expense_journal_entry_id)
          : null,
  };
}

export async function getPurchaseExpenses(
  companyKey: number | null,
  _filters: PurchaseExpenseFilters,
): Promise<PurchaseExpenseListResponse> {
  const res = await api.get('/purchase-expenses', {
    params: {
      company_key: companyKey ?? undefined,
    },
  });

  const rawItems: any[] = Array.isArray(res.data)
    ? res.data
    : res.data?.items ?? [];
  const items = rawItems.map(normalizePurchaseExpense);

  return {
    items,
    total: items.length,
  };
}

export async function getPurchaseExpenseDetail(expenseId: number) {
  const res = await api.get(`/purchase-expenses/${expenseId}`);
  return normalizePurchaseExpense(res.data);
}