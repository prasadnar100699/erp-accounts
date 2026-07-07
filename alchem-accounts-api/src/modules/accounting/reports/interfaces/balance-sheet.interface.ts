export interface BalanceSheetAccountNode {
  id: number;
  code: string;
  name: string;
  parentId: number | null;
  accountType: string;
  isGroup: boolean;
  amount: number;
  children: BalanceSheetAccountNode[];
}

export interface BalanceSheetResponse {
  success: boolean;
  assets: BalanceSheetAccountNode[];
  liabilities: BalanceSheetAccountNode[];
  equity: BalanceSheetAccountNode[];
  currentYearProfit: number;
  totalAssets: number;
  totalLiabilities: number;
  totalEquity: number;
  difference: number;
  isBalanced: boolean;
}

export interface BalanceSheetRawRow {
  id: number;
  code: string;
  name: string;
  parent_id: number | null;
  account_type: string;
  normal_balance: string | null;
  is_group: number | boolean;
  amount: string | number;
}
