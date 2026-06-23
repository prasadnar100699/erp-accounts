// frontend/src/features/reports/BalanceSheet.tsx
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
  SlidersHorizontal,
  Loader2,
  Building2,
  CalendarDays,
  Landmark,
  ShieldAlert,
  Sprout,
} from 'lucide-react';

// ─── Types ────────────────────────────────────────────────────────────────────

export interface BSAccount {
  id: number;
  code: string;
  name: string;
  amount: number;
  children?: BSAccount[];
  level?: number;
}

export interface BSData {
  assets: BSAccount[];
  liabilities: BSAccount[];
  equity: BSAccount[];
  current_year_profit: number;
  total_assets: number;
  total_liabilities: number;
  total_equity: number;
  is_balanced: boolean;
}

export interface BSFilters {
  fromDate: string;
  toDate: string;
  fiscalPeriod: string;
  companyId: number;
  companyLabel: string;
  search: string;
  includeZero: boolean;
  expandAll: boolean;
  category: 'all' | 'assets' | 'liabilities' | 'equity';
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

function matchSearch(acc: BSAccount, q: string): boolean {
  if (!q) return true;
  const lq = q.toLowerCase();
  return acc.name.toLowerCase().includes(lq) || acc.code.toLowerCase().includes(lq);
}

function anyChildMatch(acc: BSAccount, q: string): boolean {
  if (matchSearch(acc, q)) return true;
  return (acc.children ?? []).some(c => anyChildMatch(c, q));
}

function flattenAccounts(
  accounts: BSAccount[],
  q: string,
  includeZero: boolean,
  expandAll: boolean,
  collapsed: Set<number>,
  depth = 0
): BSAccount[] {
  const result: BSAccount[] = [];
  for (const acc of accounts) {
    if (!includeZero && acc.amount === 0 && !q) continue;
    const matchDirect = matchSearch(acc, q);
    const matchInChild = (acc.children ?? []).some(c => anyChildMatch(c, q));
    if (q && !matchDirect && !matchInChild) continue;

    result.push({ ...acc, level: depth });

    const hasChildren = (acc.children ?? []).length > 0;
    const isExpanded = expandAll || !!q ? true : !collapsed.has(acc.id);
    if (hasChildren && isExpanded) {
      result.push(...flattenAccounts(acc.children!, q, includeZero, expandAll, collapsed, depth + 1));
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

const SkeletonRow: React.FC = () => (
  <tr>
    <td className="px-2 py-2 w-8">
      <div className="h-3 w-3 bg-slate-200 dark:bg-slate-700 rounded animate-pulse mx-auto" />
    </td>
    <td className="px-3 py-2">
      <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded animate-pulse" style={{ width: '18%' }} />
    </td>
    <td className="px-3 py-2">
      <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded animate-pulse" style={{ width: '60%' }} />
    </td>
    <td className="px-4 py-2">
      <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded animate-pulse ml-auto" style={{ width: '35%' }} />
    </td>
  </tr>
);

type SectionAccent = 'blue' | 'amber' | 'emerald';

interface SectionHeaderRowProps {
  label: string;
  icon: React.ReactNode;
  accent: SectionAccent;
  isCollapsed: boolean;
  onToggle: () => void;
  count?: number;
}

const accentMap: Record<SectionAccent, {
  bg: string; border: string; text: string; iconBg: string;
}> = {
  blue: {
    bg: 'bg-blue-50/80 dark:bg-blue-950/30',
    border: 'border-t-2 border-blue-300 dark:border-blue-700',
    text: 'text-blue-800 dark:text-blue-200',
    iconBg: 'bg-blue-100 dark:bg-blue-900/50',
  },
  amber: {
    bg: 'bg-amber-50/80 dark:bg-amber-950/30',
    border: 'border-t-2 border-amber-300 dark:border-amber-700',
    text: 'text-amber-800 dark:text-amber-200',
    iconBg: 'bg-amber-100 dark:bg-amber-900/50',
  },
  emerald: {
    bg: 'bg-emerald-50/80 dark:bg-emerald-950/30',
    border: 'border-t-2 border-emerald-300 dark:border-emerald-700',
    text: 'text-emerald-800 dark:text-emerald-200',
    iconBg: 'bg-emerald-100 dark:bg-emerald-900/50',
  },
};

const SectionHeaderRow: React.FC<SectionHeaderRowProps> = ({
  label,
  icon,
  accent,
  isCollapsed,
  onToggle,
  count,
}) => {
  const a = accentMap[accent];
  return (
    <tr
      className={`${a.bg} ${a.border} cursor-pointer hover:brightness-95 transition-all`}
      onClick={onToggle}
    >
      <td className="w-8 px-2 py-3 text-center">
        {isCollapsed ? (
          <ChevronRight className={`w-3.5 h-3.5 inline ${a.text}`} />
        ) : (
          <ChevronDown className={`w-3.5 h-3.5 inline ${a.text}`} />
        )}
      </td>
      <td colSpan={3} className={`px-3 py-3`}>
        <div className="flex items-center gap-2">
          <span className={`p-1 rounded ${a.iconBg}`}>{icon}</span>
          <span className={`text-[11px] font-bold uppercase tracking-widest ${a.text}`}>
            {label}
          </span>
          {count !== undefined && (
            <span className="text-[9px] font-normal text-slate-400 ml-1">({count})</span>
          )}
        </div>
      </td>
    </tr>
  );
};

interface SubtotalRowProps {
  label: string;
  value: number;
  accent: SectionAccent;
  isGrandTotal?: boolean;
}

const subtotalAccentMap: Record<SectionAccent, { bg: string; text: string; amtText: string }> = {
  blue: {
    bg: 'bg-blue-100/60 dark:bg-blue-900/20',
    text: 'text-blue-800 dark:text-blue-300',
    amtText: 'text-blue-800 dark:text-blue-300',
  },
  amber: {
    bg: 'bg-amber-100/60 dark:bg-amber-900/20',
    text: 'text-amber-800 dark:text-amber-300',
    amtText: 'text-amber-800 dark:text-amber-300',
  },
  emerald: {
    bg: 'bg-emerald-100/60 dark:bg-emerald-900/20',
    text: 'text-emerald-800 dark:text-emerald-300',
    amtText: 'text-emerald-800 dark:text-emerald-300',
  },
};

const SubtotalRow: React.FC<SubtotalRowProps> = ({ label, value, accent, isGrandTotal = false }) => {
  const a = subtotalAccentMap[accent];
  return (
    <tr className={`${a.bg} border-t border-slate-200 dark:border-slate-700`}>
      <td className="w-8" />
      <td />
      <td className={`px-3 py-2.5 text-xs font-bold ${a.text} ${isGrandTotal ? 'uppercase tracking-wide' : ''}`}>
        {label}
      </td>
      <td className={`px-4 py-2.5 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap ${a.amtText}`}>
        {fmt(value)}
      </td>
    </tr>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const BalanceSheet: React.FC = () => {
  // ── State ──────────────────────────────────────────────────────────────────
  const [filters, setFilters] = useState<BSFilters>({
    fromDate: defaultFrom,
    toDate: defaultTo,
    fiscalPeriod: `FY ${today.getFullYear()}-${String(today.getFullYear() + 1).slice(2)}`,
    companyId: defaultCompanyId,
    companyLabel: defaultCompanyName,
    search: '',
    includeZero: false,
    expandAll: true,
    category: 'all',
  });

  const [searchRaw, setSearchRaw] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [collapsedSections, setCollapsedSections] = useState<Set<string>>(new Set());
  const [collapsedAccounts, setCollapsedAccounts] = useState<Set<number>>(new Set());

  const [data, setData] = useState<BSData | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isError, setIsError] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [fiscalData, setFiscalData] = useState<FiscalPeriodData | null>(null);

  // ── Load fiscal period ─────────────────────────────────────────────────────
  useEffect(() => {
    const load = async () => {
      try {
        const res = await axios.get(
          `/api/v1/balance-sheet/active-fiscal-period?company_id=${filters.companyId}`
        );
        if (res.data?.success && res.data?.data) {
          const fd: FiscalPeriodData = res.data.data;
          setFiscalData(fd);
          setFilters(prev => ({
            ...prev,
            fiscalPeriod: fd.fiscal_name,
            fromDate: fd.start_date,
            toDate: fd.end_date,
          }));
        }
      } catch {
        // ignore silently
      }
    };
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Fetch Balance Sheet data ───────────────────────────────────────────────
  const fetchData = useCallback(async () => {
    setIsLoading(true);
    setIsError(false);
    setErrorMsg('');
    try {
      const res = await axios.get('/api/v1/balance-sheet/', {
        params: {
          from_date: filters.fromDate,
          to_date: filters.toDate,
          company_id: filters.companyId,
          include_zero_balance: filters.includeZero,
        },
      });
      if (res.data?.success) {
        setData(res.data.data);
      } else {
        throw new Error(res.data?.message || 'Unexpected response');
      }
    } catch (err: any) {
      setIsError(true);
      setErrorMsg(
        err?.response?.data?.message || err?.message || 'Failed to load balance sheet data.'
      );
    } finally {
      setIsLoading(false);
    }
  }, [filters.fromDate, filters.toDate, filters.companyId, filters.includeZero]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // ── Helpers ────────────────────────────────────────────────────────────────
  const setFilter = useCallback(<K extends keyof BSFilters>(key: K, value: BSFilters[K]) => {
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
      includeZero: false,
      expandAll: true,
      category: 'all',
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

  const toggleAccount = useCallback(
    (id: number) => {
      setFilter('expandAll', false);
      setCollapsedAccounts(prev => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
      });
    },
    [setFilter]
  );

  // ── Flat rows per section ──────────────────────────────────────────────────
  const q = filters.search.trim();
  const { expandAll, includeZero } = filters;

  const flatAssets = useMemo(
    () => flattenAccounts(data?.assets ?? [], q, includeZero, expandAll, collapsedAccounts),
    [data?.assets, q, includeZero, expandAll, collapsedAccounts]
  );
  const flatLiabilities = useMemo(
    () => flattenAccounts(data?.liabilities ?? [], q, includeZero, expandAll, collapsedAccounts),
    [data?.liabilities, q, includeZero, expandAll, collapsedAccounts]
  );
  const flatEquity = useMemo(
    () => flattenAccounts(data?.equity ?? [], q, includeZero, expandAll, collapsedAccounts),
    [data?.equity, q, includeZero, expandAll, collapsedAccounts]
  );

  const totalRows = flatAssets.length + flatLiabilities.length + flatEquity.length;

  const showAssets = filters.category === 'all' || filters.category === 'assets';
  const showLiabilities = filters.category === 'all' || filters.category === 'liabilities';
  const showEquity = filters.category === 'all' || filters.category === 'equity';

  const totalAssets = data?.total_assets ?? 0;
  const totalLiabilities = data?.total_liabilities ?? 0;
  const totalEquity = data?.total_equity ?? 0;
  const currentYearProfit = data?.current_year_profit ?? 0;
  const isBalanced = data?.is_balanced ?? true;
  const diff = Math.abs(totalAssets - (totalLiabilities + totalEquity));

  const isEmpty = !isLoading && !isError && data !== null && totalRows === 0;

  // ── Account row renderer ───────────────────────────────────────────────────
  const renderAccountRow = useCallback(
    (acc: BSAccount, idx: number, codeColor: string) => {
      const depth = acc.level ?? 0;
      const hasChildren = (acc.children ?? []).length > 0;
      const isExpanded = expandAll || !!q ? true : !collapsedAccounts.has(acc.id);
      const isGroup = hasChildren;
      const isZero = acc.amount === 0;

      return (
        <tr
          key={`${acc.id}-${idx}`}
          onClick={() => (hasChildren ? toggleAccount(acc.id) : undefined)}
          className={`transition-colors ${
            isGroup
              ? 'bg-slate-50/50 dark:bg-slate-800/20 hover:bg-slate-100/70 dark:hover:bg-slate-700/30 cursor-pointer'
              : 'hover:bg-blue-50/20 dark:hover:bg-blue-950/10 cursor-default'
          }`}
        >
          {/* Toggle */}
          <td className="w-8 px-1 py-1.5 text-center">
            {hasChildren ? (
              isExpanded ? (
                <ChevronDown className="w-3 h-3 text-slate-400 inline" />
              ) : (
                <ChevronRight className="w-3 h-3 text-slate-400 inline" />
              )
            ) : null}
          </td>

          {/* Code */}
          <td className="px-3 py-1.5 w-[90px]">
            <span className={`font-mono text-[10px] font-semibold whitespace-nowrap ${codeColor}`}>
              {acc.code}
            </span>
          </td>

          {/* Name */}
          <td
            className="py-1.5 text-xs"
            style={{ paddingLeft: `${depth * 16 + 12}px` }}
          >
            <span
              className={`block truncate ${
                isGroup
                  ? 'font-semibold text-slate-700 dark:text-slate-200'
                  : 'font-normal text-slate-600 dark:text-slate-300'
              }`}
              title={acc.name}
            >
              {acc.name}
            </span>
          </td>

          {/* Amount */}
          <td
            className={`px-4 py-1.5 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
              isGroup ? 'font-semibold' : 'font-normal'
            } ${
              isZero
                ? 'text-slate-300 dark:text-slate-700'
                : 'text-slate-800 dark:text-slate-200'
            }`}
          >
            {fmt(acc.amount)}
          </td>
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
              Balance Sheet
            </h1>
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

          {/* Toolbar */}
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

      {/* ── Filters Bar ────────────────────────────────────────────────────── */}
      <div className="border-b border-slate-200 dark:border-slate-800 px-6 py-3 bg-white dark:bg-slate-950 flex flex-wrap gap-3 items-end sticky top-0 z-10">
        {/* From */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">From</label>
          <input
            type="date"
            value={filters.fromDate}
            onChange={e => setFilter('fromDate', e.target.value)}
            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7"
          />
        </div>
        {/* To */}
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
            {fiscalData ? (
              <option value={fiscalData.fiscal_name}>{fiscalData.fiscal_name}</option>
            ) : (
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
        {/* Category */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Category</label>
          <select
            value={filters.category}
            onChange={e => setFilter('category', e.target.value as BSFilters['category'])}
            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7"
          >
            <option value="all">All</option>
            <option value="assets">Assets</option>
            <option value="liabilities">Liabilities</option>
            <option value="equity">Equity</option>
          </select>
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

        {/* Right controls */}
        <div className="ml-auto flex items-center gap-2 mt-auto mb-0.5">
          {(filters.search || !filters.expandAll || filters.includeZero || filters.category !== 'all') && (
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
            {totalRows} rows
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
              <th className="w-[90px] px-3 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Code
              </th>
              <th className="px-3 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Ledger Name
              </th>
              <th className="w-[22%] px-4 py-2 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right">
                Amount
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">

            {/* Loading */}
            {isLoading && Array.from({ length: 18 }).map((_, i) => (
              <SkeletonRow key={i} />
            ))}

            {/* Error */}
            {isError && !isLoading && (
              <tr>
                <td colSpan={4} className="px-6 py-16 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <AlertTriangle className="w-8 h-8 text-red-400" />
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-300">
                      {errorMsg}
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

            {/* Empty */}
            {isEmpty && (
              <tr>
                <td colSpan={4} className="px-6 py-16 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <Activity className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                    <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
                      No balance sheet data found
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
                {/* ── ASSETS ─────────────────────────────────────────────── */}
                {showAssets && (
                  <>
                    <SectionHeaderRow
                      label="Assets"
                      icon={<Landmark className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />}
                      accent="blue"
                      isCollapsed={collapsedSections.has('assets')}
                      onToggle={() => toggleSection('assets')}
                      count={flatAssets.length}
                    />
                    {!collapsedSections.has('assets') &&
                      flatAssets.map((acc, i) =>
                        renderAccountRow(acc, i, 'text-blue-600 dark:text-blue-400')
                      )}
                    <SubtotalRow
                      label="Total Assets"
                      value={totalAssets}
                      accent="blue"
                      isGrandTotal
                    />
                  </>
                )}

                {/* ── LIABILITIES ─────────────────────────────────────────── */}
                {showLiabilities && (
                  <>
                    <SectionHeaderRow
                      label="Liabilities"
                      icon={<ShieldAlert className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />}
                      accent="amber"
                      isCollapsed={collapsedSections.has('liabilities')}
                      onToggle={() => toggleSection('liabilities')}
                      count={flatLiabilities.length}
                    />
                    {!collapsedSections.has('liabilities') &&
                      flatLiabilities.map((acc, i) =>
                        renderAccountRow(acc, i, 'text-amber-600 dark:text-amber-400')
                      )}
                    <SubtotalRow
                      label="Total Liabilities"
                      value={totalLiabilities}
                      accent="amber"
                      isGrandTotal
                    />
                  </>
                )}

                {/* ── EQUITY ──────────────────────────────────────────────── */}
                {showEquity && (
                  <>
                    <SectionHeaderRow
                      label="Equity"
                      icon={<Sprout className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />}
                      accent="emerald"
                      isCollapsed={collapsedSections.has('equity')}
                      onToggle={() => toggleSection('equity')}
                      count={flatEquity.length}
                    />
                    {!collapsedSections.has('equity') &&
                      flatEquity.map((acc, i) =>
                        renderAccountRow(acc, i, 'text-emerald-600 dark:text-emerald-400')
                      )}
                    {/* Current Year Profit row */}
                    {!collapsedSections.has('equity') && (
                      <tr className="bg-emerald-50/30 dark:bg-emerald-950/10">
                        <td className="w-8" />
                        <td className="px-3 py-1.5">
                          <span className="font-mono text-[10px] font-semibold text-emerald-600 dark:text-emerald-400">
                            CYP
                          </span>
                        </td>
                        <td className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300 italic">
                          Current Year Profit / (Loss)
                        </td>
                        <td className={`px-4 py-1.5 text-right font-mono text-xs tabular-nums whitespace-nowrap font-semibold ${
                          currentYearProfit >= 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-600 dark:text-red-400'
                        }`}>
                          {fmt(currentYearProfit)}
                        </td>
                      </tr>
                    )}
                    <SubtotalRow
                      label="Total Equity"
                      value={totalEquity}
                      accent="emerald"
                      isGrandTotal
                    />
                  </>
                )}
              </>
            )}
          </tbody>

          {/* ── Footer Totals ───────────────────────────────────────────────── */}
          {!isLoading && !isError && data && filters.category === 'all' && (
            <tfoot>
              <tr className="bg-slate-900 dark:bg-slate-800 text-white font-bold sticky bottom-0 border-t-2 border-slate-600">
                <td className="w-8" />
                <td />
                <td className="px-3 py-3 text-[10px] uppercase tracking-widest text-slate-300">
                  Total Liabilities + Equity
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs tabular-nums text-slate-100 whitespace-nowrap">
                  {fmt(totalLiabilities + totalEquity)}
                </td>
              </tr>
              <tr className={`sticky bottom-0 font-bold border-t border-slate-700 ${
                isBalanced ? 'bg-slate-800' : 'bg-red-900'
              } text-white`}>
                <td colSpan={3} className="px-4 py-2 text-[10px] uppercase tracking-widest text-slate-400">
                  Difference (Assets − Liabilities − Equity)
                </td>
                <td className={`px-4 py-2 text-right font-mono text-xs font-bold tabular-nums whitespace-nowrap ${
                  isBalanced ? 'text-green-400' : 'text-red-300'
                }`}>
                  {isBalanced ? '✓ Balanced' : `⚠ ${fmt(diff)}`}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* ── Balance Validation Banner ───────────────────────────────────────── */}
      {!isLoading && !isError && data && (
        <div
          className={`flex items-center gap-3 px-6 py-2.5 border-t text-xs font-semibold tracking-wide uppercase ${
            isBalanced
              ? 'bg-green-50 dark:bg-green-900/20 border-green-100 dark:border-green-800 text-green-700 dark:text-green-400'
              : 'bg-red-50 dark:bg-red-900/20 border-red-100 dark:border-red-800 text-red-700 dark:text-red-400'
          }`}
        >
          {isBalanced ? (
            <>
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              Assets Equal Liabilities + Equity — Balance Sheet Verified
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4 shrink-0" />
              Balance Sheet Difference Detected: {fmt(diff)} — Review Postings
            </>
          )}
          {isLoading && <Loader2 className="w-3 h-3 ml-auto animate-spin text-slate-400" />}
        </div>
      )}
    </div>
  );
};

export default BalanceSheet;