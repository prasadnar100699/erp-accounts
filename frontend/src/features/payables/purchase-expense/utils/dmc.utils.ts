import type { Dmc } from '../types/dmc.types';

export const isDmcBooked = (rec: Dmc): boolean => !!rec.dmcBooked;

export const isDmcCash = (rec: Dmc): boolean =>
  (rec.modeOfPayment || '').toUpperCase() === 'CASH';

export const isDmcAllocated = (rec: Dmc): boolean =>
  !!rec.dmcAllocated || (!!rec.paymentId && Number(rec.paymentId) > 0);

/** Voucher is downloadable once the expense is booked (and, for cash DMCs, also allocated). */
export const isDmcVoucherReady = (rec: Dmc): boolean =>
  isDmcBooked(rec) && (!isDmcCash(rec) || isDmcAllocated(rec));

export type DmcCashStatus = 'NOT_PAID' | 'CASH_PAID' | 'PAID';

export function getDmcCashStatus(rec: Dmc): DmcCashStatus {
  if (isDmcAllocated(rec)) return 'PAID';
  if (rec.cashPaid) return 'CASH_PAID';
  return 'NOT_PAID';
}

export function getDmcCashStatusLabel(s: DmcCashStatus): string {
  if (s === 'PAID') return 'Allocated';
  if (s === 'CASH_PAID') return 'Cash paid';
  return 'Cash not paid';
}

export function getDmcCashStatusColor(s: DmcCashStatus): string {
  if (s === 'PAID') return 'success';
  if (s === 'CASH_PAID') return 'processing';
  return 'default';
}