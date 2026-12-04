import dayjs from 'dayjs';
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

  // Cash expenses are handled by Cashier – do not allow payment voucher from this screen
  if (record.cashPaid || normalizePaymentMode(record.paymentMode) === 'CASH') {
    return 'Cash expense – handled by Cashier';
  }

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

/** Fixed tab = FIXED. Variable tab = VARIABLE plus MIXED / UNKNOWN so nothing is hidden. */
export const belongsToTab = (
  nature: ExpenseNature,
  tab: NatureTab,
  record?: { expenseMasterId?: number | null },
): boolean => {
  let resolved = nature;
  if (resolved === 'UNKNOWN' && record?.expenseMasterId) resolved = 'FIXED';
  return tab === 'FIXED' ? resolved === 'FIXED' : resolved !== 'FIXED';
};

export const natureTagColor = (n: ExpenseNature): string =>
  n === 'FIXED' ? 'geekblue' : n === 'VARIABLE' ? 'cyan' : n === 'MIXED' ? 'purple' : 'default';

export type PayModeValue = 'BANK_TRANSFER' | 'CHEQUE' | 'CASH';

/** Maps whatever HRMS stores (e.g. "Bank Transfer", "BANK", "Cheque") to the payment modal's modes. */
export function normalizePaymentMode(raw?: string | null): PayModeValue | null {
  const s = String(raw ?? '').toUpperCase().replace(/[\s-]+/g, '_');
  if (!s) return null;
  if (s.includes('CHEQUE') || s.includes('CHECK')) return 'CHEQUE';
  if (s.includes('CASH')) return 'CASH';
  if (s.includes('BANK') || s.includes('TRANSFER') || s.includes('NEFT') || s.includes('RTGS'))
    return 'BANK_TRANSFER';
  return null;
}

export const paymentModeLabel = (raw?: string | null): string => {
  if (!raw) return '—';
  if (raw === 'MIXED') return 'Mixed';
  return raw
    .toLowerCase()
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
};

export const paymentModeTagColor = (raw?: string | null): string => {
  switch (normalizePaymentMode(raw)) {
    case 'BANK_TRANSFER': return 'blue';
    case 'CHEQUE': return 'gold';
    case 'CASH': return 'green';
    default: return raw === 'MIXED' ? 'purple' : 'default';
  }
};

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

// ───────────────────────────── Filters ─────────────────────────────

export type ExpenseFilters = {
  nature: 'ALL' | NatureTab;
  accounting: 'ALL' | 'BOOKED' | 'NOT_BOOKED';
  payment: 'ALL' | 'PAID' | 'UNPAID';
  status: 'ALL' | 'OPEN' | 'OVERDUE' | 'CLOSED'; // advances only
  employeeId: number | null;
  from: string | null; // YYYY-MM-DD
  to: string | null;
};

const todayYmd = () => dayjs().format('YYYY-MM-DD');

export const defaultFilters: ExpenseFilters = {
  nature: 'ALL',
  accounting: 'ALL',
  payment: 'ALL',
  status: 'ALL',
  employeeId: null,
  from: null,
  to: null,
};

export const isDefaultFilters = (f: ExpenseFilters) =>
  (Object.keys(defaultFilters) as (keyof ExpenseFilters)[]).every(
    (k) => f[k] === defaultFilters[k],
  );

/** Every filter except nature (used for the nature counts). */
export function applyBaseFilters(
  kind: 'advance' | 'claim',
  rows: any[],
  f: ExpenseFilters,
): any[] {
  return rows.filter((r) => {
    if (f.accounting === 'BOOKED' && !r.expenseBooked) return false;
    if (f.accounting === 'NOT_BOOKED' && r.expenseBooked) return false;
    const paid = r.paymentPosted || r.cashPaid;
    if (f.payment === 'PAID' && !paid) return false;
    if (f.payment === 'UNPAID' && paid) return false;
    if (f.employeeId != null && Number(r.employeeId) !== f.employeeId) return false;
    if (kind === 'advance' && f.status !== 'ALL') {
      const s = r.closed ? 'CLOSED' : r.overdue ? 'OVERDUE' : 'OPEN';
      if (s !== f.status) return false;
    }
    if (f.from || f.to) {
      const raw = kind === 'advance' ? r.createdOn : r.claimDate;
      if (!raw) return false;
      const d = dayjs(raw).format('YYYY-MM-DD');
      if (f.from && d < f.from) return false;
      if (f.to && d > f.to) return false;
    }
    return true;
  });
}