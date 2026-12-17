// frontend/src/features/general-ledger/types.ts

export interface Account {
  id: number;
  code: string;
  name: string;
  description?: string | null;
  account_type: string;
  is_group: boolean;
  currency?: string | null;
  is_active: boolean;
  is_locked: boolean;
  parent_id: number | null;
  children?: Account[];
}

export interface SelectedAccount {
  id: number;
  code: string;
  name: string;
  currency?: string | null;
  account_type: string;
  normal_balance?: string | null;
}

export interface LedgerEntry {
  posting_date?: string;
  particulars: string;
  voucher_type?: string;
  voucher_no?: string;
  journal_id?: number;
  debit: number;
  credit: number;
  balance?: number;
  balance_type?: 'DR' | 'CR';
  reference_type?: string;
  narration?: string;
  foreign_currency?: string | null;
  foreign_amount?: number | null;
  exchange_rate?: number | null;
}

export interface LedgerSummary {
  opening_balance: number;
  opening_balance_type: 'DR' | 'CR';
  closing_balance: number;
  closing_balance_type: 'DR' | 'CR';
}

// All of these are now sent to the backend — there is no client-side
// filtering left. Every field here maps 1:1 to a GeneralLedgerQueryDto
// field on the API.
export interface FilterState {
  from: string | undefined;
  to: string | undefined;
  period: string;
  voucherTypes: string[];
  search: string;
  narration: string;
  invoice: string;
  minAmount: number | undefined;
  maxAmount: number | undefined;
  currency: string | undefined;
  foreignOnly: boolean;
  voucherNoFrom: string | undefined;
  voucherNoTo: string | undefined;
  entrySide: 'ALL' | 'DEBIT' | 'CREDIT';
  excludeZero: boolean;
  sortOrder: 'ASC' | 'DESC';
}

export interface LedgerApiResponse {
  entries: LedgerEntry[];
  opening_balance: number;
  opening_balance_type: 'DR' | 'CR';
  closing_balance: number;
  closing_balance_type: 'DR' | 'CR';
  account_code: string;
  account_name: string;
  currency: string;
  account_type: string;
  normal_balance: string;
  available_currencies?: string[];
  summary?: {
    total_debit: number;
    total_credit: number;
  };
}

export interface ColPrefs {
  showDebit: boolean;
  showCredit: boolean;
  showBalance: boolean;
  showForeign: boolean;
  widths: {
    debit: number;
    credit: number;
    balance: number;
    foreignAmount: number;
    foreignCurrency: number;
    exchangeRate: number;
  };
}
