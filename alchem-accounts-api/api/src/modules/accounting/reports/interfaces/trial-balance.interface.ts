// src/modules/accounting/reports/interfaces/trial-balance.interface.ts
export interface TrialBalanceRow {
  id: number;
  code: string;
  name: string;
  parentId: number | null;
  accountType: string;
  level: number;
  isGroup: boolean;
  allowPosting: boolean;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
  closingBalance: number;            // absolute value
  closingBalanceType: 'Dr' | 'Cr' | '';
  children: TrialBalanceRow[];
}

export interface TrialBalanceTotals {
  openingDebit: number; openingCredit: number;
  periodDebit: number;  periodCredit: number;
  closingDebit: number; closingCredit: number;
}

export interface TrialBalanceResponse {
  success: boolean;
  /** Books-level check across ALL accounts (never affected by UI filters). */
  isBalanced: boolean;
  difference: number;                // closing Dr - closing Cr (all accounts)
  rows: Omit<TrialBalanceRow, 'children'>[];   // flat, depth-first; use `level` to indent
  totals: TrialBalanceTotals;        // ALL accounts
  displayedTotals: TrialBalanceTotals; // ledgers inside the filtered view
  pagination: { page: number; limit: number; totalRows: number; totalPages: number };
}

export interface CoaRawRow {
  id: number; code: string; name: string; parent_id: number | null;
  account_type: string; is_group: number | boolean;
  allow_posting: number | boolean; is_active: number | boolean;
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