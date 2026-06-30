// src/api/modules/accounting/posting/interfaces/posting-context.interface.ts
export interface PostingContext {
  reference_id: number;

  reference_no: string;

  invoice_number?: string;

  invoice_date?: Date;

  company_key?: string | number;

  company_id?: number;

  supplier_id?: number;

  supplier_key?: number;

  client_id?: number;

  customer_id?: number;

  customer_name?: string;

  supplier_name?: string;

  currency?: string;

  exchange_rate?: number;

  fiscal_period_id?: number;

  narration?: string;

  description?: string;

  amount?: number;

  net_amount?: number;

  tax_amount?: number;

  total_amount?: number;

  [key: string]: any;
  
  voucher_number?: string;

  receipt_date?: Date;

  receipt_amount?: number;
}