export type CashFlowActivity = 'cash' | 'operating' | 'investing' | 'financing';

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

export interface CashFlowResponse {
  success: boolean;
  openingCashBalance: number;
  operatingActivities: CashFlowNode[];
  investingActivities: CashFlowNode[];
  financingActivities: CashFlowNode[];
  totalInflow: number;
  totalOutflow: number;
  netCashFlow: number;
  closingCashBalance: number;
  isBalanced: boolean;
}

export interface CashFlowRawRow {
  id: number;
  code: string;
  name: string;
  account_type: string;
  debit: string | number | null;
  credit: string | number | null;
}
