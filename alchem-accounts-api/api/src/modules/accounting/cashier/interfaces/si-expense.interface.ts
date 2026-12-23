// src/modules/accounting/cashier/interfaces/si-expense.interface.ts
//
// Shape returned by CashierRepository's raw QueryBuilder select. This is an
// internal contract between the repository and service layers only -- it is
// already aliased to business-friendly names at the SQL level (see
// CashierRepository), but is still considered internal because it has not
// yet been through response-shape/typing normalization (e.g. decimal
// strings -> numbers, Date -> ISO date string) done by CashierService.

export interface SiExpenseRaw {
  id: number;
  expenseNo: string | null;
  salesInvoiceNo: string | null;
  clientId: number | null;
  clientName: string | null;
  contactPerson: string | null;
  expenseAmount: string | number | null;
  expenseType: string | null;
  status: string | null;
  accountingStatus?: string | null;
  paymentStatus?: string | null;
  createdDate: Date | string | null;
  invoiceDate: Date | string | null;
  r1: string | null;
  r2: string | null;
  postedAmount?: string | number | null;
  remainingAmount?: string | number | null;
  voucherNumber?: string | null;
  paidByName?: string | null;
  receiptNo?: string | null;
  remarks?: string | null;
}

export interface PaginatedRaw<T> {
  rows: T[];
  total: number;
}

// Raw shape returned by CashierRepository.findExpenseById -- used only to
// validate + build the sti_expense_details snapshot for Confirm Payment.
export interface ExpenseForConfirmationRaw {
  id: number;
  expenseNo: string | null;
  salesInvoiceId: number | null;
  salesInvoiceNo: string | null;
  companyKey: string | null;
  clientId: number | null;
  clientName: string | null;
  contactPersonId: number | null;
  contactPersonName: string | null;
  expenseAmount: string | number | null;
  expenseType: string | null;
  invoiceStatus: string | null;
  approvalStatus: string | null;
  r1: string | null;
  r2: string | null;
}

// Payload the repository persists into sti_expense_details (Accounts DB).
export interface CreateStiExpenseDetailsPayload {
  expenseId: number;
  expenseNo: string;
  salesInvoiceId: number | null;
  salesInvoiceNo: string;
  companyKey: string;
  clientId: number | null;
  clientName: string;
  contactPersonId: number | null;
  contactPersonName: string;
  expenseAmount: number;
  expenseType: string;
  expenseStatus: string;
  paymentDate: string;
  remarks: string | null;
  receiptNo: string | null;
  paidBy: number;
  paidByName: string;
  paymentStatus: string;
  sourceSystem: string;
  sourceExpenseId: number | null;
  createdAt?: Date;
  updatedAt?: Date;
  r1: string | null;
  r2: string | null;
}

export interface SiExpenseDetailRaw {
  id: number;
  expenseId: number;
  expenseNo: string;
  salesInvoiceId: number | null;
  salesInvoiceNo: string | null;
  companyKey: string | null;
  clientId: number | null;
  clientName: string | null;
  contactPersonId: number | null;
  contactPersonName: string | null;
  expenseAmount: string | number | null;
  postedAmount: string | number | null;
  remainingAmount: string | number | null;
  expenseType: string | null;
  expenseStatus: string | null;
  paymentDate: Date | string | null;
  remarks: string | null;
  r1: string | null;
  r2: string | null;
  journalEntryId: number | null;
  voucherNumber: string | null;
  accountingStatus: string | null;
  postedBy: number | null;
  postedByName: string | null;
  postedAt: Date | string | null;
  accountingNarration: string | null;
  receiptNo: string | null;
  paidBy: number | null;
  paidByName: string | null;
  paymentStatus: string | null;
  sourceSystem: string | null;
  sourceExpenseId: number | null;
  createdAt: Date | string | null;
  updatedAt: Date | string | null;
}

export interface SiExpenseAuditRaw {
  id: number;
  expenseId: number;
  journalEntryId: number;
  voucherNumber: string;
  voucherDate: Date | string;
  fiscalPeriodId: number;
  bookedAmount: string | number;
  remainingAmount: string | number;
  totalDebit: string | number;
  totalCredit: string | number;
  narration: string | null;
  entryStatus: string | null;
  accountingStatus: string | null;
  postedBy: number | null;
  postedByName: string | null;
  receivedByName: string | null;
  ledgerName: string | null;
  referenceType: string | null;
  referenceId: number | null;
  remarks: string | null;
  createdAt: Date | string | null;
}

export interface VoucherPrintRaw {
  auditId: number;
  expenseId: number;
  journalEntryId: number;
  voucherNumber: string;
  voucherDate: Date | string;
  bookedAmount: string | number;
  narration: string | null;
  receivedByName: string | null;
  postedByName: string | null;
  ledgerName: string | null;
  currency: string | null;
}