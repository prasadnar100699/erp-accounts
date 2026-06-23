// frontend/src/types/accounting.types.ts

export enum ReceiptStatus {
  Draft = 'Draft',
  Posted = 'Posted',
  Reversed = 'Reversed',
}

export enum ReceiptMode {
  CASH = 'CASH',
  BANK_TRANSFER = 'BANK_TRANSFER',
  UPI = 'UPI',
  CHEQUE = 'CHEQUE',
  DD = 'DD',
  OTHERS = 'OTHERS',
}

export enum LedgerGroup {
  CASH_BANK = 'CASH_BANK',       // for "Received Into"
  INCOME = 'INCOME',
  SUPPLIER = 'SUPPLIER',
  OTHER = 'OTHER',
  ALL = 'ALL',
}

// Optional – if you want stronger typing for form / API
export interface ManualReceipt {
  id: string | number;
  receipt_no: string;
  date: string;
  received_into: string;        // ledger name or id
  received_into_name?: string;
  from_ledger: string;
  from_name?: string;
  amount: number;
  mode: ReceiptMode;
  type: 'Income' | 'Supplier Refund' | 'Miscellaneous';
  narration: string;
  status: ReceiptStatus;
  // ... attachment?, cheque_ref_no?, etc.
}

export interface ManualReceiptSummary {
  totalMonth: number;
  totalToday: number;
  byMode: Partial<Record<ReceiptMode, number>>;
  // ... more if needed
}

// Zod schema can stay in separate file or here
// export const ManualReceiptVoucherSchema = z.object({...});