// src/features/cashier/types/cashVoucher.types.ts
//
// One unified row shape for EVERY cash transaction shown in the Cash Desk,
// regardless of which backend module it came from.

import type { SIExpense } from './cashier.types';

export type CashDirection = 'RECEIVE' | 'PAYMENT';

export type CashSourceType =
  | 'SI_EXPENSE'
  | 'PURCHASE_EXPENSE'
  | 'DMC'
  | 'PAYROLL'
  | 'CASH_SALES_INVOICE'
  | 'EMPLOYEE_ADVANCE'
  | 'EMPLOYEE_CLAIM';

/** Payment tab: PAID / UNPAID. Receive tab: RECEIVED / NOT_RECEIVED. */
export type CashStatus = 'PAID' | 'UNPAID' | 'RECEIVED' | 'NOT_RECEIVED';

export const STATUS_LABEL: Record<CashStatus, string> = {
  PAID: 'Paid',
  UNPAID: 'Unpaid',
  RECEIVED: 'Received',
  NOT_RECEIVED: 'Not Received',
};

/** green = settled, red = outstanding */
export const isSettled = (s: CashStatus) => s === 'PAID' || s === 'RECEIVED';

export interface CashVoucherRow {
  key: string; // `${sourceType}-${sourceId}`
  sourceType: CashSourceType;
  sourceId: number;
  direction: CashDirection;
  salesInvoiceNo?: string | null;
  /** Receipt/payment voucher generated when cash is received. */
  receiptNo?: string | null;
  contactPerson?: string | null;
  containerNo?: string | null;

  voucherNo: string;
  date: string; // ISO / YYYY-MM-DD
  voucherType: string; // display label
  department: string;
  amount: number;
  currency: string;
  /** Client / Supplier / Expense / Ledger */
  party: string;
  status: CashStatus;
  preparedBy: string | null;
  approvedBy: string | null;
  attachmentUrl: string | null;

  subtotalAmount?: number | null;
  discountAmount?: number | null;
  netAmount?: number | null;
  taxAmount?: number | null;

  /** Shape PaymentReceiptPrint already understands (only meaningful once settled). */
  receipt: SIExpense;
  /** Original row, for actions that need source-specific ids. */
  raw: unknown;

  attachments?: CashAttachment[];
}

/** Display label for the Type column (Cash Desk + History). */
export const SOURCE_LABEL: Record<CashSourceType, string> = {
  SI_EXPENSE: 'SI Expense',
  PURCHASE_EXPENSE: 'Purchase Expense',
  DMC: 'DMC',
  PAYROLL: 'Payroll',
  CASH_SALES_INVOICE: 'Cash Sales Invoice',
  EMPLOYEE_ADVANCE: 'Employee Advance',
  EMPLOYEE_CLAIM: 'Employee Claim',
};

export interface CashAttachment {
  documentKey: number;
  fileName: string;
  downloadUrl?: string;
}