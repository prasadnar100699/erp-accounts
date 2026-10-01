// src/modules/accounting/reports/interfaces/cash-flow.interface.ts

export type CashFlowActivity =
  | 'operating'
  | 'investing'
  | 'financing';

export interface CashFlowNode {
  id: number;
  code: string;
  name: string;

  inflow: number;
  outflow: number;
  net: number;

  level: number;
  isGroup: boolean;

  activity: CashFlowActivity;

  children: CashFlowNode[];
}

export interface CashAccountSummary {
  id: number;
  code: string;
  name: string;

  opening: number;
  receipts: number;
  payments: number;
  closing: number;
}

export interface CashAccountOption {
  id: number;
  code: string;
  name: string;
}

export interface CashFlowTotals {
  inflow: number;
  outflow: number;
  net: number;
}

export interface CashFlowOptions {
  activityType?: CashFlowActivity;
  search?: string;
  view?: 'detailed' | 'condensed';

  /**
   * When supplied:
   * - selected ledger becomes the only cash ledger
   * - other cash/bank ledgers become counter accounts
   */
  cashAccountId?: number;
}

export interface CashFlowResponse {
  success: boolean;

  openingCashBalance: number;

  operatingActivities: CashFlowNode[];
  investingActivities: CashFlowNode[];
  financingActivities: CashFlowNode[];

  /**
   * Statement totals before activity/search filters.
   */
  totalInflow: number;
  totalOutflow: number;
  netCashFlow: number;

  closingCashBalance: number;

  /**
   * Actual balance calculated directly from cash/bank ledgers.
   */
  ledgerClosingBalance: number;

  /**
   * ledgerClosingBalance - closingCashBalance
   */
  difference: number;

  isBalanced: boolean;

  /**
   * Totals after activity/search filters.
   */
  displayedTotals: CashFlowTotals;

  isFiltered: boolean;

  /**
   * Reconciliation rows.
   *
   * When cashAccountId is supplied this contains
   * only the selected cash ledger.
   */
  cashAccounts: CashAccountSummary[];

  /**
   * All resolved cash/bank ledgers available
   * to the frontend selector.
   */
  cashAccountOptions: CashAccountOption[];
}

export interface CashFlowCounterRow {
  account_id: number;
  inflow: string | number | null;
  outflow: string | number | null;
}

export interface CashAccountBalanceRow {
  account_id: number;

  opening: string | number | null;
  receipts: string | number | null;
  payments: string | number | null;
}