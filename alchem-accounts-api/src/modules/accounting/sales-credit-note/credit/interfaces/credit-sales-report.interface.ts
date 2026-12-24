// src/modules/accounting/sales-reports/credit/interfaces/credit-sales-report.interface.ts

export type AgingBucketKey = 'not_due' | '0-30' | '31-60' | '61-90' | '90+';
export type AgingCategory = AgingBucketKey | 'SETTLED' | 'NA';
export type CreditPaymentStatus = 'PAID' | 'PARTIAL' | 'UNPAID' | 'NOT_APPROVED';
export type CreditLimitStatus = 'WITHIN_LIMIT' | 'NEAR_LIMIT' | 'EXCEEDED' | 'NO_LIMIT';

/** One sales_head row with every derived figure already computed in SQL. */
export interface CreditInvoiceRaw {
  invoice_id: number;
  invoice_no: string | null;
  payment_mode: string;
  invoice_date: Date | string | null;
  client_id: number | null;
  client_name: string | null;
  client_type: string | null;
  company_key: number | null;
  department_id: number | null;
  approval_status: string | null;
  approve_date: Date | string | null;
  pending_by: string | null;
  user_id: number | null;
  obr_status: string | null;
  obr_invoice_no: string | null;
  obr_date: Date | string | null;
  posted: number;
  posted_at: Date | string | null;
  journal_entry_id: number | null;

  credit_days: number;
  due_date: Date | string | null;
  days_overdue: number;
  aging_category: AgingCategory;
  payment_status: CreditPaymentStatus;
  limit_status: CreditLimitStatus;

  credit_limit: number;
  customer_outstanding: number;
  previous_outstanding: number;

  net_amount: number;
  tax_amount: number;
  total_amount: number;
  discount_amount: number;
  collected_amount: number;
  credit_note_amount: number;
  outstanding_amount: number;
}

export interface CreditSalesReportRow {
  invoiceId: number;
  invoiceNo: string;
  paymentMode: string;
  invoiceDate: string;
  customerId: number | null;
  customerCode: string;
  customerName: string;
  customerCategory: string;
  departmentId: number | null;
  department: string;
  currency: string;
  paymentTerms: string;
  creditDays: number;
  dueDate: string;

  grossAmount: number;          // compatibility alias for netAmount
  discountAmount: number;
  taxAmount: number;
  netAmount: number;            // final_total + discount
  totalAmount: number;          // sales_head.final_amount
  previousOutstanding: number;  // customer's open balance on earlier invoices
  collectedAmount: number;      // sales_head.received_amount
  creditNoteAmount: number;     // credit notes applied to this invoice
  outstandingAmount: number;    // total amount - collected - credit notes (approved only)

  daysOverdue: number;
  agingCategory: AgingCategory;

  creditLimit: number;
  customerOutstanding: number;  // customer's total open balance (all invoices)
  creditUtilisation: number | null; // %
  creditLimitStatus: CreditLimitStatus;

  obrStatus: string;
  obrInvoiceNo: string;
  paymentStatus: CreditPaymentStatus;
  approvalStatus: string;
  approvedDate: string;
  approvedBy: string;
  createdBy: string;

  glPosted: boolean;
  glPostedAt: string;
  journalEntryId: number | null;
}

export interface CreditSalesReportSummary {
  invoiceCount: number;
  customerCount: number;
  grossAmount: number;
  discountAmount: number;
  taxAmount: number;
  netAmount: number;            // final_total + discount
  totalAmount: number;          // final_amount
  collectedAmount: number;
  creditNoteAmount: number;
  outstandingAmount: number;
  overdueAmount: number;
  overdueCount: number;
  collectionRate: number; // % collected of (total amount - credit notes)
  overLimitCustomers: number;
  aging: {
    notDue: number;
    d1_30: number;
    d31_60: number;
    d61_90: number;
    d90Plus: number;
  };
}

export interface ReceiptView {
  receiptNo: string;
  receiptDate: string;
  mode: string;
  status: string;
  allocatedAmount: number;
}

export interface AdjustmentView {
  date: string;
  fromType: string;
  amount: number;
  remarks: string;
  by: string;
}

export interface TimelineEvent {
  step: 'CREATED' | 'APPROVED' | 'OBR' | 'GL_POSTED' | 'RECEIPT' | 'ADJUSTMENT' | 'CREDIT_NOTE';
  at: string;
  by: string;
  detail: string;
}

export interface JournalLineView {
  accountCode: string;
  accountName: string;
  debit: number;
  credit: number;
}
