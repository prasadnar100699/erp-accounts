// src/features/cashier/types/cashier.types.ts
//
// Business-facing types for the Cashier module.
// NOTE: Field names here are deliberately business-friendly (per spec) and
// must never leak internal accounting terms (STI, Commission, Against
// Invoice, etc). Map from the real API DTOs to this shape at the service
// boundary once a backend exists.

export type ExpenseStatus = 'Pending' | 'Paid' | 'Cancelled';

export interface SIExpense {
  id: number;
  expenseNo: string;
  salesInvoice: string;
  client: string;
  contactPerson: string;
  expenseAmount: number;
  expenseType: string;
  status: ExpenseStatus;
  createdDate: string; // ISO date
  // Populated only once paid
  paymentDate?: string | null;
  remarks?: string | null;
  cashierName?: string | null;
  receiptNo?: string | null;
  r1?: string | null;
  r2?: string | null;
}

export interface PaymentHistoryRecord {
  id: number;
  receiptNo: string;
  expenseNo: string;
  salesInvoice: string;
  client: string;
  contactPerson: string;
  amount: number;
  direction: 'IN' | 'OUT';
  expenseType: string;
  paidDate: string; // ISO date
  cashier: string;
  remarks?: string | null;
}

export interface SIExpenseFilters {
  search: string;
  status: ExpenseStatus | 'All';
  client: string | null;
  dateRange: [string, string] | null;
}

export interface PaymentHistoryFilters {
  search: string;
  client: string | null;
  cashier: string | null;
  dateRange: [string, string] | null;
}

export interface MarkPaidPayload {
  expenseId: number;
  paymentDate: string;
  remarks?: string;
}

export interface CashierSummary {
  pendingExpenses: number;
  todaysPayments: number;
  todaysPaymentAmount: number;
}
