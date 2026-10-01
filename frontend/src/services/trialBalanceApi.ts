// frontend/src/services/trialBalanceApi.ts
import api from '@/lib/api';

// ─── Frontend types ──────────────────────────────────────────────────────────

export interface TBRow {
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
  closingBalance: number;
  closingBalanceType: 'Dr' | 'Cr' | '';
}

export interface TBTotals {
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
}

export interface TBFiscalPeriod {
  id: number;
  name: string;
  fromDate: string;
  toDate: string;
}

export interface TBResponse {
  success: boolean;
  /** Books-level check across ALL accounts. */
  isBalanced: boolean;
  difference: number;
  rows: TBRow[];
  /** All accounts. */
  totals: TBTotals;
  /** Ledgers inside the currently filtered view. */
  displayedTotals: TBTotals;
  fiscalPeriod: TBFiscalPeriod | null;
}

export interface TBAccountGroup {
  id: number;
  code: string;
  name: string;
}

// ─── Query params ────────────────────────────────────────────────────────────

export interface TBQueryParams {
  from_date?: string;
  to_date?: string;
  fiscal_period_id?: number;
  search?: string;
  include_zero_balance?: boolean;
  onlyWithTransactions?: boolean;
  accountType?: string;
  groupId?: number;
  view?: 'detailed' | 'condensed';
  balanceType?: 'ALL' | 'DR' | 'CR';
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function safeNum(value: unknown): number {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'number' ? value : parseFloat(String(value));
  return Number.isFinite(n) ? n : 0;
}

function pick(raw: any, camel: string, snake: string): any {
  return raw?.[camel] ?? raw?.[snake];
}

function mapRow(raw: any): TBRow {
  const closingDebit = safeNum(pick(raw, 'closingDebit', 'closing_debit'));
  const closingCredit = safeNum(pick(raw, 'closingCredit', 'closing_credit'));
  const net = closingDebit - closingCredit;

  return {
    id: raw.id,
    code: raw.code ?? '',
    name: raw.name ?? '',
    parentId: pick(raw, 'parentId', 'parent_id') ?? null,
    accountType: pick(raw, 'accountType', 'account_type') ?? '',
    level: raw.level ?? 0,
    isGroup: Boolean(pick(raw, 'isGroup', 'is_group')),
    allowPosting: Boolean(pick(raw, 'allowPosting', 'allow_posting')),
    openingDebit: safeNum(pick(raw, 'openingDebit', 'opening_debit')),
    openingCredit: safeNum(pick(raw, 'openingCredit', 'opening_credit')),
    periodDebit: safeNum(pick(raw, 'periodDebit', 'period_debit')),
    periodCredit: safeNum(pick(raw, 'periodCredit', 'period_credit')),
    closingDebit,
    closingCredit,
    closingBalance: raw.closingBalance ?? Math.abs(net),
    closingBalanceType:
      raw.closingBalanceType ?? (Math.abs(net) < 0.005 ? '' : net > 0 ? 'Dr' : 'Cr'),
  };
}

function mapTotals(raw: any): TBTotals {
  return {
    openingDebit: safeNum(pick(raw, 'openingDebit', 'opening_debit')),
    openingCredit: safeNum(pick(raw, 'openingCredit', 'opening_credit')),
    periodDebit: safeNum(pick(raw, 'periodDebit', 'period_debit')),
    periodCredit: safeNum(pick(raw, 'periodCredit', 'period_credit')),
    closingDebit: safeNum(pick(raw, 'closingDebit', 'closing_debit')),
    closingCredit: safeNum(pick(raw, 'closingCredit', 'closing_credit')),
  };
}

function mapResponse(raw: any): TBResponse {
  const totals = mapTotals(raw?.totals ?? {});
  const fp = raw?.fiscalPeriod;

  return {
    success: Boolean(raw?.success),
    isBalanced: Boolean(raw?.isBalanced),
    difference:
      raw?.difference !== undefined
        ? safeNum(raw.difference)
        : totals.closingDebit - totals.closingCredit,
    rows: Array.isArray(raw?.rows) ? raw.rows.map(mapRow) : [],
    totals,
    displayedTotals: raw?.displayedTotals ? mapTotals(raw.displayedTotals) : totals,
    fiscalPeriod: fp
      ? {
          id: fp.id,
          name: fp.name ?? '',
          fromDate: fp.fromDate ?? '',
          toDate: fp.toDate ?? '',
        }
      : null,
  };
}

// ─── API calls ───────────────────────────────────────────────────────────────

export async function fetchTrialBalance(params: TBQueryParams): Promise<TBResponse> {
  const res = await api.get('/reports/trial-balance', { params });
  return mapResponse(res.data);
}

export async function fetchAccountGroups(): Promise<TBAccountGroup[]> {
  const res = await api.get('/reports/account-groups');
  const json = res.data;
  return json?.success && Array.isArray(json.data) ? json.data : [];
}

export interface TBFilterOptions {
  accountTypes: Array<{ value: string; label: string }>;
  groups: Array<{
    id: number;
    code: string;
    name: string;
    parentId: number | null;
    accountType: string;
    label: string;
  }>;
}

export async function fetchTrialBalanceFilterOptions(): Promise<TBFilterOptions> {
  const res = await api.get('/reports/trial-balance/filter-options');
  // support either { success, data } or raw data
  const payload = res.data?.data ?? res.data;
  return {
    accountTypes: payload?.accountTypes ?? [],
    groups: payload?.groups ?? [],
  };
}