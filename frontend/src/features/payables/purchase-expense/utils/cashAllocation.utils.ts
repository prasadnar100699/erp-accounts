// src/features/payables/purchase-expense/utils/cashAllocation.utils.ts
import type { CashAllocationStatus, PendingAllocation } from '../types/cashAllocation.types';

const STATUS_CONFIG: Record<CashAllocationStatus, { label: string; color: string }> = {
  PAID: { label: 'Paid', color: 'green' },
  EXPENSE_BOOKED: { label: 'Expense Booked', color: 'purple' },
  CASH_PAID: { label: 'Cash Paid', color: 'blue' },
};

export function getCashAllocationStatusLabel(status: CashAllocationStatus): string {
  return STATUS_CONFIG[status]?.label ?? status;
}

export function getCashAllocationStatusColor(status: CashAllocationStatus): string {
  return STATUS_CONFIG[status]?.color ?? 'default';
}

/** The voucher number relevant to the row's current status, if any. */
export function getCashAllocationVoucherNumber(row: PendingAllocation): string | null {
  if (row.status === 'PAID') return row.paymentVoucherNumber ?? null;
  if (row.status === 'EXPENSE_BOOKED') return row.expenseVoucherNumber ?? null;
  return null;
}