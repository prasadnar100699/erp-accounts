// src/modules/accounting/sync/dto/purchase-invoice-queue.dto.ts
export class PurchaseInvoiceQueueDto {
  invoiceId: number;

  invoiceNumber: string;

  /** Parent supplier proforma invoice (one PFI may have multiple commercial invoices). */
  proformaInvoiceId?: number | null;
  proformaInvoiceNumber?: string | null;
  /** Full gross amount recorded on the supplier proforma invoice. */
  proformaInvoiceTotalAmount?: number | null;
  /** Payable amount recorded on the supplier proforma invoice, when available. */
  proformaInvoicePayableAmount?: number | null;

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

  /** Invoice currency code (from PO → currency_master). */
  currencyCode?: string | null;

  /** Company local currency code (from company_master.default_currency). */
  localCurrency?: string | null;

  /**
   * FX rate: local currency units per 1 unit of invoice currency.
   * 1 when currencyCode === localCurrency.
   * null when rate is missing for the invoice date.
   */
  invoiceFxRate?: number | null;

  /** True when foreign currency and no rate found for (or before) invoice date. */
  fxRateMissing?: boolean;
  ledgerCreated?: boolean;
  ledgerName?: string | null;
}

// Supplier COA status used by the Accounting Posting Center ledger filter.
