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