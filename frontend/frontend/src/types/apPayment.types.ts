// frontend/src/types/apPayment.types.ts
// Mirrors the CURRENT backend responses in ap.service.ts. Do not add fields here
// until the backend returns them (see docs/backend-dependencies.md).

/** Values written today. `string` keeps unknown/legacy values from breaking the UI. */
export type ApPaymentStatus =
  | 'READY_FOR_PAYMENT'
  | 'PAYMENT_CREATED'
  | 'BANK_SLIP_CREATED'
  | 'BANK_SLIP_GENERATED'
  | 'IN_PROCESS'
  | 'PAID'
  | (string & {});

/** GET /ap/supplier-payments  (SupplierPaymentResponse) */
export interface SupplierPaymentListItem {
  id: number;
  ref: string;                    // invoice number (or PV-xxxxxx fallback)
  date: string | null;
  supplier_name: string;
  bank_name: string;              // ledger "Name (Code)" or bank name
  payment_mode: string;
  amount: number;                 // == foreign_amount
  currency: string;
  foreign_amount: number;
  exchange_rate: number | null;
  payment_fx_rate?: number | null;
  invoice_fx_rate?: number | null;
  local_currency: string;
  local_amount: number | null;
  /** Always true on the backend today — do NOT use to decide whether a slip exists. Use slip_path. */
  hasSlip: boolean;
  slipUrl: string | null;
  invoices_count: number;
  status: string;                 // lower-cased payment_status
  payment_status: ApPaymentStatus | null;
  created_at: string | null;
  /** true when ap_payments.slip_path is set. NOTE: completePayment overwrites slip_path with the proof file. */
  slip_path: boolean;
  supplier_category: 'DOMESTIC' | 'INTERNATIONAL' | string;
  ledger_account_id: number | null;
}

/** GET /ap/supplier-payments/:paymentId  (getSupplierPaymentDetails) */
export interface SupplierPaymentDetails {
  paymentId: number;
  voucherNumber: string;
  paymentStatus: ApPaymentStatus | null;
  paymentMode: string | null;
  paymentDate: string | null;
  invoiceNumber: string | null;
  invoiceDate: string | null;
  supplierKey: number | null;
  supplierName: string | null;
  amount: number;
  totalAmount: number;
  partialPaidAmount: number | null;
  creditAmount: number | null;
  currency: string;
  foreignAmount: number;
  exchangeRate: number | null;
  paymentFxRate: number | null;
  invoiceFxRate: number | null;
  localCurrency: string;
  localAmount: number | null;
  bank: {
    bankId: number | null;
    bankName: string | null;
    ledgerAccountId: number | null;
    ledgerCode: string | null;
    ledgerName: string | null;
  };
  paymentDetails: {
    chequeNumber: string | null;
    chequeDate: string | null;
    ddNumber: string | null;
    ddIssueDate: string | null;
    upiId: string | null;
    upiTransactionId: string | null;
    bankReference: string | null;   // the only bank-reference field exposed today
  };
  invoiceDetails: {
    againstType?: string;
    paymentTerms?: string;
    licenseNumber?: string;
    orderFor?: string;
    currencyKey?: number;
    taxAmount: number;
    remark: string | null;
  };
  documents: { hasSlip: boolean; slipUrl: string };
  createdAt: string | null;
  confirmedAt: string | null;
  remark: string | null;
}

/** Row from the audit table (ApPaymentAudit). No endpoint exposes it yet. */
export interface ApPaymentAuditEntry {
  payment_id: number;
  action: string;                 // PAYMENT_CREATED | BANK_SLIP_GENERATED | PAYMENT_COMPLETED | ...
  old_status: string | null;
  new_status: string | null;
  performed_by: number;           // numeric user id — no name is available
  performed_at: string;
  invoice_currency?: string | null;
  foreign_amount?: number | null;
  fx_rate?: number | null;
  local_currency?: string | null;
  local_amount?: number | null;
}