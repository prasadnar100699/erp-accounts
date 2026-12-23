// src/modules/accounting/coa/constants/coa.constants.ts

/** Every account in the Chart of Accounts is held in this currency. */
export const COA_CURRENCY = 'BIF';

export type CoaAccountType =
  | 'ASSET'
  | 'LIABILITY'
  | 'EQUITY'
  | 'INCOME'
  | 'EXPENSE';

export interface PrimaryGroupDef {
  /** Preferred code. If already taken by another account the seeder picks the next free one. */
  code: string;
  /** Canonical (upper-case) name. */
  name: string;
  account_type: CoaAccountType;
  normal_balance: 'DEBIT' | 'CREDIT';
  /**
   * Old root name (lower-case) that can be safely renamed into this group when
   * found. Only unambiguous 1:1 cases are listed; legacy "Income"/"Expenses"
   * are NOT auto-mapped because they must be split Direct vs Indirect by a human.
   */
  legacyName?: string;
}

/** The 7 fixed primary groups. Nothing else may exist at the top level. */
export const PRIMARY_GROUPS: readonly PrimaryGroupDef[] = [
  { code: '1000', name: 'CURRENT ASSETS', account_type: 'ASSET', normal_balance: 'DEBIT', legacyName: 'assets' },
  { code: '2000', name: 'CURRENT LIABILITIES', account_type: 'LIABILITY', normal_balance: 'CREDIT', legacyName: 'liabilities' },
  { code: '3000', name: 'CAPITAL & EQUITY', account_type: 'EQUITY', normal_balance: 'CREDIT', legacyName: 'equity' },
  { code: '4000', name: 'DIRECT INCOME', account_type: 'INCOME', normal_balance: 'CREDIT' },
  { code: '4500', name: 'INDIRECT INCOME', account_type: 'INCOME', normal_balance: 'CREDIT' },
  { code: '5000', name: 'DIRECT EXPENSES', account_type: 'EXPENSE', normal_balance: 'DEBIT' },
  { code: '5500', name: 'INDIRECT EXPENSES', account_type: 'EXPENSE', normal_balance: 'DEBIT' },
] as const;

export const PRIMARY_GROUP_NAMES = PRIMARY_GROUPS.map((g) => g.name);

export function defaultNormalBalance(type: string): 'DEBIT' | 'CREDIT' {
  return type === 'ASSET' || type === 'EXPENSE' ? 'DEBIT' : 'CREDIT';
}
