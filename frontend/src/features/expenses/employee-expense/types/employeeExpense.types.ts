export type ExpenseNature = 'FIXED' | 'VARIABLE' | 'MIXED' | 'UNKNOWN';

export interface EmployeeAttachment {
  documentKey: number;
  fileName: string;
}

export interface AdvanceExpenseLine {
  id: number;
  expenseMasterId?: number | null;
  expenseName: string | null;
  expenseType: string | null;
  paymentMode?: string | null;
  expenseDate: string | null;
  amount: number;
  currency: string | null;
  remark: string | null;
  attachmentName: string | null;
  attachmentPath: string | null;
}

export interface AdvanceExpense {
  id: number;
  advanceId: string | null;
  advanceStatus: string | null;
  approvalStatus: string | null;
  approvalDate: string | null;
  requestedAmount: number | null;
  approvedAmount: number;
  amountUtilised: number;
  outstandingBalance: number;
  currency: string;
  companyKey: number | null;
  createdOn: string | null;
  departmentId: number | null;
  employeeId: number | null;
  employeeName: string | null;
  purpose: string | null;
  description: string | null;
  expenseCategory: string | null;
  expenseMasterId: number | null;
  expenseName: string | null;
  closed: boolean;
  overdue: boolean;
  lineCount: number;
  fixedAmount: number;
  variableAmount: number;
  expenseNature: 'FIXED' | 'VARIABLE' | 'MIXED' | 'UNKNOWN';
  paymentMode?: string | null;
  attachments?: EmployeeAttachment[];
  /** HRMS payment_status updated by Cashier when cash is marked paid. */
  cashierStatus?: 'PAID' | 'PENDING';
  paymentStatus?: string | null;
  lines?: AdvanceExpenseLine[];
  expenseBooked?: boolean;
  expenseVoucherNumber?: string | null;
  expenseJournalEntryId?: number | null;
  expenseBookedAt?: string | null;
  accountingStatus?: 'NOT_BOOKED' | 'EXPENSE_BOOKED';
  paymentId?: number | null;
  paymentPosted?: boolean;
  paymentVoucherNumber?: string | null;
  paymentJournalEntryId?: number | null;
  cashPaid?: boolean;
  cashTransactionId?: number | null;
  cashPaidAt?: string | null;
  cashPaidAmount?: number | null;
  cashPaidBy?: number | null;
}

export interface ExpenseClaimLine {
  id: number;
  expenseMasterId?: number | null;
  expenseName: string | null;
  expenseType: string | null;
  paymentMode?: string | null;
  expenseCategory: string | null;
  expenseDate: string | null;
  description: string | null;
  originalCurrency: string | null;
  amountOriginal: number | null;
  amountBif: number;
  approvedAmountBif: number | null;
  receiptAttached: boolean;
  attachmentFileName: string | null;
  attachmentPath: string | null;
}

export interface ExpenseClaim {
  id: number;
  claimNo: string | null;
  claimDate: string | null;
  status: string | null;
  purpose: string | null;
  expenseName?: string | null; // <--- Add this field returned by the API
  companyKey: number | null;
  departmentId: number | null;
  employeeId: number | null;
  employeeName?: string | null;
  approvedBy?: number | null;
  approverId?: number | null;
  approvedDate: string | null;
  rejectionReason?: string | null;
  totalClaimAmount: number;
  totalApprovedAmount: number | null;
  createdOn: string | null;
  lineCount: number;
  fixedAmount: number;
  variableAmount: number;
  expenseNature: ExpenseNature;
  paymentMode?: string | null;
  attachments?: EmployeeAttachment[];
  /** HRMS payment_status updated by Cashier when cash is marked paid. */
  cashierStatus?: 'PAID' | 'PENDING';
  paymentStatus?: string | null;
  lines?: ExpenseClaimLine[];
  expenseBooked?: boolean;
  expenseVoucherNumber?: string | null;
  expenseJournalEntryId?: number | null;
  expenseBookedAt?: string | null;
  accountingStatus?: 'NOT_BOOKED' | 'EXPENSE_BOOKED';
  paymentId?: number | null;
  paymentPosted?: boolean;
  paymentVoucherNumber?: string | null;
  paymentJournalEntryId?: number | null;
  cashPaid?: boolean;
  cashTransactionId?: number | null;
  cashPaidAt?: string | null;
  cashPaidAmount?: number | null;
  cashPaidBy?: number | null;
}

export interface EmployeePaymentVoucher {
  paymentId: number;
  voucherNumber: string | null;
  kind: 'advance' | 'claim';
  recordId: number;
  refNo: string | null;
  employeeId: number | null;
  employeeName: string | null;
  expenseName: string | null;
  purpose: string | null;
  paymentMode: string | null; // CASH | BANK_TRANSFER | CHEQUE
  referenceNo: string | null;
  amount: number;
  currency: string;
  narration: string | null;
  paymentDate: string | null;
  lines: Array<{ code: string | null; name: string | null; debit: number; credit: number }>;
}

export type EmployeeExpenseKind = 'advance' | 'claim';
