export type CashEntryStatus = 'NOT_PAID' | 'CASH_PAID' | 'PAID';

export interface PendingAllocation {
  paymentId: number | null;          // null until cash is paid
  expenseId: number;
  invoiceNumber?: string | null;
  invoiceDate?: string | null;
  paymentDate?: string | null;
  amount: number;
  localAmount?: number | null;
  currencyCode?: string | null;
  localCurrency?: string | null;
  exchangeRate?: number | null;
  payeeName?: string | null;
  narration?: string | null;
  cashLedgerId?: number | null;
  cashTransactionId?: number | null;

  status: CashEntryStatus;
  cashPaid: boolean;
  cashAllocated: boolean;
  expenseBooked: boolean;
  expenseJournalPosted?: boolean;
  expenseVoucherNumber?: string | null;
  isPosted: boolean;
  paymentPosted?: boolean;
  paymentVoucherNumber?: string | null;
}