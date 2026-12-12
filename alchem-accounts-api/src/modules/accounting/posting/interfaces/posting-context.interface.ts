// src/modules/accounting/posting/interfaces/posting-context.interface.ts
export interface PostingContext {
  reference_id: number;

  reference_no: string;

  invoice_number?: string;

  invoice_date?: Date | string;

  /** Accounting effective date used for journal and GL posting; takes precedence over source transaction dates. */
  posting_date?: Date | string;

  // company_key is a free-form business identifier (e.g. "ABC").
  // NEVER coerce this to Number() anywhere in the codebase — it is not
  // guaranteed to be numeric and doing so silently corrupts data
  // (ar_unallocated_balance.company_key showing "0" instead of "ABC").
  company_key?: string;

  // company_id is a SEPARATE, purely numeric field used only for journal
  // header company scoping. It must never be derived from company_key.
  company_id?: number;

  supplier_id?: number;

  supplier_key?: number;

  client_id?: number;

  customer_id?: number;

  customer_name?: string;

  supplier_name?: string;

  currency?: string;

  exchange_rate?: number;

  foreign_currency?: string;

  foreign_amount?: number;

  fiscal_period_id?: number;

  narration?: string;

  description?: string;

  amount?: number;

  net_amount?: number;

  tax_amount?: number;

  total_amount?: number;

  voucher_number?: string;

  receipt_date?: Date | string;

  receipt_amount?: number;

  receipt_id?: number;
  payment_type?: string; // AGAINST_INVOICE | ON_ACCOUNT | ADVANCE
  invoice_ids?: number[];
  confirmed_by?: string;

  [key: string]: any;
}