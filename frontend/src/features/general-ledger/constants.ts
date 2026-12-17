// frontend/src/features/general-ledger/constants.ts
import type { ColPrefs, FilterState } from './types';

export const SIDEBAR_KEY = 'gl_sidebar_width';
export const COLS_KEY = 'gl_col_prefs';

export const DEFAULT_FILTERS: FilterState = {
  from: undefined,
  to: undefined,
  period: 'current_fiscal',
  voucherTypes: [],
  search: '',
  narration: '',
  invoice: '',
  minAmount: undefined,
  maxAmount: undefined,
  currency: undefined,
  foreignOnly: false,
  voucherNoFrom: undefined,
  voucherNoTo: undefined,
  entrySide: 'ALL',
  excludeZero: false,
  sortOrder: 'ASC',
};

export const DEFAULT_COL_PREFS: ColPrefs = {
  showDebit: true,
  showCredit: true,
  showBalance: true,
  showForeign: true,
  widths: {
    debit: 90,
    credit: 90,
    balance: 100,
    foreignAmount: 100,
    foreignCurrency: 70,
    exchangeRate: 70,
  },
};

export const VOUCHER_TYPE_OPTIONS = [
  { label: 'Bank Receipt', value: 'BANK_RECEIPT' },
  { label: 'Cash Receipt', value: 'CASH_RECEIPT' },
  { label: 'Bank Payment', value: 'BANK_PAYMENT' },
  { label: 'Cash Payment', value: 'CASH_PAYMENT' },
  { label: 'Contra', value: 'CONTRA' },
  { label: 'Journal', value: 'JOURNAL' },
  { label: 'Sales', value: 'SALES' },
  { label: 'Purchase', value: 'PURCHASE' },
];

export const ENTRY_SIDE_OPTIONS: { label: string; value: FilterState['entrySide'] }[] = [
  { label: 'All Entries', value: 'ALL' },
  { label: 'Debit Only', value: 'DEBIT' },
  { label: 'Credit Only', value: 'CREDIT' },
];
