// frontend/src/services/profitLossApi.ts
import api from '@/lib/api';

export type PLSection = 'income' | 'cogs' | 'opex' | 'otherIncome' | 'otherExpense';

export interface PLNode {
  id: number;
  code: string;
  name: string;
  level: number;
  isGroup: boolean;
  accountType: string;
  amount: number;
  previousAmount: number;
  children: PLNode[];
}

export interface PLTotals {
  income: number;
  cogs: number;
  grossProfit: number;
  opex: number;
  operatingProfit: number;
  otherIncome: number;
  otherExpense: number;
  netProfit: number;
  totalExpenses: number;
}

export interface PLSectionTotals {
  amount: number;
  previousAmount: number;
}

export interface PLFiscalPeriod {
  id: number;
  name: string;
  fromDate: string;
  toDate: string;
}

export interface PLData {
  sections: Record<PLSection, PLNode[]>;
  totals: PLTotals;
  previousTotals: PLTotals | null;
  displayed: Record<PLSection, PLSectionTotals>;
  isFiltered: boolean;
  compare: boolean;
  previousPeriod: { fromDate: string; toDate: string } | null;
  grossMargin: number;
  netMargin: number;
  fiscalPeriod: PLFiscalPeriod | null;
}

export interface PLGroupOption {
  id: number;
  code: string;
  name: string;
  label: string;
  accountType: string;
}

export interface PLQueryParams {
  from_date?: string;
  to_date?: string;
  search?: string;
  groupId?: number;
  section?: PLSection;
  view?: 'detailed' | 'condensed';
  include_zero_balance?: boolean;
  compare?: boolean;
}

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? 0));
  return Number.isFinite(n) ? n : 0;
};

const mapNode = (raw: any): PLNode => ({
  id: raw.id,
  code: raw.code ?? '',
  name: raw.name ?? '',
  level: raw.level ?? 0,
  isGroup: Boolean(raw.isGroup),
  accountType: raw.accountType ?? '',
  amount: num(raw.amount),
  previousAmount: num(raw.previousAmount),
  children: Array.isArray(raw.children) ? raw.children.map(mapNode) : [],
});

const mapForest = (arr: unknown): PLNode[] => (Array.isArray(arr) ? arr.map(mapNode) : []);

const emptyTotals = (): PLTotals => ({
  income: 0, cogs: 0, grossProfit: 0, opex: 0, operatingProfit: 0,
  otherIncome: 0, otherExpense: 0, netProfit: 0, totalExpenses: 0,
});

const mapTotals = (raw: any): PLTotals => {
  const t = emptyTotals();
  (Object.keys(t) as Array<keyof PLTotals>).forEach((k) => { t[k] = num(raw?.[k]); });
  return t;
};

const mapSectionTotals = (raw: any): PLSectionTotals => ({
  amount: num(raw?.amount),
  previousAmount: num(raw?.previousAmount),
});

function mapResponse(raw: any): PLData {
  const fp = raw?.fiscalPeriod;
  const d = raw?.displayed ?? {};
  return {
    sections: {
      income: mapForest(raw?.income),
      cogs: mapForest(raw?.costOfGoodsSold),
      opex: mapForest(raw?.operatingExpenses),
      otherIncome: mapForest(raw?.otherIncome),
      otherExpense: mapForest(raw?.otherExpenses),
    },
    totals: mapTotals(raw?.totals),
    previousTotals: raw?.previousTotals ? mapTotals(raw.previousTotals) : null,
    displayed: {
      income: mapSectionTotals(d.income),
      cogs: mapSectionTotals(d.cogs),
      opex: mapSectionTotals(d.opex),
      otherIncome: mapSectionTotals(d.otherIncome),
      otherExpense: mapSectionTotals(d.otherExpense),
    },
    isFiltered: Boolean(raw?.isFiltered),
    compare: Boolean(raw?.compare),
    previousPeriod: raw?.previousPeriod ?? null,
    grossMargin: num(raw?.grossMargin),
    netMargin: num(raw?.netMargin),
    fiscalPeriod: fp
      ? { id: fp.id, name: fp.name ?? '', fromDate: fp.fromDate ?? '', toDate: fp.toDate ?? '' }
      : null,
  };
}

export async function getProfitLoss(params: PLQueryParams): Promise<PLData> {
  const res = await api.get('/profit-loss', { params });
  return mapResponse(res.data);
}

export const fetchProfitLoss = getProfitLoss;

export async function fetchProfitLossFilterOptions(): Promise<{ groups: PLGroupOption[] }> {
  const res = await api.get('/profit-loss/filter-options');
  const groups = res.data?.data?.groups ?? res.data?.groups;
  return { groups: Array.isArray(groups) ? groups : [] };
}