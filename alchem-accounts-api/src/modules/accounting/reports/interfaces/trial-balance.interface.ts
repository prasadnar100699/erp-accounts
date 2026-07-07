export interface TrialBalanceRow {
  id: number;
  code: string;
  name: string;
  parentId: number | null;
  level: number;
  isGroup: boolean;
  allowPosting: boolean;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
  children: TrialBalanceRow[];
}

export interface TrialBalanceTotals {
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
}

export interface TrialBalanceResponse {
  success: boolean;
  isBalanced: boolean;
  rows: TrialBalanceRow[];
  totals: TrialBalanceTotals;
}

// Raw row shapes coming back from SQL (snake_case, as stored in DB)
export interface CoaRawRow {
  id: number;
  code: string;
  name: string;
  parent_id: number | null;
  account_type: string;
  is_group: number | boolean;
  allow_posting: number | boolean;
}

export interface OpeningBalanceRawRow {
  account_id: number;
  opening_debit: string | number;
  opening_credit: string | number;
}

export interface PeriodBalanceRawRow {
  account_id: number;
  period_debit: string | number;
  period_credit: string | number;
}
