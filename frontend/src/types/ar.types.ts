// AR Module Types

export interface ARCustomer {
  id: string;
  name: string;
  code: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  creditLimit: number;
  creditTotal: number;
  debitTotal: number;
  totalOutstanding: number;
  openInvoicesCount: number;
  advanceAmount: number;
  onAccountAmount: number;
  unallocatedAmount: number;
  agingStatus: AgingBucket;
  lastPaymentDate: string;
  notes: string;
  isActive: boolean;
}

export interface Invoice {
  id: string;
  invoiceNo: string;
  customerId: string;
  invoiceDate: string;
  dueDate: string;
  amount: number;
  paidAmount: number;
  balanceAmount: number;
  description: string;
  items: InvoiceItem[];
  status: 'draft' | 'issued' | 'partial' | 'paid' | 'overdue';
  taxAmount: number;
  discountAmount: number;
}

export interface InvoiceItem {
  id: string;
  description: string;
  quantity: number;
  rate: number;
  amount: number;
}

export interface Payment {
  id: string;
  customerId: string;
  paymentDate: string;
  amount: number;
  paymentType: 'against-invoice' | 'on-account' | 'advance';
  paymentMode: 'cheque' | 'cash' | 'bank-transfer' | 'online' | 'card';
  referenceNo: string;
  remarks: string;
  depositTo: string; // COA code
  bankName: string;
  invoices?: PaymentInvoice[];
}

export interface PaymentInvoice {
  invoiceId: string;
  invoiceNo: string;
  appliedAmount: number;
}

export interface CustomerLedgerEntry {
  date: string;
  particulars: string;
  description: string;
  debit: number;
  credit: number;
  balance: number;
  type: 'invoice' | 'payment' | 'adjustment';
  referenceId: string;
  referenceNo: string;
}

export type AgingBucket = '0-30' | '31-60' | '61-90' | '90+';

export interface ARAgingData {
  customerId: string;
  customerName: string;
  amount_0_30: number;
  amount_31_60: number;
  amount_61_90: number;
  amount_90plus: number;
  totalOutstanding: number;
  oldestInvoiceDate: string;
}

export interface CustomerPaymentRequest {
  customerName: string;
  paymentDate: string;
  amount: number;
  paymentMode: string;
  depositTo: string;
  bankName: string;
  referenceNo: string;
  remarks: string;
  paymentType: 'against-invoice' | 'on-account' | 'advance';
  applicableInvoices?: Array<{
    invoiceId: string;
    appliedAmount: number;
  }>;
}

export interface ARSummary {
  totalCreditLimit: number;
  totalCreditAmount: number;
  totalDebitAmount: number;
  totalOutstanding: number;
  totalAdvance: number;
  totalOnAccount: number;
  totalOverdue: number;
  openInvoicesCount: number;
  activeCustomersCount: number;
}
