import api from '@/lib/api';
import type {
  PurchaseExpense,
  PurchaseExpenseListResponse,
} from '../types/purchaseExpense.types';
import type {
  FilterQuery,
  PurchaseExpenseFilterOptions,
} from '../types/filters.types';

const toNumOrNull = (value: unknown): number | null =>
  value === null || value === undefined || value === ''
    ? null
    : Number(value);

/** Handle MySQL bit(1) which can arrive as boolean, 0/1, or Buffer */
function toBool(value: unknown): boolean {
  if (value === true || value === 1 || value === '1') {
    return true;
  }

  if (
    typeof value === 'object' &&
    value !== null &&
    'data' in (value as any)
  ) {
    // Buffer-like: { type: 'Buffer', data: [0|1] }
    return Number((value as any).data?.[0]) === 1;
  }

  if (typeof Buffer !== 'undefined' && Buffer.isBuffer(value)) {
    return value[0] === 1;
  }

  return false;
}

function normalizePurchaseExpense(raw: any): PurchaseExpense {
  console.log('=== RAW PURCHASE EXPENSE ===');
  console.log(raw);

  console.log('=== PURCHASE EXPENSE IDS ===');
  console.log({
    expenseId: raw.expenseId,
    expense_id: raw.expense_id,
    purchaseExpenseId: raw.purchaseExpenseId,
    purchase_expense_id: raw.purchase_expense_id,
    id: raw.id,
    exonerationId: raw.exonerationId,
    exoneration_id: raw.exoneration_id,
  });

  const expenseId = Number(
    raw.expenseId ??
      raw.expense_id ??
      raw.purchaseExpenseId ??
      raw.purchase_expense_id ??
      raw.id ??
      0,
  );

  const isReimbursementClaim = toBool(
    raw.isReimbursementClaim ??
      raw.is_reimbursement_claim,
  );

  const reimbursementStatus =
    raw.reimbursementStatus ??
    raw.reimbursement_status ??
    (isReimbursementClaim
      ? 'Reimbursable'
      : 'Normal');

  const reimbursableAmount =
    raw.reimbursableAmount != null
      ? Number(raw.reimbursableAmount)
      : raw.reimbursable_amount != null
        ? Number(raw.reimbursable_amount)
        : isReimbursementClaim && raw.amount != null
          ? Number(raw.amount)
          : 0;

  const type: 'Purchase Expense' | 'Exoneration' =
    raw.type === 'Exoneration' ||
    raw.type === 'exoneration' ||
    raw.type === 'EXONERATION'
      ? 'Exoneration'
      : 'Purchase Expense';

  return {
    ...raw,

    /**
     * Normalized purchase expense ID.
     */
    expenseId,

    companyKey: toNumOrNull(
      raw.companyKey ??
        raw.company_key,
    ),

    currencyKey: toNumOrNull(
      raw.currencyKey ??
        raw.currency_key,
    ),

    userId: toNumOrNull(
      raw.userId ??
        raw.user_id,
    ),

    bankKey: toNumOrNull(
      raw.bankKey ??
        raw.bank_key,
    ),

    parameterKeys:
      raw.parameterKeys ??
      raw.parameter_keys,

    amount:
      raw.amount != null
        ? Number(raw.amount)
        : null,

    chequeAmount:
      raw.chequeAmount != null
        ? Number(raw.chequeAmount)
        : null,

    outstandingAmount:
      raw.outstandingAmount != null
        ? Number(raw.outstandingAmount)
        : raw.outstanding_amount != null
          ? Number(raw.outstanding_amount)
          : undefined,

    /**
     * Reimbursement
     */
    isReimbursementClaim,

    reimbursementStatus,

    reimbursableAmount,

    /**
     * Expense booking / accounting
     */
    expenseBooked: toBool(
      raw.expenseBooked ??
        raw.expense_booked ??
        (
          raw.expenseJournalEntryId ??
          raw.expense_journal_entry_id
        ) != null,
    ),

    expenseVoucherNumber:
      raw.expenseVoucherNumber ??
      raw.expense_voucher_number ??
      null,

    expenseJournalEntryId:
      raw.expenseJournalEntryId != null
        ? Number(raw.expenseJournalEntryId)
        : raw.expense_journal_entry_id != null
          ? Number(raw.expense_journal_entry_id)
          : null,

    accountingStatus:
      raw.accountingStatus ??
      raw.accounting_status ??
      raw.status ??
      'NOT_BOOKED',

    expenseJournalPosted: toBool(
      raw.expenseJournalPosted ??
        raw.expense_journal_posted,
    ),

    expenseBookedAt:
      raw.expenseBookedAt ??
      raw.expense_booked_at ??
      null,

    expenseJournalPostedAt:
      raw.expenseJournalPostedAt ??
      raw.expense_journal_posted_at ??
      null,

    /**
     * Payment
     */
    paymentPosted: toBool(
      raw.paymentPosted ??
        raw.payment_posted,
    ),

    paymentStatus:
      raw.paymentStatus ??
      raw.payment_status ??
      null,

    paymentId:
      raw.paymentId != null
        ? Number(raw.paymentId)
        : raw.payment_id != null
          ? Number(raw.payment_id)
          : null,

    /**
     * Unified list type
     *
     * Purchase Expense | Exoneration
     */
    type,

    /**
     * Exoneration-specific fields
     */
    exonerationId:
      raw.exonerationId != null
        ? Number(raw.exonerationId)
        : raw.exoneration_id != null
          ? Number(raw.exoneration_id)
          : null,

    hasExoneration: toBool(
      raw.hasExoneration ??
        raw.has_exoneration,
    ),

    exonerationAmount:
      raw.exonerationAmount != null
        ? Number(raw.exonerationAmount)
        : raw.exoneration_amount != null
          ? Number(raw.exoneration_amount)
          : undefined,

    exonerationPenaltyAmount:
      raw.exonerationPenaltyAmount != null
        ? Number(raw.exonerationPenaltyAmount)
        : raw.exoneration_penalty_amount != null
          ? Number(raw.exoneration_penalty_amount)
          : undefined,

    exonerationExpiryDate:
      raw.exonerationExpiryDate ??
      raw.exoneration_expiry_date ??
      null,

    exonerationExpired: toBool(
      raw.exonerationExpired ??
        raw.exoneration_expired,
    ),

    exonerations:
      raw.exonerations ??
      undefined,
  };
}

export async function getPurchaseExpenses(
  companyKey: number | null,
  query: FilterQuery = {},
): Promise<PurchaseExpenseListResponse> {
  const res = await api.get('/purchase-expenses', {
    params: {
      ...query,
      company_key:
        companyKey ?? undefined,
    },
  });

  const rawItems: any[] = Array.isArray(res.data)
    ? res.data
    : res.data?.items ?? [];

  const items = rawItems.map(
    normalizePurchaseExpense,
  );

  return {
    items,
    total: items.length,
  };
}

export async function getPurchaseExpenseFilterOptions(
  companyKey: number,
): Promise<PurchaseExpenseFilterOptions> {
  const res = await api.get('/purchase-expenses/filter-options', {
    params: { company_key: companyKey },
  });
  return res.data;
}

export async function getPurchaseExpenseDetail(
  expenseId: number,
) {
  const res = await api.get(
    `/purchase-expenses/${expenseId}`,
  );

  return normalizePurchaseExpense(
    res.data,
  );
}