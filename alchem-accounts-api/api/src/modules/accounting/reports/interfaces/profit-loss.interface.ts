// src/modules/accounting/reports/interfaces/profit-loss.interface.ts

export type ProfitLossSection =
  | 'income'
  | 'cogs'
  | 'opex'
  | 'otherIncome'
  | 'otherExpense';

export interface ProfitLossAccountNode {
  id: number;
  code: string;
  name: string;
  parentId: number | null;
  accountType: string;
  level: number;
  isGroup: boolean;
  /** Natural sign: income = Cr − Dr, expense = Dr − Cr. */
  amount: number;
  /** Same measure for the previous period (0 unless compare=true). */
  previousAmount: number;
  children: ProfitLossAccountNode[];
}

export interface ProfitLossTotals {
  income: number;
  cogs: number;
  grossProfit: number;
  opex: number;
  operatingProfit: number;
  otherIncome: number;
  otherExpense: number;
  netProfit: number;
  totalExpenses: number;
}

export interface ProfitLossSectionTotals {
  amount: number;
  previousAmount: number;
}

export interface ProfitLossOptions {
  section?: ProfitLossSection;
  groupId?: number;
  search?: string;
  view?: 'detailed' | 'condensed';
  includeZeroBalance?: boolean;
  compare?: boolean;
}

export interface ProfitLossResponse {
  success: boolean;

  // Section trees (after filters)
  income: ProfitLossAccountNode[];
  costOfGoodsSold: ProfitLossAccountNode[];
  operatingExpenses: ProfitLossAccountNode[];
  otherIncome: ProfitLossAccountNode[];
  otherExpenses: ProfitLossAccountNode[];

  /** Whole statement, never affected by filters. */
  totals: ProfitLossTotals;
  previousTotals: ProfitLossTotals | null;

  /** Section totals of what is displayed (equals totals when unfiltered). */
  displayed: Record<ProfitLossSection, ProfitLossSectionTotals>;

  isFiltered: boolean;
  compare: boolean;
  previousPeriod: { fromDate: string; toDate: string } | null;

  grossMargin: number; // % of income
  netMargin: number;   // % of income

  // ── legacy fields (kept so existing consumers keep working) ──
  totalIncome: number;
  grossProfit: number;
  netProfit: number;
  totalExpenses: number;
}

// Raw row kept for the repository's legacy getProfitLossData()
export interface ProfitLossRawRow {
  id: number;
  account_code: string | null;
  code: string | null;
  account_name: string;
  account_type: string;
  total_debit: string | number | null;
  total_credit: string | number | null;
}