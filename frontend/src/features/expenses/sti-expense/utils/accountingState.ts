export type AccountingState = 'PENDING' | 'PARTIAL' | 'POSTED';

export const STATE_META: Record<AccountingState, { label: string; color: string }> = {
  PENDING: { label: 'Pending Voucher', color: 'orange' },
  PARTIAL: { label: 'Partially Posted', color: 'blue' },
  POSTED: { label: 'Fully Posted', color: 'green' },
};

export function getAccountingState(r: {
  postedAmount: number;
  remainingAmount: number;
}): AccountingState {
  if (Number(r.remainingAmount) <= 0.01) return 'POSTED';
  return Number(r.postedAmount) > 0 ? 'PARTIAL' : 'PENDING';
}