import type { Dmc } from '../types/dmc.types';

export const isDmcBooked = (rec: Dmc): boolean => !!rec.dmcBooked;

export const isDmcCash = (rec: Dmc): boolean =>
  (rec.modeOfPayment || '').toUpperCase() === 'CASH';

export const isDmcAllocated = (rec: Dmc): boolean =>
  !!rec.dmcAllocated || (!!rec.paymentId && Number(rec.paymentId) > 0);

/** Voucher is downloadable once the expense is booked (and, for cash DMCs, also allocated). */
export const isDmcVoucherReady = (rec: Dmc): boolean =>
  isDmcBooked(rec) && (!isDmcCash(rec) || isDmcAllocated(rec));