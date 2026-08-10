// src/features/expense/components/expenseJournal.utils.ts
//
// Shared helpers extracted from the NewJournalVoucher.tsx pattern so both
// the standalone Journal Voucher screen and this Expense Journal Entry
// modal can use identical formatting / filtering / totals logic without
// duplicating it.

import type { AccountOption, JournalLine, JournalTotals } from '../types/expenseJournal.types';

/** Same balance formatter used by NewJournalVoucher.tsx. */
export const formatBalance = (balance: number, currency: string): string => {
  const absValue = Math.abs(balance);
  return `${balance < 0 ? '-' : ''}${currency} ${absValue.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export const formatAmount = (value: number): string =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Only posting (leaf) accounts are selectable — group accounts are
 * hidden. Identical filter to NewJournalVoucher.tsx.
 */
export const filterPostingAccounts = (accounts: AccountOption[]): AccountOption[] =>
  accounts.filter((a) => a && typeof a === 'object' && a.allow_posting && !a.is_group);

export const createEmptyLine = (key: string, drCr: 'Dr' | 'Cr' = 'Dr'): JournalLine => ({
  key,
  drCr,
  accountId: '',
  accountName: '',
  accountCode: '',
  amount: 0,
  narration: '',
});

export const createDefaultLines = (): JournalLine[] => [
  createEmptyLine('1', 'Dr'),
  createEmptyLine('2', 'Cr'),
];

export const getNextLineKey = (lines: JournalLine[]): string =>
  (Math.max(0, ...lines.map((l) => parseInt(l.key || '0', 10))) + 1).toString();

export const calculateTotals = (lines: JournalLine[]): JournalTotals => {
  const totalDebit = lines.reduce((sum, l) => sum + (l.drCr === 'Dr' ? l.amount : 0), 0);
  const totalCredit = lines.reduce((sum, l) => sum + (l.drCr === 'Cr' ? l.amount : 0), 0);
  const difference = Math.abs(totalDebit - totalCredit);
  return {
    totalDebit,
    totalCredit,
    difference,
    isBalanced: difference < 0.01,
  };
};

/**
 * Additional rule specific to the Expense Journal Entry modal: the total
 * Debit can never exceed the source Expense Amount.
 */
export const exceedsExpenseAmount = (totalDebit: number, expenseAmount: number): boolean =>
  totalDebit > expenseAmount + 0.001;

/**
 * Draft voucher number for Cash Payment vouchers.
 * Format: CR_XXXXXX_YYYY  (e.g. CR_000003_2026)
 * The real number is issued by the backend on Post; this is UI-only.
 */
export const generateDraftVoucherNumber = (expenseNo: string): string => {
  const year = new Date().getFullYear();
  // Pull trailing digits from the expense number (STI_003 → 000003)
  const digits = (expenseNo.match(/\d+/g) || ['0']).join('').padStart(6, '0').slice(-6);
  return `CR_${digits}_${year}`;
};