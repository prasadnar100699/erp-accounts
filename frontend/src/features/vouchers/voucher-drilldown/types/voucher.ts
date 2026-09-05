export interface VoucherLine {
  line_id: number;
  account_id: number;
  account_code: string;
  account_name: string;
  debit: number;
  credit: number;
  cost_center?: string | null;
  department?: string | null;
  project?: string | null;
  remarks?: string | null;
}

// ← NEW: matches the `fx` block returned by VoucherService.resolveFxDetails()
export interface VoucherFxDetails {
  invoiceCurrency: string;
  localCurrency: string;
  fxRate: number;
  foreignAmount: number;
  localAmount: number;
  formula: string;
}

export interface VoucherDetails {
  journal_id: number;
  voucher_no: string;
  voucher_type: string;
  posting_date: string;
  reference_number?: string | null;
  reference_type?: string | null;
  created_by?: string | null;
  approval_status?: string | null;
  currency?: string | null;
  exchange_rate?: number | null;
  description?: string | null;
  narration?: string | null;
  total_debit: number;
  total_credit: number;
  is_balanced: boolean;
  lines: VoucherLine[];
  fx?: VoucherFxDetails | null;   // ← NEW
}