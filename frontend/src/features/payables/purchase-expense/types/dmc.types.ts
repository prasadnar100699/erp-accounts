export type DmcReimbursementStatus =
  | 'Reimbursable'
  | 'Partially Reimbursable'
  | 'No Reimbursable';

export type DmcAccountingStatus =
  | 'NOT_BOOKED'
  | 'EXPENSE_BOOKED'
  | 'PAYMENT_ALLOCATED'
  | 'REIMBURSED';

export interface Dmc {
  dmcId: number;
  dmcNumber: string | null;
  dmcDate: string | null;
  entryDate: string | null;
  chequeDate: string | null;
  chequeNumber: string | null;
  companyKey: number | null;
  invoiceKey: number | null;
  modeOfPayment: string | null;
  totalAmount: number | null;
  userId: number | null;
  voucherNumber: string | null;
  bankKey: number | null;
  paymentPurpose: string | null;
  supplementDmcAmount: number | null;
  globalReimbursable: boolean;
  amountReturnDate: string | null;
  bankReturn: number | null;
  reimbursableAmount: number;
  reimbursementStatus: DmcReimbursementStatus | string;

  // Expense booking (Dr Expense / Cr DMC advance account)
  dmcBooked?: boolean;
  dmcExpenseVoucherNumber?: string | null;
  dmcJournalEntryId?: number | null;
  dmcExpenseBookedAt?: string | null;

  // Cash allocation (Dr Payee / Cr Cash) — only relevant when modeOfPayment is CASH
  dmcAllocated?: boolean;
  dmcAllocationVoucherNumber?: string | null;
  dmcAllocationJournalEntryId?: number | null;
  dmcAllocationBookedAt?: string | null;
  paymentId?: number | null;

  // Reimbursement JV
  reimbursementBooked?: boolean;
  reimbursementVoucherNumber?: string | null;
  reimbursementJournalEntryId?: number | null;
  reimbursementBookedAt?: string | null;
  reimbursementAmount?: number | null;

  cashPaid?: boolean;
  cashTransactionId?: number | null;
  cashPaidDate?: string | null;
  cashPaidByName?: string | null;

  accountingStatus?: DmcAccountingStatus | string;
}

export interface DmcListResponse {
  items: Dmc[];
  total: number;
}