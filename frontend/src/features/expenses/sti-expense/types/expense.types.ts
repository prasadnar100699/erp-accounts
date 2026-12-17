// src/features/expense/types/expense.types.ts
//
// Read-only types for the Accountant-facing Expense module. Data source
// is sti_expense_details (Accounts DB) only -- never sti_invoice or
// sales_head directly. Field names mirror StiExpenseDetails one-to-one.

export type PaymentStatus = 'PAID' | 'PENDING' | 'CANCELLED';

export interface SIExpense {
  id: number;
  expenseId: number;
  expenseNo: string;
  salesInvoiceId: number | null;
  salesInvoiceNo: string;
  clientId: number | null;
  clientName: string;
  contactPerson: string;
  expenseAmount: number;
  postedAmount: number;
  remainingAmount: number;
  expenseType: string;
  expenseStatus: string;
  paymentDate: string | null;
  remarks: string | null;
  receiptNo: string | null;
  paidBy: number;
  paidByName: string;
  paymentStatus: PaymentStatus;
  sourceSystem: string;
  createdAt: string;
  updatedAt: string;
  r1?: string | null;
  r2?: string | null;
  accountingStatus: AccountingStatus;
  journalEntryId?: number | null;
  voucherNumber?: string | null;
}

export interface ExpenseFilters {
  search: string;
  status: PaymentStatus | 'All';
  client: string | null;
  dateRange: [string, string] | null;
}

export interface ExpenseStatistics {
  confirmedPayments: number;
  todaysExpenses: number;
  totalExpenseAmount: number;
  pendingAccounting: number;
}

export type AccountingStatus = 'PENDING' | 'PARTIAL' | 'POSTED';

export interface SIExpenseAuditEntry {
  id: number;
  journalEntryId: number;
  voucherNumber: string;
  voucherDate: string;
  fiscalPeriodId: number;
  bookedAmount: number;
  remainingAmount: number;
  totalDebit: number;
  totalCredit: number;
  narration: string | null;
  entryStatus: string;
  accountingStatus: AccountingStatus;
  postedBy: number | null;
  postedByName: string | null;
  receivedByName: string | null;   // ← new
  ledgerName: string | null;       // ← new
  remarks: string | null;
  createdAt: string;
}

export interface SIExpenseDetail extends SIExpense {
  postedAmount: number;
  remainingAmount: number;
  accountingNarration: string | null;
  postedAt: string | null;
  postedByName: string | null;
  contactPersonName?: string;
  auditEntries: SIExpenseAuditEntry[];
}

// also update the existing type:
export interface SIExpense {
  // … existing fields …
  accountingStatus: AccountingStatus;   // was 'PENDING' | 'POSTED'
}