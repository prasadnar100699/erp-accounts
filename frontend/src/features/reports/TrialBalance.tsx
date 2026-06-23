// frontend/src/features/reports/TrialBalance.tsx
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  Download,
  Printer,
  Calendar,
  Activity,
  CheckCircle2,
  AlertTriangle,
  ChevronRight,
  ChevronDown,
  Search,
  RefreshCw,
  FileText,
  XCircle,
  Loader2,
  SlidersHorizontal,
} from 'lucide-react';
import { useTrialBalance, useTrialBalanceRefresh } from '@/hooks/useTrialBalance';
import type { TBRow, TBTotals } from '@/services/trialBalanceApi';

// ─── Filter types ─────────────────────────────────────────────────────────────

export interface TBFilters {
  fromDate: string;
  toDate: string;
  fiscalPeriod: string;
  companyId: number;
  companyLabel: string;
  search: string;
  includeZero: boolean;
  expandAll: boolean;
  accountGroup: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(v: number | string | null | undefined): string {

  const amount = Number(v || 0);

  return amount.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function matchSearch(r: TBRow, q: string): boolean {
  if (!q) return true;
  const lq = q.toLowerCase();
  return r.name.toLowerCase().includes(lq) || r.code.toLowerCase().includes(lq);
}

function anyChildMatch(r: TBRow, q: string): boolean {
  if (matchSearch(r, q)) return true;
  return (r.children ?? []).some(c => anyChildMatch(c, q));
}

function highlightText(text: string, q: string): React.ReactNode {
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-yellow-100 dark:bg-yellow-900/40 text-yellow-800 dark:text-yellow-300 rounded-sm px-0.5">
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

const today = new Date();

const storedUser = localStorage.getItem("user");

const parsedUser = storedUser
  ? JSON.parse(storedUser)
  : null;

const defaultCompanyId =
  parsedUser?.company?.company_key ?? 1;

const defaultCompanyName =
  parsedUser?.company?.company_name ?? "Default Company";
// Default to current month
const defaultFrom = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-01`;
const defaultTo   = today.toISOString().slice(0, 10);

// ─── Sub-components ───────────────────────────────────────────────────────────

interface NumCellProps { value: number; className?: string }
const NumCell: React.FC<NumCellProps> = ({ value, className = '' }) => (
  <td className={`px-3 py-2 text-right font-mono text-xs tabular-nums  whitespace-nowrap ${
    value === 0 ? 'text-slate-300 dark:text-slate-700' : 'text-slate-800 dark:text-slate-200'
  } ${className}`}>
    {fmt(value)}
  </td>
);

const SkeletonRow: React.FC<{ cols: number }> = ({ cols }) => (
  <tr>
    {Array.from({ length: cols }).map((_, i) => (
      <td key={i} className="px-3 py-2">
        <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded animate-pulse"
          style={{ width: i === 2 ? '60%' : i === 0 ? '20%' : '80%' }} />
      </td>
    ))}
  </tr>
);

// ─── Visible row type ─────────────────────────────────────────────────────────

interface VisibleRow {
  row: TBRow;
  depth: number; // visual indent depth (may differ from row.level for display)
}

// ─── Main Component ───────────────────────────────────────────────────────────

export const TrialBalance: React.FC = () => {
  // ── State ──────────────────────────────────────────────────────────────────
  const [filters, setFilters] = useState<TBFilters>({
    fromDate:     defaultFrom,
    toDate:       defaultTo,
    fiscalPeriod: `FY ${today.getFullYear()}-${String(today.getFullYear() + 1).slice(2)}`,
    companyId:    defaultCompanyId,
    companyLabel: defaultCompanyName,
    search:       '',
    includeZero:  false,
    expandAll:    true,
    accountGroup: 'all',
  });

  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [searchRaw, setSearchRaw] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [fiscalData, setFiscalData] = useState<any>(null);
  const [groupOptions, setGroupOptions] = useState<any[]>([]);

  useEffect(() => {

    const loadDropdowns = async () => {

      try {

        // Fiscal Period
        const fiscalRes = await fetch(
          `/api/v1/trial-balance/active-fiscal-period?company_id=${filters.companyId}`
        );

        const fiscalJson = await fiscalRes.json();

        if (fiscalJson.success) {

          setFiscalData(fiscalJson.data);

          const today = new Date();

          const currentMonthStart = new Date(
            today.getFullYear(),
            today.getMonth(),
            1
          );

          const formatDate = (date: Date) =>
            date.toISOString().split("T")[0];

          setFilters(prev => ({
            ...prev,

            fiscalPeriod: fiscalJson.data.fiscal_name,

            // Current month auto selected
            fromDate: formatDate(currentMonthStart),
            toDate: formatDate(today),
          }));
        }

        // Groups
        const groupRes = await fetch(
          `/api/v1/trial-balance/account-groups`
        );

        const groupJson = await groupRes.json();

        if (groupJson.success) {
          setGroupOptions(groupJson.data);
        }

      } catch (err) {
        console.error(err);
      }
    };

    loadDropdowns();

  }, []);

  // ── API ────────────────────────────────────────────────────────────────────
  const queryParams = useMemo(() => ({
    from_date:            filters.fromDate,
    to_date:              filters.toDate,
    company_id:           filters.companyId,
    include_zero_balance: filters.includeZero,
  }), [filters.fromDate, filters.toDate, filters.companyId, filters.includeZero]);

  const { data, isLoading, isError, error, refetch } = useTrialBalance({ params: queryParams });
  const invalidate = useTrialBalanceRefresh();

  const rows:   TBRow[]   = data?.rows   ?? [];
  const totals: TBTotals  = data?.totals ?? {
    openingDebit: 0, openingCredit: 0,
    periodDebit:  0, periodCredit:  0,
    closingDebit: 0, closingCredit: 0,
  };
  const isBalanced = data?.isBalanced ?? true;
  const diff = Math.abs(totals.closingDebit - totals.closingCredit);

  // ── Filter helpers ─────────────────────────────────────────────────────────
  const setFilter = useCallback(<K extends keyof TBFilters>(key: K, value: TBFilters[K]) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  }, []);

  const handleSearchInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchRaw(e.target.value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setFilter('search', e.target.value), 200);
  };

  const handleExpandAllChange = (checked: boolean) => {
    setFilter('expandAll', checked);
    if (checked) setCollapsed(new Set());
  };

  const toggleCollapsed = (id: number) => {
    setFilter('expandAll', false);
    setCollapsed(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  };

  const handleRefresh = () => {
    invalidate();
    refetch();
  };

  const handleClearFilters = () => {
    setFilters(prev => ({
      ...prev,
      search: '',
      includeZero: false,
      expandAll: true,
      accountGroup: 'all',
    }));
    setSearchRaw('');
    setCollapsed(new Set());
  };

  // ── Build visible rows from nested tree ────────────────────────────────────
  const visibleRows = useMemo<VisibleRow[]>(() => {
    const q      = filters.search.trim();
    const expand = filters.expandAll;
    const result: VisibleRow[] = [];

    function walk(nodes: TBRow[]) {
      for (const r of nodes) {
        const matchDirect  = matchSearch(r, q);
        const matchInChild = (r.children ?? []).some(c => anyChildMatch(c, q));
        if (q && !matchDirect && !matchInChild) continue;

        // Account group filter (top-level name match)
        if (filters.accountGroup !== 'all') {
          // Find the root ancestor name by checking top-level rows
          // Simple approach: only show rows whose top-level group name matches
          const topGroups: Record<string, string[]> = {
            Assets:      ['Assets'],
            Liabilities: ['Liabilities', 'Accounts Payable'],
            Income:      ['Income'],
            Expenses:    ['Expenses'],
            Equity:      ['Equity'],
          };
          const allowed = topGroups[filters.accountGroup] ?? [];
          // We check this at tree level 0 only, so skip non-matching roots
          if (r.level === 0 && !allowed.some(a => r.name.toLowerCase().includes(a.toLowerCase()))) continue;
        }

        const hasChildren = (r.children ?? []).length > 0;
        const isExpanded  = expand || !!q ? true : !collapsed.has(r.id);

        result.push({ row: r, depth: r.level });

        if (hasChildren && isExpanded) walk(r.children);
      }
    }

    walk(rows);
    return result;
  }, [rows, filters.search, filters.expandAll, filters.accountGroup, collapsed]);

  const isEmpty = !isLoading && !isError && visibleRows.length === 0;

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col min-h-0 bg-white dark:bg-slate-950">

      {/* ── Page Header ──────────────────────────────────────────────────── */}
      <div className="flex justify-between items-end border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-6 py-4 gap-4 flex-wrap">
        {/* ── Action Toolbar ──────────────────────────────────────────────── */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={handleRefresh}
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

      {/* ── Filters ──────────────────────────────────────────────────────── */}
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
        {/* <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Fiscal Period</label>
          <select
            value={filters.fiscalPeriod}
            onChange={e => setFilter('fiscalPeriod', e.target.value)}
            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7"
          >
          </select>
        </div> */}
        {/* Company */}
        <div className="flex flex-col gap-0.5">
          <div className="flex flex-col gap-0.5">
            <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">
              Company
            </label>

            <div className="
              h-7 min-w-[180px]
              px-3
              flex items-center
              rounded
              border border-slate-200 dark:border-slate-700
              bg-slate-100 dark:bg-slate-800
              text-xs font-medium
              text-slate-700 dark:text-slate-200
            ">
              {filters.companyLabel}
            </div>
          </div>
        </div>
        {/* Account group */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Group</label>
          <select
            value={filters.accountGroup}
            onChange={e => setFilter('accountGroup', e.target.value)}
            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7"
          >
            <option value="all">All Groups</option>

            {groupOptions.map((group) => (
              <option
                key={group.id}
                value={group.name}
              >
                {group.code} - {group.name}
              </option>
            ))}
          </select>
        </div>
        {/* Ledger search */}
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

        {/* Checkboxes */}
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer mt-auto mb-0.5">
          <input
            type="checkbox"
            checked={filters.includeZero}
            onChange={e => setFilter('includeZero', e.target.checked)}
            className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
          />
          Zero balances
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer mt-auto mb-0.5">
          <input
            type="checkbox"
            checked={filters.expandAll}
            onChange={e => handleExpandAllChange(e.target.checked)}
            className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
          />
          Expand all
        </label>

        {/* Active filters indicator */}
        <div className="ml-auto flex items-center gap-2 mt-auto mb-0.5">
          {(filters.search || !filters.expandAll || filters.includeZero || filters.accountGroup !== 'all') && (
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
            {visibleRows.length} rows
          </span>
        </div>
      </div>

      {/* ── Table ────────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-auto relative">
        <table className="w-full table-fixed text-sm border-collapse">
          {/* Sticky column header */}
          <thead className="sticky top-0 z-30 bg-slate-100 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700 shadow-sm">
            <tr className="text-left">
              <th className="w-6 px-2 py-2" />

              <th className="w-[90px] px-2 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Code
              </th>

              <th className="w-[28%] px-3 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Ledger Name
              </th>

              <th className="w-[12%] px-2 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">
                Op. Debit
              </th>

              <th className="w-[12%] px-2 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">
                Op. Credit
              </th>

              <th className="w-[12%] px-2 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">
                Pd. Debit
              </th>

              <th className="w-[12%] px-2 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">
                Pd. Credit
              </th>

              <th className="w-[12%] px-2 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right bg-blue-50 dark:bg-blue-950/40">
                Cl. Debit
              </th>

              <th className="w-[12%] px-2 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right bg-blue-50 dark:bg-blue-950/40">
                Cl. Credit
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">

            {/* Loading skeleton */}
            {isLoading && Array.from({ length: 12 }).map((_, i) => (
              <SkeletonRow key={i} cols={9} />
            ))}

            {/* Error state */}
            {isError && !isLoading && (
              <tr>
                <td colSpan={9} className="px-6 py-16 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <AlertTriangle className="w-8 h-8 text-red-400" />
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                      {(error as Error)?.message || 'Failed to load trial balance data.'}
                    </p>
                    <button
                      onClick={handleRefresh}
                      className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors"
                    >
                      Retry
                    </button>
                  </div>
                </td>
              </tr>
            )}

            {/* Empty state */}
            {isEmpty && (
              <tr>
                <td colSpan={9} className="px-6 py-16 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <Activity className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                    <p className="text-sm font-medium text-slate-500 dark:text-slate-400">No trial balance records found</p>
                    <button
                      onClick={handleClearFilters}
                      className="px-4 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors"
                    >
                      Clear filters
                    </button>
                  </div>
                </td>
              </tr>
            )}

            {/* Data rows */}
            {!isLoading && !isError && visibleRows.map(({ row: r }) => {
              const isGroup     = r.isGroup;
              const hasChildren = (r.children ?? []).length > 0;
              const isExpanded  = filters.expandAll || filters.search ? true : !collapsed.has(r.id);

              return (
                <tr
                  key={r.id}
                  onClick={() => hasChildren ? toggleCollapsed(r.id) : undefined}
                  className={`
                    transition-colors
                    ${isGroup
                      ? 'bg-slate-50/60 dark:bg-slate-800/30 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 cursor-pointer'
                      : 'hover:bg-blue-50/30 dark:hover:bg-blue-950/10 cursor-default'}
                    ${r.level === 0 ? 'border-t-2 border-t-slate-200 dark:border-t-slate-700' : ''}
                  `}
                >
                  {/* Expand toggle */}
                  <td className="w-6 px-1 py-2 text-center">
                    {hasChildren ? (
                      isExpanded
                        ? <ChevronDown className="w-3.5 h-3.5 text-slate-400 inline" />
                        : <ChevronRight className="w-3.5 h-3.5 text-slate-400 inline" />
                    ) : null}
                  </td>

                  {/* Code */}
                  <td className="px-3 py-2 font-mono text-[11px] text-blue-600 dark:text-blue-400 font-semibold whitespace-nowrap">
                    {r.code}
                  </td>

                  {/* Name */}
                  <td
                    className={`px-3 py-2 text-xs truncate ${
                      isGroup
                        ? 'font-semibold text-slate-700 dark:text-slate-200'
                        : 'font-normal text-slate-700 dark:text-slate-300'
                    }`}
                    style={{ paddingLeft: `${r.level * 14 + 12}px` }}
                  >
                    {highlightText(r.name, filters.search)}
                  </td>

                  {/* Opening */}
                  <NumCell value={r.openingDebit} />
                  <NumCell value={r.openingCredit} />

                  {/* Period */}
                  <NumCell value={r.periodDebit} />
                  <NumCell value={r.periodCredit} />

                  {/* Closing – accent (pre-computed by backend) */}
                  <NumCell value={r.closingDebit}  className="bg-blue-50/40 dark:bg-blue-950/20" />
                  <NumCell value={r.closingCredit} className="bg-blue-50/40 dark:bg-blue-950/20" />
                </tr>
              );
            })}
          </tbody>

          {/* ── Grand Totals Footer ───────────────────────────────────────── */}
          {!isLoading && !isError && !isEmpty && (
            <tfoot>
              <tr className="bg-slate-900 dark:bg-slate-800 text-white font-bold sticky bottom-0">
                <td />
                <td />
                <td className="px-3 py-3 text-[10px] uppercase tracking-widest text-slate-300">
                  Grand Total
                </td>
                <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-100 border-l border-slate-700">
                  {fmt(totals.openingDebit)}
                </td>
                <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-100 border-l border-slate-700">
                  {fmt(totals.openingCredit)}
                </td>
                <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-100 border-l border-slate-700">
                  {fmt(totals.periodDebit)}
                </td>
                <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-slate-100 border-l border-slate-700">
                  {fmt(totals.periodCredit)}
                </td>
                <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-blue-300 border-l border-slate-700 bg-blue-900/30">
                  {fmt(totals.closingDebit)}
                </td>
                <td className="px-3 py-3 text-right font-mono text-xs tabular-nums text-blue-300 border-l border-slate-700 bg-blue-900/30">
                  {fmt(totals.closingCredit)}
                </td>
              </tr>

              {/* Difference row */}
              <tr className={`${isBalanced ? 'bg-slate-800' : 'bg-red-900'} sticky bottom-0 text-white`}>
                <td colSpan={6} className="px-4 py-2 text-[10px] uppercase tracking-widest text-slate-400">
                  Difference (Dr – Cr)
                </td>
                <td
                  colSpan={3}
                  className={`px-3 py-2 text-right font-mono text-xs font-bold ${
                    isBalanced ? 'text-green-400' : 'text-red-300'
                  }`}
                >
                  {isBalanced ? '✓ Balanced' : `⚠ ${fmt(diff)}`}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* ── Balance Status Banner ─────────────────────────────────────────── */}
      {!isLoading && !isError && !isEmpty && (
        <div
          className={`flex items-center gap-3 px-6 py-2.5 border-t text-xs font-semibold tracking-wide uppercase ${
            isBalanced
              ? 'bg-green-50 dark:bg-green-900/20 border-green-100 dark:border-green-800 text-green-700 dark:text-green-400'
              : 'bg-red-50 dark:bg-red-900/20 border-red-100 dark:border-red-800 text-red-700 dark:text-red-400'
          }`}
        >
          {isBalanced
            ? <><CheckCircle2 className="w-4 h-4" /> Ledger Balance Verified: Debits Equal Credits</>
            : <><AlertTriangle className="w-4 h-4" /> Imbalance Detected: Difference of {fmt(diff)} — Review Postings</>
          }
          {isLoading && <Loader2 className="w-3 h-3 ml-auto animate-spin text-slate-400" />}
        </div>
      )}
    </div>
  );
};

export default TrialBalance;