// src/features/payables/purchase-expense/utils/cashAllocation.utils.ts
import type { CashEntryStatus, PendingAllocation } from '../types/cashAllocation.types';

const STATUS_CONFIG: Record<CashEntryStatus, { label: string; color: string }> = {
  NOT_PAID: { label: 'Cash not paid', color: 'default' },
  CASH_PAID: { label: 'Cash paid', color: 'processing' },
  PAID: { label: 'Allocated', color: 'success' },
};

export const getCashAllocationStatusLabel = (s: CashEntryStatus) =>
  STATUS_CONFIG[s]?.label ?? s;

export const getCashAllocationStatusColor = (s: CashEntryStatus) =>
  STATUS_CONFIG[s]?.color ?? 'default';

export const getCashAllocationVoucherNumber = (row: PendingAllocation) =>
  row.status === 'PAID' ? row.paymentVoucherNumber ?? null : null;