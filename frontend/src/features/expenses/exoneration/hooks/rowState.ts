import type { PurchaseExpense } from '@/features/payables/purchase-expense/types/purchaseExpense.types';

export type RowState = 'NOT_BOOKED' | 'IN_PROGRESS' | 'PAID' | 'CANCELLED';

export const ROW_STATES: Record<RowState, { label: string; hint: string; color: string }> = {
  NOT_BOOKED: { label: 'Not booked', hint: 'Exoneration not booked, no payment yet', color: '#fef9c3' },
  IN_PROGRESS: { label: 'In progress', hint: 'Booked or payment created, not yet paid', color: '#dbeafe' },
  PAID: { label: 'Paid', hint: 'Payment posted', color: '#dcfce7' },
  CANCELLED: { label: 'Cancelled', hint: 'Cancelled entry', color: '#e5e7eb' },
};

export const ROW_STATE_KEYS = Object.keys(ROW_STATES) as RowState[];

export function rowStateOf(r: PurchaseExpense): RowState {
  if (r.active != null && Number(r.active) === 0) return 'CANCELLED';
  if (r.paymentPosted === true || String(r.paymentStatus || '').toUpperCase() === 'PAID') return 'PAID';
  if (r.expenseBooked === true || r.paymentId != null) return 'IN_PROGRESS';
  return 'NOT_BOOKED';
}