// src/modules/accounting/fx/interfaces/fx-revaluation-preview.interface.ts
export interface RevaluableItem {
  invoice_id: number;
  invoice_no: string;
  invoice_date: Date | string;
  payment_date: Date | string | null;
  supplier_key: number;
  supplier_account_id: number;
  currency: string;
  invoice_amount: number;
  paid_amount: number;
  invoice_fx_rate: number;
  payment_fx_rate: number;
  realized_fx: number;
  impact: 'GAIN' | 'LOSS';
}

export interface RevaluationPreviewResult {
  success: true;
  module: 'AP';
  revaluation_date: string;
  base_currency: string;
  revaluable_count: number;
  incomplete_count: number;
  summary: {
    total_gain: number;
    total_loss: number;
    net_effect: number;
  };
  revaluable_items: RevaluableItem[];
  incomplete_items: unknown[];
}

export interface RevaluationAccountingLine {
  invoice_id: number;
  invoice_no: string;
  account_id: number;
  account_code: string | null;
  account_name: string | null;
  entry_type: 'DR' | 'CR';
  debit: number;
  credit: number;
  description: string;
}
