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
  createdDate: string;
  paymentDate?: string | null;
  remarks?: string | null;
  cashierName?: string | null;
  receiptNo?: string | null;
  r1?: string | null;
  r2?: string | null;
}

export interface PaymentHistoryRecord {
  id: number;
  sourceId: number;
  receiptNo: string;
  expenseNo: string;
  salesInvoice: string;
  client: string;
  contactPerson: string;
  amount: number;
  direction: 'IN' | 'OUT';
  expenseType: string;
  paidDate: string;
  cashier: string;
  receiverName?: string;
  remarks?: string | null;
  paymentModeId?: number | null;
  paymentMode?: string | null;
  paymentModeCategory?: string | null;
  ledgerAccountId?: number | null;
  referenceNo?: string | null;
  instrumentDate?: string | null;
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
  receiverName: string;
  narration?: string;
}
