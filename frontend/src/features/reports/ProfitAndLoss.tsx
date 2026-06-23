// frontend/src/features/reports/ProfitAndLoss.tsx
import React, {
  useState,
  useMemo,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import axios from 'axios';
import {
  Download,
  Printer,
  RefreshCw,
  FileText,
  Search,
  XCircle,
  ChevronRight,
  ChevronDown,
  Activity,
  AlertTriangle,
  CheckCircle2,
  TrendingUp,
  TrendingDown,
  SlidersHorizontal,
  Loader2,
  Building2,
  CalendarDays,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface PLAccount {
  id: number;
  code: string;
  name: string;
  amount: number;
  children?: PLAccount[];
  level?: number;
}

export interface PLData {
  income: PLAccount[];
  cost_of_goods_sold: PLAccount[];
  operating_expenses: PLAccount[];
  other_income: PLAccount[];
  other_expenses: PLAccount[];
  gross_profit: number;
  net_profit: number;
}

export interface PLFilters {
  fromDate: string;
  toDate: string;
  fiscalPeriod: string;
  companyId: number;
  companyLabel: string;
  search: string;
  expandAll: boolean;
}

interface FiscalPeriodData {
  fiscal_name: string;
  start_date: string;
  end_date: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(v: number): string {
  if (v === 0) return '—';
  const abs = Math.abs(v);
  const formatted = abs.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return v < 0 ? `(${formatted})` : formatted;
}

function matchSearch(acc: PLAccount, q: string): boolean {
  if (!q) return true;
  const lq = q.toLowerCase();
  return acc.name.toLowerCase().includes(lq) || acc.code.toLowerCase().includes(lq);
}

function anyChildMatch(acc: PLAccount, q: string): boolean {
  if (matchSearch(acc, q)) return true;
  return (acc.children ?? []).some(c => anyChildMatch(c, q));
}

function flattenAccounts(
  accounts: PLAccount[],
  q: string,
  expandAll: boolean,
  collapsed: Set<number>,
  depth = 0
): PLAccount[] {
  const result: PLAccount[] = [];
  for (const acc of accounts) {
    const matchDirect = matchSearch(acc, q);
    const matchInChild = (acc.children ?? []).some(c => anyChildMatch(c, q));
    if (q && !matchDirect && !matchInChild) continue;

    result.push({ ...acc, level: depth });

    const hasChildren = (acc.children ?? []).length > 0;
    const isExpanded = expandAll || !!q ? true : !collapsed.has(acc.id);
    if (hasChildren && isExpanded) {
      result.push(...flattenAccounts(acc.children!, q, expandAll, collapsed, depth + 1));
    }
  }
  return result;
}

const today = new Date();
const defaultFrom = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
const defaultTo = today.toISOString().slice(0, 10);

const storedUser = (() => {
  try {
    const s = localStorage.getItem('user');
    return s ? JSON.parse(s) : null;
  } catch {
    return null;
  }
})();

const defaultCompanyId: number = storedUser?.company?.company_key ?? 1;
const defaultCompanyName: string = storedUser?.company?.company_name ?? 'Default Company';

// ─── Sub-components ───────────────────────────────────────────────────────────

const SkeletonRow: React.FC<{ cols?: number }> = ({ cols = 3 }) => (
  <tr>
    {Array.from({ length: cols }).map((_, i) => (
      <td key={i} className="px-3 py-2">
        <div
          className="h-3 bg-slate-200 dark:bg-slate-700 rounded animate-pulse"
          style={{ width: i === 1 ? '65%' : i === 0 ? '18%' : '30%' }}
        />
      </td>
    ))}
  </tr>
);

interface AmountCellProps {
  value: number;
  className?: string;
  bold?: boolean;
  colored?: boolean;
}

const AmountCell: React.FC<AmountCellProps> = ({
  value,
  className = '',
  bold = false,
  colored = false,
}) => {
  const isZero = value === 0;
  const isNeg = value < 0;
  let colorClass = isZero
    ? 'text-slate-300 dark:text-slate-700'
    : 'text-slate-800 dark:text-slate-200';
  if (colored && !isZero) {
    colorClass = isNeg
      ? 'text-red-600 dark:text-red-400'
      : 'text-emerald-700 dark:text-emerald-400';
  }
  return (
    <td
      className={`px-4 py-2 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
        bold ? 'font-bold' : 'font-normal'
      } ${colorClass} ${className}`}
    >
      {fmt(value)}
    </td>
  );
};

// Section header row
interface SectionHeaderRowProps {
  label: string;
  colSpan?: number;
  isCollapsed: boolean;
  onToggle: () => void;
  count?: number;
}

const SectionHeaderRow: React.FC<SectionHeaderRowProps> = ({
  label,
  colSpan = 3,
  isCollapsed,
  onToggle,
  count,
}) => (
  <tr
    className="bg-slate-100 dark:bg-slate-800/70 cursor-pointer hover:bg-slate-200/70 dark:hover:bg-slate-700/60 transition-colors border-t-2 border-slate-300 dark:border-slate-600"
    onClick={onToggle}
  >
    <td className="px-3 py-2.5 w-8 text-center">
      {isCollapsed ? (
        <ChevronRight className="w-3.5 h-3.5 text-slate-500 inline" />
      ) : (
        <ChevronDown className="w-3.5 h-3.5 text-slate-500 inline" />
      )}
    </td>
    <td
      colSpan={colSpan - 1}
      className="px-3 py-2.5 text-[11px] font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300"
    >
      {label}
      {count !== undefined && (
        <span className="ml-2 text-[9px] font-normal text-slate-400">
          ({count})
        </span>
      )}
    </td>
  </tr>
);

// Subtotal row
interface SubtotalRowProps {
  label: string;
  value: number;
  colored?: boolean;
  highlight?: boolean;
  indent?: boolean;
}

const SubtotalRow: React.FC<SubtotalRowProps> = ({
  label,
  value,
  colored = false,
  highlight = false,
  indent = false,
}) => {
  const isNeg = value < 0;
  const colorClass = colored
    ? isNeg
      ? 'text-red-600 dark:text-red-400'
      : 'text-emerald-700 dark:text-emerald-400'
    : 'text-slate-700 dark:text-slate-200';
  return (
    <tr
      className={`border-t border-slate-200 dark:border-slate-700 ${
        highlight
          ? isNeg
            ? 'bg-red-50/60 dark:bg-red-950/20'
            : 'bg-emerald-50/60 dark:bg-emerald-950/20'
          : 'bg-slate-50/40 dark:bg-slate-800/20'
      }`}
    >
      <td className="w-8" />
      <td
        className={`px-3 py-2.5 text-xs font-semibold ${colorClass} ${
          indent ? 'pl-8' : ''
        }`}
      >
        {label}
      </td>
      <td
        className={`px-4 py-2.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap ${colorClass}`}
      >
        {fmt(value)}
      </td>
    </tr>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const ProfitAndLoss: React.FC = () => {
  // ── State ──────────────────────────────────────────────────────────────────
  const [filters, setFilters] = useState<PLFilters>({
    fromDate: defaultFrom,
    toDate: defaultTo,
    fiscalPeriod: `FY ${today.getFullYear()}-${String(today.getFullYear() + 1).slice(2)}`,
    companyId: defaultCompanyId,
    companyLabel: defaultCompanyName,
    search: '',
    expandAll: true,
  });

  const [searchRaw, setSearchRaw] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Collapsed sections (by section key)
  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());
  // Collapsed individual account nodes (by account id)
  const [collapsedAccounts, setCollapsedAccounts] = useState<Set<number>>(new Set());

  const [data, setData] = useState<PLData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isError, setIsError] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [fiscalOptions, setFiscalOptions] = useState<FiscalPeriodData | null>(null);

  // ── Load fiscal period on mount ────────────────────────────────────────────
  useEffect(() => {
    const loadFiscal = async () => {
      try {
        const res = await axios.get(
          `/api/v1/profit-loss/active-fiscal-period?company_id=${filters.companyId}`
        );
        if (res.data?.success && res.data?.data) {
          const fd: FiscalPeriodData = res.data.data;
          setFiscalOptions(fd);
          setFilters(prev => ({
            ...prev,
            fiscalPeriod: fd.fiscal_name,
            fromDate: fd.start_date,
            toDate: fd.end_date,
          }));
        }
      } catch {
        // silently ignore; user can still set dates manually
      }
    };
    loadFiscal();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Fetch P&L data ─────────────────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setIsError(false);
    setErrorMsg('');
    try {
      const res = await axios.get('/api/v1/profit-loss/', {
        params: {
          from_date: filters.fromDate,
          to_date: filters.toDate,
          company_id: filters.companyId,
        },
      });
      if (res.data?.success) {
        setData(res.data.data);
      } else {
        throw new Error(res.data?.message || 'Failed to load data');
      }
    } catch (err: any) {
      setIsError(true);
      setErrorMsg(err?.response?.data?.message || err?.message || 'Failed to load profit & loss data.');
    } finally {
      setIsLoading(false);
    }
  }, [filters.fromDate, filters.toDate, filters.companyId]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Filter helpers ─────────────────────────────────────────────────────────
  const setFilter = useCallback(<K extends keyof PLFilters>(key: K, value: PLFilters[K]) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  }, []);

  const handleSearchInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchRaw(e.target.value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setFilter('search', e.target.value), 200);
  };

  const handleExpandAllChange = (checked: boolean) => {
    setFilter('expandAll', checked);
    if (checked) {
      setCollapsedSections(new Set());
      setCollapsedAccounts(new Set());
    }
  };

  const handleClearFilters = () => {
    setFilters(prev => ({
      ...prev,
      search: '',
      expandAll: true,
    }));
    setSearchRaw('');
    setCollapsedSections(new Set());
    setCollapsedAccounts(new Set());
  };

  const toggleSection = useCallback((key: string) => {
    setCollapsedSections(prev => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }, []);

  const toggleAccount = useCallback((id: number) => {
    setFilter('expandAll', false);
    setCollapsedAccounts(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, [setFilter]);

  // ── Derived values ─────────────────────────────────────────────────────────
  const q = filters.search.trim();
  const expandAll = filters.expandAll;

  const flatIncome = useMemo(
    () => flattenAccounts(data?.income ?? [], q, expandAll, collapsedAccounts),
    [data?.income, q, expandAll, collapsedAccounts]
  );
  const flatCOGS = useMemo(
    () => flattenAccounts(data?.cost_of_goods_sold ?? [], q, expandAll, collapsedAccounts),
    [data?.cost_of_goods_sold, q, expandAll, collapsedAccounts]
  );
  const flatOpEx = useMemo(
    () => flattenAccounts(data?.operating_expenses ?? [], q, expandAll, collapsedAccounts),
    [data?.operating_expenses, q, expandAll, collapsedAccounts]
  );
  const flatOtherIncome = useMemo(
    () => flattenAccounts(data?.other_income ?? [], q, expandAll, collapsedAccounts),
    [data?.other_income, q, expandAll, collapsedAccounts]
  );
  const flatOtherExp = useMemo(
    () => flattenAccounts(data?.other_expenses ?? [], q, expandAll, collapsedAccounts),
    [data?.other_expenses, q, expandAll, collapsedAccounts]
  );

  const totalIncome = useMemo(
    () => (data?.income ?? []).reduce((s, a) => s + a.amount, 0),
    [data?.income]
  );
  const totalCOGS = useMemo(
    () => (data?.cost_of_goods_sold ?? []).reduce((s, a) => s + a.amount, 0),
    [data?.cost_of_goods_sold]
  );
  const grossProfit = data?.gross_profit ?? totalIncome - totalCOGS;

  const totalOpEx = useMemo(
    () => (data?.operating_expenses ?? []).reduce((s, a) => s + a.amount, 0),
    [data?.operating_expenses]
  );
  const operatingProfit = grossProfit - totalOpEx;

  const totalOtherIncome = useMemo(
    () => (data?.other_income ?? []).reduce((s, a) => s + a.amount, 0),
    [data?.other_income]
  );
  const totalOtherExp = useMemo(
    () => (data?.other_expenses ?? []).reduce((s, a) => s + a.amount, 0),
    [data?.other_expenses]
  );
  const netProfit = data?.net_profit ?? operatingProfit + totalOtherIncome - totalOtherExp;

  const totalVisibleRows =
    flatIncome.length +
    flatCOGS.length +
    flatOpEx.length +
    flatOtherIncome.length +
    flatOtherExp.length;

  const isEmpty = !isLoading && !isError && data !== null && totalVisibleRows === 0 && !q;
  const isNetProfitPositive = netProfit >= 0;

  // ── Account row renderer ───────────────────────────────────────────────────
  const renderAccountRow = useCallback(
    (acc: PLAccount, idx: number) => {
      const depth = acc.level ?? 0;
      const hasChildren = (acc.children ?? []).length > 0;
      const isExpanded = expandAll || !!q ? true : !collapsedAccounts.has(acc.id);
      const isGroup = hasChildren;

      return (
        <tr
          key={`${acc.id}-${idx}`}
          onClick={() => hasChildren ? toggleAccount(acc.id) : undefined}
          className={`transition-colors ${
            isGroup
              ? 'bg-slate-50/40 dark:bg-slate-800/20 hover:bg-slate-100/60 dark:hover:bg-slate-700/30 cursor-pointer'
              : 'hover:bg-blue-50/20 dark:hover:bg-blue-950/10 cursor-default'
          }`}
        >
          {/* Toggle icon cell */}
          <td className="w-8 px-1 py-1.5 text-center">
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown className="w-3 h-3 text-slate-400 inline" />
              ) : (
                <ChevronRight className="w-3 h-3 text-slate-400 inline" />
              )
            ) : null}
          </td>

          {/* Code + Name */}
          <td
            className="py-1.5 text-xs"
            style={{ paddingLeft: `${depth * 16 + 12}px` }}
          >
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400 font-semibold shrink-0 w-[72px]">
                {acc.code}
              </span>
              <span
                className={`truncate ${
                  isGroup
                    ? 'font-semibold text-slate-700 dark:text-slate-200'
                    : 'font-normal text-slate-600 dark:text-slate-300'
                }`}
                title={acc.name}
              >
                {acc.name}
              </span>
            </div>
          </td>

          {/* Amount */}
          <AmountCell value={acc.amount} bold={isGroup} />
        </tr>
      );
    },
    [expandAll, q, collapsedAccounts, toggleAccount]
  );

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col min-h-0 bg-white dark:bg-slate-950">

      {/* ── Page Header ────────────────────────────────────────────────────── */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-6 py-4">

        <div className="flex justify-between items-end gap-4 flex-wrap">
          <div>
            <h1 className="text-lg font-bold text-slate-800 dark:text-slate-100 tracking-tight">
              Profit &amp; Loss Statement
            </h1>
            {/* Subtitle meta */}
            <div className="flex flex-wrap items-center gap-3 mt-1.5">
              <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                <Building2 className="w-3 h-3" />
                {filters.companyLabel}
              </span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span className="flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400">
                <CalendarDays className="w-3 h-3" />
                {filters.fiscalPeriod}
              </span>
              <span className="text-slate-300 dark:text-slate-600">·</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {filters.fromDate} → {filters.toDate}
              </span>
            </div>
          </div>

          {/* ── Action Toolbar ──────────────────────────────────────────────── */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={fetchData}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shadow-sm"
            >
              <Download className="w-3.5 h-3.5 text-green-600" />
              Export Excel
            </button>
            <button
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shadow-sm"
            >
              <FileText className="w-3.5 h-3.5 text-red-500" />
              Export PDF
            </button>
            <button
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shadow-sm"
            >
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>
      </div>

      {/* ── Filters ────────────────────────────────────────────────────────── */}
      <div className="border-b border-slate-200 dark:border-slate-800 px-6 py-3 bg-white dark:bg-slate-950 flex flex-wrap gap-3 items-end sticky top-0 z-10">
        {/* From date */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">From</label>
          <input
            type="date"
            value={filters.fromDate}
            onChange={e => setFilter('fromDate', e.target.value)}
            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7"
          />
        </div>
        {/* To date */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">To</label>
          <input
            type="date"
            value={filters.toDate}
            onChange={e => setFilter('toDate', e.target.value)}
            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7"
          />
        </div>
        {/* Fiscal period */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Fiscal Period</label>
          <select
            value={filters.fiscalPeriod}
            onChange={e => setFilter('fiscalPeriod', e.target.value)}
            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7"
          >
            {fiscalOptions && (
              <option value={fiscalOptions.fiscal_name}>{fiscalOptions.fiscal_name}</option>
            )}
            {!fiscalOptions && (
              <option value={filters.fiscalPeriod}>{filters.fiscalPeriod}</option>
            )}
          </select>
        </div>
        {/* Company */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Company</label>
          <div className="h-7 min-w-[180px] px-3 flex items-center rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200">
            {filters.companyLabel}
          </div>
        </div>
        {/* Search */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Search</label>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
            <input
              type="text"
              placeholder="Code or name…"
              value={searchRaw}
              onChange={handleSearchInput}
              className="text-xs pl-6 pr-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7 w-44"
            />
          </div>
        </div>
        {/* Expand all */}
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer mt-auto mb-0.5">
          <input
            type="checkbox"
            checked={filters.expandAll}
            onChange={e => handleExpandAllChange(e.target.checked)}
            className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
          />
          Expand all
        </label>

        {/* Right controls */}
        <div className="ml-auto flex items-center gap-2 mt-auto mb-0.5">
          {(filters.search || !filters.expandAll) && (
            <button
              onClick={handleClearFilters}
              className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
            >
              <XCircle className="w-3 h-3" />
              Clear filters
            </button>
          )}
          <span className="text-[10px] text-slate-400 dark:text-slate-600">
            <SlidersHorizontal className="w-3 h-3 inline mr-1" />
            {totalVisibleRows} rows
          </span>
        </div>
      </div>

      {/* ── Table ──────────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-auto relative">
        <table className="w-full table-fixed text-sm border-collapse">

          {/* Sticky column header */}
          <thead className="sticky top-0 z-30 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 shadow-sm">
            <tr className="text-left">
              <th className="w-8 px-2 py-2" />
              <th className="px-3 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Account
              </th>
              <th className="w-[22%] px-4 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">
                Amount
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">

            {/* ── Loading skeleton ────────────────────────────────────────── */}
            {isLoading && Array.from({ length: 16 }).map((_, i) => (
              <SkeletonRow key={i} cols={3} />
            ))}

            {/* ── Error state ─────────────────────────────────────────────── */}
            {isError && !isLoading && (
              <tr>
                <td colSpan={3} className="px-6 py-16 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <AlertTriangle className="w-8 h-8 text-red-400" />
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                      {errorMsg || 'Failed to load profit & loss data.'}
                    </p>
                    <button
                      onClick={fetchData}
                      className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors"
                    >
                      Retry
                    </button>
                  </div>
                </td>
              </tr>
            )}

            {/* ── Empty state ─────────────────────────────────────────────── */}
            {isEmpty && (
              <tr>
                <td colSpan={3} className="px-6 py-16 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <Activity className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                    <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                      No profit &amp; loss data found
                    </p>
                    <button
                      onClick={fetchData}
                      className="px-4 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                    >
                      Reload
                    </button>
                  </div>
                </td>
              </tr>
            )}

            {/* ── Data rows ───────────────────────────────────────────────── */}
            {!isLoading && !isError && data && (
              <>
                {/* ── 1. Revenue / Income ─────────────────────────────────── */}
                <SectionHeaderRow
                  label="Revenue / Income"
                  isCollapsed={collapsedSections.has('income')}
                  onToggle={() => toggleSection('income')}
                  count={flatIncome.length}
                />
                {!collapsedSections.has('income') && flatIncome.map((acc, i) =>
                  renderAccountRow(acc, i)
                )}
                <SubtotalRow
                  label="Total Revenue"
                  value={totalIncome}
                  colored={false}
                />

                {/* ── 2. Cost of Goods Sold ───────────────────────────────── */}
                <SectionHeaderRow
                  label="Less: Cost of Goods Sold"
                  isCollapsed={collapsedSections.has('cogs')}
                  onToggle={() => toggleSection('cogs')}
                  count={flatCOGS.length}
                />
                {!collapsedSections.has('cogs') && flatCOGS.map((acc, i) =>
                  renderAccountRow(acc, i)
                )}
                <SubtotalRow
                  label="Total Cost of Goods Sold"
                  value={totalCOGS}
                  colored={false}
                />

                {/* ── Gross Profit ────────────────────────────────────────── */}
                <SubtotalRow
                  label="Gross Profit"
                  value={grossProfit}
                  colored
                  highlight
                />

                {/* ── 3. Operating Expenses ───────────────────────────────── */}
                <SectionHeaderRow
                  label="Operating Expenses"
                  isCollapsed={collapsedSections.has('opex')}
                  onToggle={() => toggleSection('opex')}
                  count={flatOpEx.length}
                />
                {!collapsedSections.has('opex') && flatOpEx.map((acc, i) =>
                  renderAccountRow(acc, i)
                )}
                <SubtotalRow
                  label="Total Operating Expenses"
                  value={totalOpEx}
                  colored={false}
                />

                {/* ── Operating Profit ────────────────────────────────────── */}
                <SubtotalRow
                  label="Operating Profit"
                  value={operatingProfit}
                  colored
                  highlight
                />

                {/* ── 4. Other Income ─────────────────────────────────────── */}
                <SectionHeaderRow
                  label="Other Income"
                  isCollapsed={collapsedSections.has('other_income')}
                  onToggle={() => toggleSection('other_income')}
                  count={flatOtherIncome.length}
                />
                {!collapsedSections.has('other_income') && flatOtherIncome.map((acc, i) =>
                  renderAccountRow(acc, i)
                )}
                <SubtotalRow
                  label="Total Other Income"
                  value={totalOtherIncome}
                  colored={false}
                />

                {/* ── 5. Other Expenses ───────────────────────────────────── */}
                <SectionHeaderRow
                  label="Other Expenses"
                  isCollapsed={collapsedSections.has('other_expenses')}
                  onToggle={() => toggleSection('other_expenses')}
                  count={flatOtherExp.length}
                />
                {!collapsedSections.has('other_expenses') && flatOtherExp.map((acc, i) =>
                  renderAccountRow(acc, i)
                )}
                <SubtotalRow
                  label="Total Other Expenses"
                  value={totalOtherExp}
                  colored={false}
                />
              </>
            )}
          </tbody>

          {/* ── Footer Totals ───────────────────────────────────────────────── */}
          {!isLoading && !isError && data && (
            <tfoot>
              {/* Net Profit Before Tax */}
              <tr
                className={`sticky bottom-0 font-bold border-t-2 ${
                  isNetProfitPositive
                    ? 'bg-emerald-900 dark:bg-emerald-900 border-emerald-700'
                    : 'bg-red-900 dark:bg-red-900 border-red-700'
                } text-white`}
              >
                <td className="w-8" />
                <td className="px-3 py-3 text-[11px] uppercase tracking-widest flex items-center gap-2">
                  {isNetProfitPositive ? (
                    <TrendingUp className="w-4 h-4 text-emerald-300 shrink-0" />
                  ) : (
                    <TrendingDown className="w-4 h-4 text-red-300 shrink-0" />
                  )}
                  Net Profit Before Tax
                </td>
                <td
                  className={`px-4 py-3 text-right font-mono text-sm font-bold tabular-nums whitespace-nowrap ${
                    isNetProfitPositive ? 'text-emerald-200' : 'text-red-200'
                  }`}
                >
                  {fmt(netProfit)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* ── Status Banner ──────────────────────────────────────────────────── */}
      {!isLoading && !isError && data && (
        <div
          className={`flex items-center gap-3 px-6 py-2.5 border-t text-xs font-semibold tracking-wide uppercase ${
            isNetProfitPositive
              ? 'bg-emerald-50 dark:bg-emerald-900/20 border-emerald-100 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400'
              : 'bg-red-50 dark:bg-red-900/20 border-red-100 dark:border-red-800 text-red-700 dark:text-red-400'
          }`}
        >
          {isNetProfitPositive ? (
            <>
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Net Profit: {fmt(netProfit)} — Profitable Period
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Net Loss: {fmt(Math.abs(netProfit))} — Review Expenses
            </>
          )}
          {isLoading && <Loader2 className="w-3 h-3 ml-auto animate-spin text-slate-400" />}
        </div>
      )}
    </div>
  );
};

export default ProfitAndLoss;