// src/modules/accounting/fx/interfaces/fx-invoice.interface.ts
export interface FxInvoiceRow {
  invoice_id: number;
  invoice_no: string;
  supplier_name: string | null;
  currency: string;
  invoice_date: Date | string;
  payment_date: Date | string | null;
  invoice_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  invoice_fx_rate: number | null;
  payment_fx_rate: number | null;
  rate_completeness: 'LOCAL_CURRENCY' | 'COMPLETE' | 'MISSING_INVOICE';
  status: 'PAID' | 'PARTIAL' | 'OPEN' | string;
}

export interface FxInvoiceListResult {
  module: 'AP' | 'AR';
  local_currency: string;
  total: number;
  data: FxInvoiceRow[];
}
