// src/modules/accounting/fx/interfaces/fx-validation-result.interface.ts
export interface FxValidationIssue {
  invoice_id: number | null;
  invoice_no: string;
  currency: string;
  invoice_date: Date | string | null;
  payment_date: Date | string | null;
  status: string | null;
  outstanding_amount: number | null;
  invoice_fx_rate: number | null;
  payment_fx_rate: number | null;
  required_rate_type: 'INVOICE' | 'PAYMENT' | 'REVALUATION';
  type: 'DUPLICATE_REVALUATION' | 'INVOICE_RATE' | 'PAYMENT_RATE' | 'REVALUATION_RATE';
  date: Date | string | null;
  message: string;
  run_id?: number;
}

export interface FxValidationResult {
  success: true;
  module: 'AP' | 'AR';
  revaluation_date: string;
  passed: boolean;
  total_issues: number;
  summary: {
    invoice_rates_missing: number;
    payment_rates_missing: number;
    revaluation_rates_missing: number;
  };
  issues: FxValidationIssue[];
}
