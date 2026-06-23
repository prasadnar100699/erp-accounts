// frontend/src/services/trialBalanceApi.ts
import api from '@/lib/api';

// ─── Backend response types (snake_case as returned by API) ──────────────────

export interface TBRowRaw {
  id: number;
  code: string;
  name: string;
  parent_id: number | null;
  level: number;
  is_group: boolean;
  allow_posting: boolean;
  opening_debit: string;
  opening_credit: string;
  period_debit: string;
  period_credit: string;
  closing_debit: string;
  closing_credit: string;
  children: TBRowRaw[];
}

export interface TBTotalsRaw {
  opening_debit: string;
  opening_credit: string;
  period_debit: string;
  period_credit: string;
  closing_debit: string;
  closing_credit: string;
}

export interface TBResponseRaw {
  success: boolean;
  is_balanced: boolean;
  rows: TBRowRaw[];
  totals: TBTotalsRaw;
}

// ─── Parsed / frontend types (numeric, camelCase) ─────────────────────────────

export interface TBRow {
  id: number;
  code: string;
  name: string;
  parentId: number | null;
  level: number;
  isGroup: boolean;
  allowPosting: boolean;
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
  children: TBRow[];
}

export interface TBTotals {
  openingDebit: number;
  openingCredit: number;
  periodDebit: number;
  periodCredit: number;
  closingDebit: number;
  closingCredit: number;
}

export interface TBResponse {
  success: boolean;
  isBalanced: boolean;
  rows: TBRow[];
  totals: TBTotals;
}

// ─── Query params ─────────────────────────────────────────────────────────────

export interface TBQueryParams {
  from_date: string;
  to_date: string;
  company_id: number;
  include_zero_balance?: boolean;
}

// ─── Safe number parser ───────────────────────────────────────────────────────

function safeNum(value: string | number | null | undefined): number {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'number' ? value : parseFloat(value);
  return isNaN(n) ? 0 : n;
}

// ─── Response mappers ─────────────────────────────────────────────────────────

function mapRow(raw: TBRowRaw): TBRow {
  return {
    id:            raw.id,
    code:          raw.code ?? '',
    name:          raw.name ?? '',
    parentId:      raw.parent_id,
    level:         raw.level ?? 0,
    isGroup:       raw.is_group ?? false,
    allowPosting:  raw.allow_posting ?? false,
    openingDebit:  safeNum(raw.opening_debit),
    openingCredit: safeNum(raw.opening_credit),
    periodDebit:   safeNum(raw.period_debit),
    periodCredit:  safeNum(raw.period_credit),
    closingDebit:  safeNum(raw.closing_debit),
    closingCredit: safeNum(raw.closing_credit),
    children:      Array.isArray(raw.children) ? raw.children.map(mapRow) : [],
  };
}

function mapTotals(raw: TBTotalsRaw): TBTotals {
  return {
    openingDebit:  safeNum(raw.opening_debit),
    openingCredit: safeNum(raw.opening_credit),
    periodDebit:   safeNum(raw.period_debit),
    periodCredit:  safeNum(raw.period_credit),
    closingDebit:  safeNum(raw.closing_debit),
    closingCredit: safeNum(raw.closing_credit),
  };
}

function mapResponse(raw: TBResponseRaw): TBResponse {
  return {
    success:    raw.success,
    isBalanced: raw.is_balanced,
    rows:       Array.isArray(raw.rows) ? raw.rows.map(mapRow) : [],
    totals:     mapTotals(raw.totals),
  };
}

// ─── API call ─────────────────────────────────────────────────────────────────

export async function fetchTrialBalance(params: TBQueryParams): Promise<TBResponse> {
  const res = await api.get<TBResponseRaw>('/trial-balance/', { 
    params 
  });
  return mapResponse(res.data);
}