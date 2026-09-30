import type {
  PurchaseExpense,
  PurchaseExpenseFilters,
} from '../types/purchaseExpense.types';

/** True when the expense currency differs from the company's local currency. */
export const isForeignCurrency = (e: PurchaseExpense): boolean =>
  !!e.currencyCode && !!e.localCurrency && e.currencyCode !== e.localCurrency;

export const getReimbursementLabel = (e: PurchaseExpense): string =>
  e.reimbursementStatus ?? (e.isReimbursementClaim ? 'Reimbursable' : 'Normal');

export const getReimbursementTagColor = (value: string): string => {
  if (value === 'Reimbursable' || value === 'Fully Reimbursable') return 'green';
  if (value === 'Partially Reimbursable') return 'orange';
  return 'default';
};

export const hasPaymentMade = (rec: PurchaseExpense): boolean =>
  ['PAID'].includes((rec.paymentStatus || rec.status || '').toUpperCase()) ||
  (!!rec.paymentId && Number(rec.paymentId) > 0);

export const isExpenseBooked = (rec: PurchaseExpense): boolean =>
  !!rec.expenseBooked ||
  (rec.status || '').toUpperCase() === 'EXPENSE_BOOKED' ||
  hasPaymentMade(rec);

const matchesTransport = (e: PurchaseExpense, target: string): boolean => {
  const mode = (e.transportMode || '').toUpperCase();
  if (target === 'LOCAL')
    return e.isLocal !== false && (!mode || mode.includes('LOCAL'));
  return mode.includes(target);
};

export function filterPurchaseExpenses(
  list: PurchaseExpense[],
  search: string,
  filters: PurchaseExpenseFilters,
): PurchaseExpense[] {
  const q = search.trim().toLowerCase();

  return list.filter((e) => {
    if (q) {
      const hit =
        e.invoiceNumber?.toLowerCase().includes(q) ||
        e.invoiceOrVoucherNumber?.toLowerCase().includes(q) ||
        e.containerNo?.toLowerCase().includes(q) ||
        e.supportingAccountName?.toLowerCase().includes(q) ||
        e.remarks?.toLowerCase().includes(q) ||
        e.paymentMethod?.toLowerCase().includes(q) ||
        e.chequeNumber?.toLowerCase().includes(q) ||
        (e.type ?? '').toLowerCase().includes(q);
      if (!hit) return false;
    }

    // Type filter (Purchase Expense | Exoneration)
    if (
      filters.type != null &&
      filters.type !== 'ALL' &&
      (e.type ?? 'Purchase Expense') !== filters.type
    ) {
      return false;
    }

    if (
      filters.status !== 'ALL' &&
      (e.paymentStatus || e.status) !== filters.status
    ) {
      return false;
    }

    if (
      filters.paymentMethod !== 'ALL' &&
      !(e.paymentMethod || '').toUpperCase().includes(filters.paymentMethod)
    ) {
      return false;
    }

    if (
      filters.transportMode !== 'ALL' &&
      !matchesTransport(e, filters.transportMode)
    ) {
      return false;
    }

    if (filters.isReimbursement === 'YES') {
      const isClaim =
        e.isReimbursementClaim === true ||
        e.reimbursementStatus === 'Reimbursable' ||
        e.reimbursementStatus === 'Fully Reimbursable' ||
        e.reimbursementStatus === 'Partially Reimbursable';
      if (!isClaim) return false;
    } else if (filters.isReimbursement === 'NO') {
      const isNormal =
        !e.isReimbursementClaim &&
        (e.reimbursementStatus === 'Normal' ||
          e.reimbursementStatus === 'No Reimbursable' ||
          !e.reimbursementStatus);
      if (!isNormal) return false;
    }

    const day = e.date ? e.date.slice(0, 10) : null;
    if (filters.dateFrom && (!day || day < filters.dateFrom)) return false;
    if (filters.dateTo && (!day || day > filters.dateTo)) return false;

    return true;
  });
}

export function calcPurchaseExpenseTotals(list: PurchaseExpense[]) {
  return {
    totalAmount: list.reduce((s, e) => s + Number(e.amount ?? 0), 0),
    outstanding: list.reduce(
      (s, e) => s + Number(e.outstandingAmount ?? e.amount ?? 0),
      0,
    ),
  };
}