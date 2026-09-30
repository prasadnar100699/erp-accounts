export type PurchaseExpenseStatus =
  | 'DRAFT'
  | 'NOT_BOOKED'
  | 'POSTED'
  | 'EXPENSE_BOOKED'
  | 'PAYMENT_CREATED'
  | 'BANK_SLIP_GENERATED'
  | 'PAID'
  | 'PARTIAL'
  | 'CANCELLED'
  | 'CASH';

export type PurchaseExpenseListItemType = 'Purchase Expense' | 'Exoneration';

export type ReimbursementStatus =
  | 'Reimbursable'
  | 'Normal'
  | 'No Reimbursable'
  | 'Fully Reimbursable'
  | 'Partially Reimbursable';

export interface PurchaseExpense {
  expenseId: number;
  accountType: string | null;
  active: number;
  amount: number | null;
  chequeAmount: number | null;
  chequeNumber: string | null;
  companyKey: number | null;
  containerNo: string | null;
  date: string | null;
  invoiceNumber: string | null;
  invoiceOrVoucherNumber: string | null;
  isReimbursementClaim: boolean | null;
  paymentMethod: string | null;
  remarks: string | null;
  supportingAccountsKey: string | null;
  transportMode: string | null;
  currencyKey: number | null;
  parameterKeys: string | null;
  userId: number | null;
  bankKey: number | null;

  // Joined / computed
  supportingAccountName?: string;
  currencyCode?: string;
  localCurrency?: string;
  bankName?: string | null;
  status?: PurchaseExpenseStatus | string;
  paymentStatus?: string;
  isLocal?: boolean;
  outstandingAmount?: number;
  outstandingAmountLocal?: number | null;
  amountLocal?: number | null;
  fxRate?: number | null;
  fxRateMissing?: boolean;
  paymentId?: number | null;
  reimbursementStatus?: ReimbursementStatus | string | null;
  reimbursableAmount?: number;

  // Unified list type (Purchase Expense | Exoneration)
  type?: PurchaseExpenseListItemType;

  // Exoneration fields (when type === 'Exoneration' or PE has linked exo)
  exonerationId?: number | null;
  hasExoneration?: boolean;
  exonerationAmount?: number;
  exonerationPenaltyAmount?: number;
  exonerationExpiryDate?: string | Date | null;
  exonerationExpired?: boolean;
  exonerations?: Array<{
    exonerationId: number;
    amount: number | null;
    checkNo?: string | null;
    date?: string | null;
    penaltyAmount?: number | null;
    penaltyCheckNo?: string | null;
    penaltyDate?: string | null;
    expiryDate?: string | null;
  }>;

  expenseBooked?: boolean;
  expenseVoucherNumber?: string | null;
  expenseJournalEntryId?: number | null;
  accountingStatus?: 'CANCELLED' | 'NOT_BOOKED' | 'EXPENSE_BOOKED' | 'POSTED' | string;
  expenseJournalPosted?: boolean;
  expenseBookedAt?: string | null;
  expenseJournalPostedAt?: string | null;
  paymentPosted?: boolean;
}

export interface PurchaseExpenseFilters {
  search: string;
  dateFrom: string | null;
  dateTo: string | null;
  status: PurchaseExpenseStatus | 'ALL';
  paymentMethod: string | 'ALL';
  transportMode: string | 'ALL';
  isReimbursement: 'ALL' | 'YES' | 'NO';
  type?: 'ALL' | PurchaseExpenseListItemType;
  page: number;
  pageSize: number;
}

export interface PurchaseExpenseListResponse {
  items: PurchaseExpense[];
  total: number;
}
