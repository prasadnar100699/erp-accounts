import api from '@/lib/api';

// ─── Backend response types ──────────────────────────────────────────────────

export interface TBRowRaw {
  id: number;
  code: string;
  name: string;
  parent_id: number | null;
  level: number;
  is_group: boolean;
  allow_posting: boolean;
  opening_debit: string | number;
  opening_credit: string | number;
  period_debit: string | number;
  period_credit: string | number;
  closing_debit: string | number;
  closing_credit: string | number;
  children: TBRowRaw[];
}

export interface TBTotalsRaw {
  opening_debit: string | number;
  opening_credit: string | number;
  period_debit: string | number;
  period_credit: string | number;
  closing_debit: string | number;
  closing_credit: string | number;
}

export interface TBResponseRaw {
  success: boolean;
  isBalanced: boolean;        // ← Backend returns camelCase
  rows: TBRowRaw[];
  totals: TBTotalsRaw;
}

// ─── Frontend types ──────────────────────────────────────────────────────────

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

// ─── Query params ────────────────────────────────────────────────────────────

export interface TBQueryParams {
  from_date: string;
  to_date: string;
  company_id: number;
  include_zero_balance?: boolean;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function safeNum(value: any): number {
  if (value === null || value === undefined || value === '') return 0;
  const n = typeof value === 'number' ? value : parseFloat(value);
  return isNaN(n) ? 0 : n;
}

function mapRow(raw: TBRowRaw): TBRow {
  return {
    id: raw.id,
    code: raw.code ?? '',
    name: raw.name ?? '',
    parentId: raw.parent_id,
    level: raw.level ?? 0,
    isGroup: Boolean(raw.is_group),
    allowPosting: Boolean(raw.allow_posting),
    openingDebit: safeNum(raw.opening_debit),
    openingCredit: safeNum(raw.opening_credit),
    periodDebit: safeNum(raw.period_debit),
    periodCredit: safeNum(raw.period_credit),
    closingDebit: safeNum(raw.closing_debit),
    closingCredit: safeNum(raw.closing_credit),
    children: Array.isArray(raw.children) ? raw.children.map(mapRow) : [],
  };
}

function mapTotals(raw: TBTotalsRaw): TBTotals {
  return {
    openingDebit: safeNum(raw.opening_debit),
    openingCredit: safeNum(raw.opening_credit),
    periodDebit: safeNum(raw.period_debit),
    periodCredit: safeNum(raw.period_credit),
    closingDebit: safeNum(raw.closing_debit),
    closingCredit: safeNum(raw.closing_credit),
  };
}

function mapResponse(raw: any): TBResponse {
  return {
    success: raw.success,
    isBalanced: Boolean(raw.isBalanced),     // ← Fixed
    rows: Array.isArray(raw.rows) ? raw.rows.map(mapRow) : [],
    totals: mapTotals(raw.totals || {}),
  };
}

// ─── API Call ────────────────────────────────────────────────────────────────

export async function fetchTrialBalance(params: TBQueryParams): Promise<TBResponse> {
  const res = await api.get('/reports/trial-balance', { 
    params 
  });
  
  return mapResponse(res.data);
}