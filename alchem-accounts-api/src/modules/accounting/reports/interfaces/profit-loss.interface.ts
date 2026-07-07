export interface ProfitLossAccountNode {
  id: number;
  code: string;
  name: string;
  amount: number;
  children: ProfitLossAccountNode[];
}

export interface ProfitLossResponse {
  success: boolean;
  income: ProfitLossAccountNode[];
  costOfGoodsSold: ProfitLossAccountNode[];
  operatingExpenses: ProfitLossAccountNode[];
  otherIncome: ProfitLossAccountNode[];
  otherExpenses: ProfitLossAccountNode[];
  grossProfit: number;
  netProfit: number;
  totalIncome: number;
  totalExpenses: number;
}

export interface ProfitLossRawRow {
  id: number;
  account_code: string | null;
  code: string | null;
  account_name: string;
  account_type: string;
  total_debit: string | number | null;
  total_credit: string | number | null;
}
