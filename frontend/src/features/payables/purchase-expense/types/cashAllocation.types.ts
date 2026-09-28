export type CashAllocationStatus = 'PAID' | 'EXPENSE_BOOKED' | 'CASH_PAID';

export type PendingAllocation = {
  paymentId: number;
  expenseId: number;
  invoiceNumber?: string | null;
  paymentDate?: string | null;
  payeeName?: string | null;
  amount: number;
  localAmount: number;
  currencyCode?: string | null;
  localCurrency?: string | null;
  cashLedgerId?: number | null;
  narration?: string | null;

  status: CashAllocationStatus;
  cashPaid: boolean;
  expenseBooked: boolean;
  expenseVoucherNumber?: string | null;
  isPosted: boolean;
  paymentVoucherNumber?: string | null;
};