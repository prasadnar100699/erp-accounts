export class PurchaseInvoiceQueueDto {
  invoiceId: number;

  invoiceNumber: string;

  invoiceDate: Date;

  supplierKey: number;

  supplierName: string;

  totalAmount: number;

  taxAmount: number;

  grossAmount: number;

  companyKey: number;

  accountingPosted: boolean;

  accountingPostedAt?: Date;

  journalEntryId?: number;

  paymentApprovalStatus?: string;

  shipmentStatus?: string;
}