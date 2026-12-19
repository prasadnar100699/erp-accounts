import api from './api';

export interface InvoiceVoucherLine {
  account_id: number;
  account_code: string | null;
  account_name: string | null;
  debit: number;
  credit: number;
  description: string | null;
}

export interface InvoiceVoucherStatus {
  exists: boolean;
  is_posted: boolean;
  voucher_number: string | null;
  journal_id: number | null;
  posted_at: string | null;
  lines?: InvoiceVoucherLine[];
}

export interface SalesCreditNote {
  credit_note_id: number;
  credit_note_no: string | null;
  credit_note_date: string | null;
  invoice_date: string | null;
  sales_invoice_id: number | null;
  sales_invoice_no: string | null;
  client_id: number | null;
  client_name: string | null;
  total_amount: string | number | null;
  tax_amount: string | number | null;
  discount_amount: string | number | null;
  final_amount: string | number | null;
  approval_status: string | null;
  payment_mode_category: 'Manage Outstanding' | 'Direct Payment' | null;
  reason: string | null;
  return_reason: string | null;
  note: string | null;
  warehouse_id: number | null;
  company_key: number | null;
  // NEW — was referenced by SalesCreditNotes.tsx (posting column / CSV export)
  // but never declared here; the list/detail responses do carry this from
  // the DB row (credit_note.accounting_posted → note.accounting_posted).
  accounting_posted?: boolean;
  journal_entry_id?: number | null;
  accounting_posted_at?: string | null;
  source_invoice_posted?: boolean;
  source_voucher_number?: string | null;
  source_journal_id?: number | null;
  accounting_voucher_number?: string | null;
  pv_status?: string | null;
  payment_voucher_number?: string | null;
  payment_journal_entry_id?: number | null;
  pv_paid_at?: string | null;
}

export interface SalesCreditNoteLine {
  credit_note_detail_id: number;
  product_id: number | null;
  batch_name: string | null;
  quantity: number | null;
  invoice_quantity: number | null;
  available_quantity: number | null;
  price_type: string | null;
  product_rate: string | number | null;
  discount: string | number | null;
  tax_percentage: string | number | null;
  remark: string | null;
  line_total: string;
}

export interface SalesCreditNoteDetail extends SalesCreditNote {
  lines: SalesCreditNoteLine[];
}

export interface SalesCreditNoteFilters {
  search?: string;
  companyKey?: number;
  fromDate?: string;
  toDate?: string;
}

export async function getSalesCreditNotes(
  filters?: SalesCreditNoteFilters,
): Promise<SalesCreditNote[]> {
  const res = await api.get('/sales-credit-notes', { params: filters });
  return res.data;
}

export async function getSalesCreditNoteDetail(
  id: number,
): Promise<SalesCreditNoteDetail> {
  const res = await api.get(`/sales-credit-notes/${id}`);
  return res.data;
}


export interface CreditNoteRefundPaymentView {
  id: number;
  companyKey: number | null;
  amount: number;
  paymentMode: string;
  modeCategory: string;
  status: 'PENDING' | 'PAID';
  receiverName: string | null;
  narration: string | null;
  paidByName: string | null;
  paidAt: string | null;
}

export async function getCreditNoteRefundPayment(
  id: number,
): Promise<CreditNoteRefundPaymentView | null> {
  const res = await api.get(`/sales-credit-notes/${id}/refund-payment`);
  return res.data ?? null;
}

export interface AccountingPreviewLine {
  entry_type: 'DEBIT' | 'CREDIT';
  account_id?: number | null;          // NEW – preferred
  account_code?: string | null;
  account: string;                     // display name (fallback)
  amount: number;
  description: string;
}

// NEW — mirrors InvoiceVoucherStatus from credit-note-sync.service.ts.
// Null when the credit note has no linked sales invoice at all (posts as
// a standalone ON_ACCOUNT credit instead).
export interface InvoiceVoucherStatus {
  exists: boolean;
  is_posted: boolean;
  voucher_number: string | null;
  journal_id: number | null;
  posted_at: string | null;
}

export interface CreditNoteAccountingPreview {
  credit_note: {
    credit_note_id: number;
    credit_note_no: string | null;
    credit_note_date: string | null;
    sales_invoice_no: string | null;
    sales_invoice_id: number | null;
    client_id: number | null;
    client_name: string | null;
    total_amount: number;
    tax_amount: number;
    discount_amount: number;
    final_amount: number;
    approval_status: string | null;
    return_reason: string | null;
    posting_status: 'POSTED' | 'PENDING';
  };
  invoice_voucher: InvoiceVoucherStatus | null;
  allocation: {
    outstanding_on_invoice: number | null;
    applied_to_invoice: number;
    excess_to_on_account: number;
  };
  /** Suggested lines only – UI must treat them as editable */
  accountingPreview: AccountingPreviewLine[];
  totals: {
    totalDebit: number;
    totalCredit: number;
    isBalanced: boolean;
  };
}

/** Payload the user can edit before posting */
export interface CreditNotePostPayload {
  date?: string;
  reference?: string;
  narration?: string;
  lines: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
  refund?: CreditNoteRefundInput;
}

export interface CreditNotePostResult {
  creditNoteId: number;
  creditNoteNo: string | null;
  status: 'SUCCESS' | 'SKIPPED' | 'FAILED';
  journalEntryId?: number;
  appliedToInvoice?: number;
  excessToOnAccount?: number;
  error?: string;
  refundId?: number;
  refundStatus?: 'PENDING' | 'PAID';
}

export async function getCreditNoteAccountingPreview(id: number): Promise<CreditNoteAccountingPreview> {
  const res = await api.get(`/sales-credit-notes/${id}/accounting-preview`);
  return res.data;
}

export async function postCreditNoteToAccounting(
  id: number,
  payload?: CreditNotePostPayload,
): Promise<CreditNotePostResult> {
  const res = await api.post(`/sales-credit-notes/${id}/post`, payload ?? {});
  return res.data;
}


export interface InvoiceVoucher {
  exists: boolean;
  is_posted: boolean;
  voucher_number: string | null;
  voucher_date?: string | null;   // NEW
  narration?: string | null;      // NEW
  journal_id: number | null;
  posted_at: string | null;
  lines?: InvoiceVoucherLine[];
}

// CreditNoteAccountingPreview.credit_note gets:
//   payment_mode_category: 'MANAGE_OUTSTANDING' | 'DIRECT_PAYMENT';
// CreditNoteAccountingPreview.allocation gets:
//   refund_amount: number;

export interface CreditNoteRefundInput {
  payment_mode_id: number;
  cashier_payee: boolean;
  ledger_account_id?: number;
  reference_no?: string;
  bank_name?: string;
  cheque_no?: string;
  cheque_date?: string;
  narration?: string;
}
// postCreditNoteToAccounting body gets:  refund?: CreditNoteRefundInput
// result gets: paymentCategory?, refundId?, refundStatus?: 'PENDING' | 'PAID'

export async function getCreditNoteInvoiceVoucher(id: number): Promise<InvoiceVoucher> {
  const { data } = await api.get(`/sales-credit-notes/${id}/invoice-voucher`);
  return data;
}