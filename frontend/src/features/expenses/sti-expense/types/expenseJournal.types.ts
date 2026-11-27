// src/features/expenses/sti-expense/types/expenseJournal.types.ts
//
// Types for the Expense Journal Entry modal.
// Mirrors the shapes used by NewJournalVoucher.tsx so the two screens can
// share the same account-loading / journal-line utilities.

export interface JournalLine {
  key: string;
  drCr: 'Dr' | 'Cr';
  accountId: string;
  accountName: string;
  accountCode: string;
  amount: number;
  narration: string;
}

export interface AccountOption {
  id: string;
  code: string;
  name: string;
  type: string;
  currency?: string;
  allow_posting?: boolean;
  is_group?: boolean;
  balance?: number;
}

/**
 * Minimal read-only projection of the selected expense, used to populate
 * the modal header and to drive the "Debit must never exceed Expense
 * Amount" validation. Map from whatever expense list/detail shape the
 * Expense feature already has (e.g. SIExpense) into this at the call site.
 */
export interface ExpenseJournalSourceExpense {
  id: number | string;
  expenseNo: string;
  expenseDate: string; // ISO date string
  client: string;
  amount: number;
  status: string;
  /**
   * Default narration for the voucher, sourced from the expense's R2
   * remark (SIExpense.r2). Still editable in the modal — this only
   * seeds the field so the accountant doesn't retype it.
   */
  narration?: string | null;
}

/** Data needed to print one Cash Payment Voucher for a single booking. */
export interface AccountingVoucherPrintData {
  voucherNo: string;
  voucherDate: string;   // ISO date
  ledgerName: string;    // "Nature de la dépense" — expenseType, or a real ledger name once bookExpense returns line-level accounts
  amount: number;
  currency?: string;
  receivedByName: string;
  beneficiaryName: string;
  narration: string;
  expenseNo: string;
  preparedByName?: string;
}

export interface ExpenseJournalEntryModalProps {
  open: boolean;
  expense: ExpenseJournalSourceExpense | null;
  onClose: () => void;
  bookFn?: (
    id: number,
    payload: import('../api/expenseApi').BookExpenseRequest,
  ) => Promise<import('../api/expenseApi').BookExpenseResponse>;
  requireFullAmount?: boolean;
  /**
   * Called after a successful Save Draft / Post Voucher action.
   * Current phase is UI-only (no backend call), so this simply lets the
   * caller close/refresh whatever list opened the modal.
   */
  onSuccess?: (action: 'draft' | 'posted') => void;
}

export interface JournalTotals {
  totalDebit: number;
  totalCredit: number;
  difference: number;
  isBalanced: boolean;
}