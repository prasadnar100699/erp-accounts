import type {
  AdvanceExpense,
  ExpenseClaim,
  ExpenseNature,
} from '../types/employeeExpense.types';

export type NatureTab = 'FIXED' | 'VARIABLE';

export function rowKeyOf(kind: 'advance' | 'claim', id: number): string {
  return `${kind}-${id}`;
}

export function paymentBlockedReason(
  kind: 'advance' | 'claim',
  record: AdvanceExpense | ExpenseClaim,
): string | null {
  if (record.paymentPosted) return 'Payment voucher already posted';
  if (kind === 'claim' && !record.expenseBooked) {
    return 'Book the expense claim before creating the payment voucher';
  }
  const amount =
    kind === 'advance'
      ? (record as AdvanceExpense).approvedAmount
      : (record as ExpenseClaim).totalApprovedAmount;
  if (Number(amount ?? 0) <= 0) return 'Approved amount must be greater than zero';
  if (kind === 'advance' && (record as AdvanceExpense).currency?.toUpperCase() !== 'BIF') {
    return 'Only BIF payments are supported';
  }
  return null;
}

/**
 * Fixed tab    = FIXED
 * Variable tab = VARIABLE, plus MIXED / UNKNOWN so no entry is ever hidden.
 */
export const belongsToTab = (
  nature: ExpenseNature,
  tab: NatureTab,
  record?: { expenseMasterId?: number | null }
): boolean => {
  let resolved = nature;
  if (resolved === 'UNKNOWN' && record?.expenseMasterId) {
    resolved = 'FIXED';
  }
  return tab === 'FIXED' ? resolved === 'FIXED' : resolved !== 'FIXED';
};

export const natureTagColor = (n: ExpenseNature): string =>
  n === 'FIXED' ? 'geekblue' : n === 'VARIABLE' ? 'cyan' : n === 'MIXED' ? 'purple' : 'default';

export const statusTagColor = (status?: string | null): string => {
  const s = (status || '').toUpperCase();
  if (!s) return 'default';
  if (s.includes('REJECT') || s.includes('CANCEL')) return 'red';
  if (s.includes('PAID') || s.includes('DISBURSED') || s.includes('SETTLED')) return 'blue';
  if (s.includes('APPROVED') || s.includes('CLOSED') || s.includes('COMPLETE')) return 'green';
  if (s.includes('PENDING') || s.includes('SUBMIT') || s.includes('DRAFT')) return 'orange';
  return 'default';
};

const has = (v: unknown, q: string) => String(v ?? '').toLowerCase().includes(q);

export function filterAdvances(rows: AdvanceExpense[], search: string): AdvanceExpense[] {
  const q = search.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter(
    (r) =>
      has(r.advanceId, q) ||
      has(r.employeeName, q) ||
      has(r.expenseName, q) ||
      has(r.purpose, q) ||
      has(r.employeeId, q) ||
      has(r.advanceStatus, q) ||
      has(r.approvalStatus, q) ||
      has(r.expenseCategory, q),
  );
}

export function filterClaims(rows: ExpenseClaim[], search: string): ExpenseClaim[] {
  const q = search.trim().toLowerCase();
  if (!q) return rows;
  return rows.filter(
    (r) =>
      has(r.claimNo, q) ||
      has(r.employeeName, q) ||
      has(r.expenseName, q) ||
      has(r.purpose, q) ||
      has(r.employeeId, q) ||
      has(r.status, q),
  );
}

export const sum = (rows: any[], pick: (r: any) => number | null | undefined) =>
  rows.reduce((s, r) => s + Number(pick(r) ?? 0), 0);
