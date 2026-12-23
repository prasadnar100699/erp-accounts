// src/modules/sales-reports/cash/interfaces/cash-sales-report.interface.ts

export type CollectionStatus = 'RECEIVED' | 'PENDING_RECEIPT' | 'NOT_APPROVED';

/** Raw row from sales_head (+ client_master) — Sales DB. */
export interface CashInvoiceRaw {
  invoice_id: number;
  invoice_no: string | null;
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
  net_amount: number;
  tax_amount: number;
  total_amount: number;
  discount_amount: number;
}

export interface CashSalesReportRow {
  invoiceId: number;
  invoiceNo: string;
  invoiceDate: string;
  departmentId: number | null;
  department: string;
  customerId: number | null;
  customerCode: string;
  customerName: string;
  customerType: string;
  currency: string;

  netInvoiceAmount: number; // final_total + discount
  grossAmount: number;      // compatibility alias for netInvoiceAmount
  discountAmount: number;
  netSales: number;         // sales_head.final_total
  taxAmount: number;
  invoiceTotal: number;     // sales_head.final_amount; cash to collect
  receivedAmount: number;   // from cash book
  outstandingAmount: number; // approved & not yet received
  variance: number;         // received - invoiceTotal (non-zero = investigate)

  approvalStatus: string;
  approvedDate: string;
  approvedBy: string;
  createdBy: string;

  collectionStatus: CollectionStatus;
  receiptVoucherNo: string;
  receiptDate: string;
  receivedFrom: string;
  receivedByCashier: string;
  cashAccount: string;
  daysToCollect: number | null;

  glPosted: boolean;
  glPostedAt: string;
  journalEntryId: number | null;

  obrStatus: string;
  obrInvoiceNo: string;
  obrDate: string;
  narration: string;
}

export interface CashSalesReportSummary {
  invoiceCount: number;
  grossAmount: number;
  discountAmount: number;
  netSales: number;
  taxAmount: number;
  invoiceTotal: number;
  receivedCount: number;
  receivedAmount: number;
  pendingCount: number;      // approved, cash not yet received
  pendingAmount: number;
  notApprovedCount: number;
  notApprovedAmount: number;
}

export interface TimelineEvent {
  step: 'CREATED' | 'APPROVED' | 'OBR' | 'CASH_RECEIVED' | 'GL_POSTED';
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
