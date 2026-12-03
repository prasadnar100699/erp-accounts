import type { PurchaseExpense } from '../types/purchaseExpense.types';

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

export function calcPurchaseExpenseTotals(list: PurchaseExpense[]) {
  return {
    totalAmount: list.reduce((s, e) => s + Number(e.amount ?? 0), 0),
    outstanding: list.reduce(
      (s, e) => s + Number(e.outstandingAmount ?? e.amount ?? 0),
      0,
    ),
  };
}
