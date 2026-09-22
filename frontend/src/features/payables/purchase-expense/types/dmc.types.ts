export type DmcReimbursementStatus =
  | 'Reimbursable'
  | 'Partially Reimbursable'
  | 'No Reimbursable';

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
}

export interface DmcListResponse {
  items: Dmc[];
  total: number;
}