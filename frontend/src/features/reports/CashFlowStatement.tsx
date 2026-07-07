// frontend/src/features/reports/CashFlowStatement.tsx
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  Download,
  Printer,
  Calendar,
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
  TrendingUp,
  TrendingDown,
  Building2,
  Waves,
} from 'lucide-react';
import { useCashFlow } from '@/hooks/useCashFlow';

// ─── Types ────────────────────────────────────────────────────────────────────

export type ActivityType = 'operating' | 'investing' | 'financing';

export interface CFNode {
  id: number;
  code: string;
  name: string;
  inflow: number;
  outflow: number;
  net: number;
  level: number;
  isGroup: boolean;
  activity: ActivityType;
  children: CFNode[];
}

export interface FiscalPeriodMeta {
  id: number;
  name: string;
  fromDate: string;
  toDate: string;
}

export interface CFData {
  success: boolean;
  opening_cash_balance: number;
  operating_activities: CFNode[];
  investing_activities: CFNode[];
  financing_activities: CFNode[];
  total_inflow: number;
  total_outflow: number;
  net_cash_flow: number;
  closing_cash_balance: number;
  is_balanced: boolean;
  fiscalPeriod?: FiscalPeriodMeta;
}

export interface CFFilters {
  fromDate: string;      // '' until backend resolves it
  toDate: string;        // '' until backend resolves it
  fiscalPeriod: string;  // display name, backend-provided
  companyId: number;
  companyLabel: string;
  search: string;
  expandAll: boolean;
  activityType: 'all' | ActivityType;
}

// ─── Activity config ──────────────────────────────────────────────────────────

const ACTIVITY_CONFIG = {
  operating: {
    label: 'Operating Activities',
    headerBg: 'bg-blue-600 dark:bg-blue-700',
    groupBg: 'bg-blue-50/70 dark:bg-blue-950/30',
    accentText: 'text-blue-700 dark:text-blue-400',
    borderLeft: 'border-l-4 border-blue-400',
    totalBg: 'bg-blue-700 dark:bg-blue-800',
    badge: 'bg-white/20 text-white',
    netPositive: 'text-blue-200',
    netNegative: 'text-red-300',
  },
  investing: {
    label: 'Investing Activities',
    headerBg: 'bg-purple-600 dark:bg-purple-700',
    groupBg: 'bg-purple-50/70 dark:bg-purple-950/30',
    accentText: 'text-purple-700 dark:text-purple-400',
    borderLeft: 'border-l-4 border-purple-400',
    totalBg: 'bg-purple-700 dark:bg-purple-800',
    badge: 'bg-white/20 text-white',
    netPositive: 'text-purple-200',
    netNegative: 'text-red-300',
  },
  financing: {
    label: 'Financing Activities',
    headerBg: 'bg-emerald-600 dark:bg-emerald-700',
    groupBg: 'bg-emerald-50/70 dark:bg-emerald-950/30',
    accentText: 'text-emerald-700 dark:text-emerald-400',
    borderLeft: 'border-l-4 border-emerald-400',
    totalBg: 'bg-emerald-700 dark:bg-emerald-800',
    badge: 'bg-white/20 text-white',
    netPositive: 'text-emerald-200',
    netNegative: 'text-red-300',
  },
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

function fmt(v: number | null | undefined): string {
  return Number(v || 0).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function fmtNet(v: number): string {
  const abs = Math.abs(v).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return v < 0 ? `(${abs})` : abs;
}

function matchSearch(n: CFNode, q: string): boolean {
  if (!q) return true;
  const lq = q.toLowerCase();
  return n.name.toLowerCase().includes(lq) || n.code.toLowerCase().includes(lq);
}

function anyChildMatch(n: CFNode, q: string): boolean {
  if (matchSearch(n, q)) return true;
  return n.children.some(c => anyChildMatch(c, q));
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

const storedUser = typeof localStorage !== 'undefined' ? localStorage.getItem('user') : null;
const parsedUser = storedUser ? JSON.parse(storedUser) : null;
const defaultCompanyId = parsedUser?.company?.company_key ?? 1;
const defaultCompanyName = parsedUser?.company?.company_name ?? 'Acme Enterprises Pvt. Ltd.';

// ─── Sub-components ───────────────────────────────────────────────────────────

const SkeletonRow: React.FC = () => (
  <tr>
    <td className="px-2 py-2 w-6" />
    {[80, 180, 110, 110, 110].map((w, i) => (
      <td key={i} className="px-3 py-2">
        <div className="h-3 bg-slate-200 dark:bg-slate-700 rounded animate-pulse" style={{ width: `${w}px`, maxWidth: '100%' }} />
      </td>
    ))}
  </tr>
);

interface NumCellProps { value: number; colored?: boolean; className?: string }
const InflowCell: React.FC<NumCellProps> = ({ value, className = '' }) => (
  <td className={`px-4 py-2 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
    value === 0 ? 'text-slate-300 dark:text-slate-700' : 'text-emerald-700 dark:text-emerald-400'
  } ${className}`}>
    {value === 0 ? '—' : fmt(value)}
  </td>
);

const OutflowCell: React.FC<NumCellProps> = ({ value, className = '' }) => (
  <td className={`px-4 py-2 text-right font-mono tabular-nums text-xs whitespace-nowrap ${
    value === 0 ? 'text-slate-300 dark:text-slate-700' : 'text-red-600 dark:text-red-400'
  } ${className}`}>
    {value === 0 ? '—' : fmt(value)}
  </td>
);

const NetCell: React.FC<NumCellProps> = ({ value, className = '' }) => (
  <td className={`px-4 py-2 text-right font-mono tabular-nums text-xs whitespace-nowrap font-semibold ${
    value === 0
      ? 'text-slate-300 dark:text-slate-700'
      : value > 0
        ? 'text-emerald-700 dark:text-emerald-400'
        : 'text-red-600 dark:text-red-400'
  } ${className}`}>
    {value === 0 ? '—' : fmtNet(value)}
  </td>
);

// ─── CFSection ────────────────────────────────────────────────────────────────

interface CFSectionProps {
  activity: ActivityType;
  nodes: CFNode[];
  collapsed: Set<number>;
  toggleCollapsed: (id: number) => void;
  filters: CFFilters;
  isLoading: boolean;
}

const CFSection: React.FC<CFSectionProps> = ({ activity, nodes, collapsed, toggleCollapsed, filters, isLoading }) => {
  const cfg = ACTIVITY_CONFIG[activity];

  const visibleRows = useMemo(() => {
    const q = filters.search.trim();
    const expand = filters.expandAll;
    const result: Array<{ node: CFNode; depth: number }> = [];

    function walk(list: CFNode[], depth: number) {
      for (const n of list) {
        const matchDirect = matchSearch(n, q);
        const matchInChild = n.children.some(c => anyChildMatch(c, q));
        if (q && !matchDirect && !matchInChild) continue;

        const hasChildren = n.children.length > 0;
        const isExpanded = expand || !!q ? true : !collapsed.has(n.id);

        result.push({ node: n, depth });
        if (hasChildren && isExpanded) walk(n.children, depth + 1);
      }
    }

    walk(nodes, 0);
    return result;
  }, [nodes, filters.search, filters.expandAll, collapsed]);

  const sectionNode = nodes[0];
  const sectionInflow = sectionNode?.inflow ?? 0;
  const sectionOutflow = sectionNode?.outflow ?? 0;
  const sectionNet = sectionNode?.net ?? 0;

  return (
    <>
      <tr>
        <td colSpan={6} className={`${cfg.headerBg} px-4 py-2`}>
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-widest text-white">{cfg.label}</span>
            <div className="flex items-center gap-4">
              <span className="text-[10px] text-white/70 font-mono tabular-nums">
                In: <span className="text-white font-semibold">{fmt(sectionInflow)}</span>
              </span>
              <span className="text-[10px] text-white/70 font-mono tabular-nums">
                Out: <span className="text-white font-semibold">{fmt(sectionOutflow)}</span>
              </span>
              <span className={`text-[10px] font-bold font-mono tabular-nums px-2 py-0.5 rounded bg-white/20 ${
                sectionNet >= 0 ? 'text-white' : 'text-red-200'
              }`}>
                Net: {fmtNet(sectionNet)}
              </span>
            </div>
          </div>
        </td>
      </tr>

      {isLoading && Array.from({ length: 5 }).map((_, i) => <SkeletonRow key={i} />)}

      {!isLoading && visibleRows.map(({ node: n, depth }) => {
        const hasChildren = n.children.length > 0;
        const isExpanded = filters.expandAll || filters.search ? true : !collapsed.has(n.id);
        const indentPx = depth * 16 + 12;

        return (
          <tr
            key={n.id}
            onClick={() => hasChildren ? toggleCollapsed(n.id) : undefined}
            className={`
              transition-colors border-b border-slate-100 dark:border-slate-800/60
              ${n.isGroup
                ? `${cfg.groupBg} hover:brightness-[0.97] cursor-pointer`
                : 'bg-white dark:bg-slate-950 hover:bg-slate-50/80 dark:hover:bg-slate-900/50 cursor-default'}
              ${depth === 0 ? cfg.borderLeft : ''}
            `}
          >
            <td className="w-6 px-1 py-2 text-center">
              {hasChildren
                ? isExpanded
                  ? <ChevronDown className="w-3.5 h-3.5 text-slate-400 inline" />
                  : <ChevronRight className="w-3.5 h-3.5 text-slate-400 inline" />
                : null}
            </td>

            <td className={`px-3 py-2 font-mono text-[11px] font-semibold whitespace-nowrap ${cfg.accentText}`}>
              {n.code}
            </td>

            <td
              className={`px-3 py-2 text-xs leading-snug ${
                n.isGroup
                  ? 'font-semibold text-slate-700 dark:text-slate-200'
                  : 'font-normal text-slate-600 dark:text-slate-400'
              }`}
              style={{ paddingLeft: `${indentPx}px` }}
            >
              <span className="block">{highlightText(n.name, filters.search)}</span>
            </td>

            <InflowCell value={n.inflow} className={n.isGroup ? 'font-semibold' : ''} />
            <OutflowCell value={n.outflow} className={n.isGroup ? 'font-semibold' : ''} />
            <NetCell value={n.net} className={`${n.isGroup ? 'font-bold' : ''} bg-slate-50/60 dark:bg-slate-900/30`} />
          </tr>
        );
      })}

      {!isLoading && (
        <tr className={`${cfg.totalBg} text-white`}>
          <td />
          <td />
          <td className="px-3 py-2.5 text-[10px] font-bold uppercase tracking-widest text-white/80">
            Net Cash from {cfg.label}
          </td>
          <td className="px-4 py-2.5 text-right font-mono text-xs font-bold tabular-nums text-white/90 whitespace-nowrap">
            {fmt(sectionInflow)}
          </td>
          <td className="px-4 py-2.5 text-right font-mono text-xs font-bold tabular-nums text-white/90 whitespace-nowrap">
            {fmt(sectionOutflow)}
          </td>
          <td className={`px-4 py-2.5 text-right font-mono text-sm font-bold tabular-nums whitespace-nowrap ${
            sectionNet >= 0 ? 'text-white' : 'text-red-200'
          } bg-black/10`}>
            {fmtNet(sectionNet)}
          </td>
        </tr>
      )}

      <tr><td colSpan={6} className="h-3 bg-slate-100 dark:bg-slate-900" /></tr>
    </>
  );
};

// ─── Main Component ───────────────────────────────────────────────────────────

export const CashFlowStatement: React.FC = () => {
  const [filters, setFilters] = useState<CFFilters>({
    fromDate: '',
    toDate: '',
    fiscalPeriod: '',
    companyId: defaultCompanyId,
    companyLabel: defaultCompanyName,
    search: '',
    expandAll: true,
    activityType: 'all',
  });

  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [searchRaw, setSearchRaw] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const setFilter = useCallback(<K extends keyof CFFilters>(key: K, value: CFFilters[K]) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  }, []);

  // ── React Query ────────────────────────────────────────────────────────────
  // Only send from_date/to_date once the user (or a prior backend response)
  // has set them — omitting them lets the backend resolve the active
  // fiscal period server-side.
  const queryParams = {
    ...(filters.fromDate ? { from_date: filters.fromDate } : {}),
    ...(filters.toDate ? { to_date: filters.toDate } : {}),
    company_id: filters.companyId,
  };

  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useCashFlow(queryParams);

  const {
    opening_cash_balance = 0,
    operating_activities = [],
    investing_activities = [],
    financing_activities = [],
    total_inflow = 0,
    total_outflow = 0,
    net_cash_flow = 0,
    closing_cash_balance = 0,
    is_balanced = false,
    fiscalPeriod,
  } = (data as CFData | undefined) ?? {};

  // Sync backend-resolved fiscal period into filters once available.
  useEffect(() => {
    if (fiscalPeriod) {
      setFilters(prev => ({
        ...prev,
        fromDate: prev.fromDate || fiscalPeriod.fromDate,
        toDate: prev.toDate || fiscalPeriod.toDate,
        fiscalPeriod: fiscalPeriod.name || prev.fiscalPeriod,
      }));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fiscalPeriod?.fromDate, fiscalPeriod?.toDate, fiscalPeriod?.name]);

  // ── Handlers ───────────────────────────────────────────────────────────────

  const handleSearchInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchRaw(e.target.value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setFilter('search', e.target.value), 200);
  };

  const handleExpandAllChange = (checked: boolean) => {
    setFilter('expandAll', checked);
    if (checked) setCollapsed(new Set());
  };

  const toggleCollapsed = useCallback((id: number) => {
    setFilter('expandAll', false);
    setCollapsed(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, [setFilter]);

  const handleRefresh = async () => {
    await refetch();
  };

  const handleClearFilters = () => {
    setFilters(prev => ({ ...prev, search: '', expandAll: true, activityType: 'all' }));
    setSearchRaw('');
    setCollapsed(new Set());
  };

  // ── Derived values ─────────────────────────────────────────────────────────

  const showOperating = filters.activityType === 'all' || filters.activityType === 'operating';
  const showInvesting = filters.activityType === 'all' || filters.activityType === 'investing';
  const showFinancing = filters.activityType === 'all' || filters.activityType === 'financing';

  function countNodes(nodes: CFNode[]): number {
    return nodes.reduce((acc, n) => acc + 1 + (n.children.length > 0 ? countNodes(n.children) : 0), 0);
  }
  const totalVisible =
    (showOperating ? countNodes(operating_activities) : 0) +
    (showInvesting ? countNodes(investing_activities) : 0) +
    (showFinancing ? countNodes(financing_activities) : 0);

  const hasFilters = filters.search || !filters.expandAll || filters.activityType !== 'all';
  const isEmpty = !isLoading && !isError && totalVisible === 0;

  return (
    <div className="flex flex-col min-h-0 bg-white dark:bg-slate-950">

      {/* ── Header ───────────────────────────────────────────────────────── */}
      <div className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-6 pt-4 pb-3">
        <nav className="flex items-center gap-1.5 text-[11px] text-slate-400 dark:text-slate-500 mb-2">
          <span className="hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer transition-colors">Accounts</span>
          <ChevronRight className="w-3 h-3" />
          <span className="hover:text-slate-600 dark:hover:text-slate-300 cursor-pointer transition-colors">Reports</span>
          <ChevronRight className="w-3 h-3" />
          <span className="text-slate-600 dark:text-slate-300 font-medium">Cash Flow Statement</span>
        </nav>

        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-slate-800 dark:bg-slate-700 flex items-center justify-center flex-shrink-0">
                <Waves className="w-4 h-4 text-white" />
              </div>
              <h1 className="text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                Cash Flow Statement
              </h1>
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500 mt-1 ml-10.5 flex items-center gap-1.5">
              <Building2 className="w-3 h-3 inline" />
              {filters.companyLabel}
              <span className="text-slate-300 dark:text-slate-700">·</span>
              {filters.fiscalPeriod || 'Resolving fiscal period…'}
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <Calendar className="w-3 h-3 inline" />
              {filters.fromDate || '—'} — {filters.toDate || '—'}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={handleRefresh}
              disabled={isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shadow-sm"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <button disabled={isLoading} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shadow-sm">
              <Download className="w-3.5 h-3.5 text-green-600" />
              Export Excel
            </button>
            <button disabled={isLoading} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shadow-sm">
              <FileText className="w-3.5 h-3.5 text-red-500" />
              Export PDF
            </button>
            <button disabled={isLoading} className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700 rounded-md bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors disabled:opacity-50 shadow-sm">
              <Printer className="w-3.5 h-3.5" />
              Print
            </button>
          </div>
        </div>
      </div>

      {/* ── Filters bar ──────────────────────────────────────────────────── */}
      <div className="border-b border-slate-200 dark:border-slate-800 px-6 py-3 bg-white dark:bg-slate-950 flex flex-wrap gap-3 items-end sticky top-0 z-20 shadow-sm">

        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">From</label>
          <input type="date" value={filters.fromDate} onChange={e => setFilter('fromDate', e.target.value)}
            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7" />
        </div>

        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">To</label>
          <input type="date" value={filters.toDate} onChange={e => setFilter('toDate', e.target.value)}
            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7" />
        </div>

        {/* Fiscal period — read-only, backend-resolved */}
        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Fiscal Period</label>
          <div className="h-7 px-3 flex items-center rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200 min-w-[120px]">
            {filters.fiscalPeriod || '—'}
          </div>
        </div>

        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Company</label>
          <div className="h-7 min-w-[180px] px-3 flex items-center rounded border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-200">
            {filters.companyLabel}
          </div>
        </div>

        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Activity</label>
          <select value={filters.activityType} onChange={e => setFilter('activityType', e.target.value as CFFilters['activityType'])}
            className="text-xs px-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7">
            <option value="all">All Activities</option>
            <option value="operating">Operating</option>
            <option value="investing">Investing</option>
            <option value="financing">Financing</option>
          </select>
        </div>

        <div className="flex flex-col gap-0.5">
          <label className="text-[10px] font-semibold text-slate-400 uppercase tracking-widest">Search</label>
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
            <input type="text" placeholder="Code or name…" value={searchRaw} onChange={handleSearchInput}
              className="text-xs pl-6 pr-2 py-1.5 border border-slate-200 dark:border-slate-700 rounded bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 h-7 w-44" />
          </div>
        </div>

        <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 cursor-pointer mt-auto mb-0.5">
          <input type="checkbox" checked={filters.expandAll} onChange={e => handleExpandAllChange(e.target.checked)}
            className="rounded border-slate-300 dark:border-slate-600 text-blue-600" />
          Expand all
        </label>

        <div className="ml-auto flex items-center gap-2 mt-auto mb-0.5">
          {hasFilters && (
            <button onClick={handleClearFilters} className="flex items-center gap-1 text-[10px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors">
              <XCircle className="w-3 h-3" />
              Clear filters
            </button>
          )}
          <span className="text-[10px] text-slate-400 dark:text-slate-600">
            <SlidersHorizontal className="w-3 h-3 inline mr-1" />
            {totalVisible} rows
          </span>
        </div>
      </div>

      {/* ── Opening balance strip ─────────────────────────────────────────── */}
      {!isLoading && !isError && (
        <div className="flex items-center gap-6 px-6 py-2 bg-slate-800 dark:bg-slate-900 border-b border-slate-700">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">Opening Cash Balance</span>
          <span className="font-mono text-sm font-bold tabular-nums text-white">
            ₹ {fmt(opening_cash_balance)}
          </span>
          <span className="ml-auto text-[10px] text-slate-500 dark:text-slate-600 italic">
            As at {filters.fromDate || '—'}
          </span>
        </div>
      )}

      {/* ── Table ────────────────────────────────────────────────────────── */}
      <div className="flex-1 overflow-auto relative">
        <table className="w-full table-fixed text-sm border-collapse">

          <thead className="sticky top-0 z-10 bg-slate-800 dark:bg-slate-900 border-b border-slate-700">
            <tr className="text-left">
              <th className="w-6 px-1 py-2.5" />
              <th className="w-[120px] px-3 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Account Code
              </th>
              <th className="px-3 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Particulars
              </th>
              <th className="w-[150px] px-4 py-2.5 text-[10px] font-bold text-emerald-500 uppercase tracking-widest text-right">
                Cash Inflow (₹)
              </th>
              <th className="w-[150px] px-4 py-2.5 text-[10px] font-bold text-red-400 uppercase tracking-widest text-right">
                Cash Outflow (₹)
              </th>
              <th className="w-[150px] px-4 py-2.5 text-[10px] font-bold text-slate-400 uppercase tracking-widest text-right bg-slate-700/50">
                Net Cash Flow (₹)
              </th>
            </tr>
          </thead>

          <tbody>
            {isError && (
              <tr>
                <td colSpan={6} className="px-6 py-16 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <AlertTriangle className="w-8 h-8 text-red-400" />
                    <p className="text-sm font-medium text-slate-600 dark:text-slate-300">Failed to load cash flow data.</p>
                    <button onClick={handleRefresh} className="px-4 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors">Retry</button>
                  </div>
                </td>
              </tr>
            )}

            {isEmpty && !isError && (
              <tr>
                <td colSpan={6} className="px-6 py-16 text-center">
                  <div className="flex flex-col items-center gap-3">
                    <Waves className="w-8 h-8 text-slate-300 dark:text-slate-600" />
                    <p className="text-sm font-medium text-slate-500 dark:text-slate-400">No cash flow records found</p>
                    <button onClick={handleClearFilters} className="px-4 py-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 border border-blue-200 dark:border-blue-800 rounded-md hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors">
                      Clear filters
                    </button>
                  </div>
                </td>
              </tr>
            )}

            {showOperating && (
              <CFSection
                activity="operating"
                nodes={operating_activities}
                collapsed={collapsed}
                toggleCollapsed={toggleCollapsed}
                filters={filters}
                isLoading={isLoading}
              />
            )}

            {showInvesting && (
              <CFSection
                activity="investing"
                nodes={investing_activities}
                collapsed={collapsed}
                toggleCollapsed={toggleCollapsed}
                filters={filters}
                isLoading={isLoading}
              />
            )}

            {showFinancing && (
              <CFSection
                activity="financing"
                nodes={financing_activities}
                collapsed={collapsed}
                toggleCollapsed={toggleCollapsed}
                filters={filters}
                isLoading={isLoading}
              />
            )}
          </tbody>

          {!isLoading && !isError && !isEmpty && (
            <tfoot>
              <tr className="bg-slate-700 dark:bg-slate-800 text-white sticky bottom-9">
                <td />
                <td />
                <td className="px-3 py-3 text-[10px] font-bold uppercase tracking-widest text-slate-300">
                  Grand Total
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs font-bold tabular-nums text-emerald-300 whitespace-nowrap border-l border-slate-600">
                  {fmt(total_inflow)}
                </td>
                <td className="px-4 py-3 text-right font-mono text-xs font-bold tabular-nums text-red-300 whitespace-nowrap border-l border-slate-600">
                  {fmt(total_outflow)}
                </td>
                <td className={`px-4 py-3 text-right font-mono text-sm font-bold tabular-nums whitespace-nowrap border-l border-slate-600 bg-black/10 ${
                  net_cash_flow >= 0 ? 'text-emerald-300' : 'text-red-300'
                }`}>
                  {fmtNet(net_cash_flow)}
                </td>
              </tr>

              <tr className="bg-slate-900 dark:bg-slate-950 text-white sticky bottom-0">
                <td />
                <td />
                <td className="px-3 py-3 text-[10px] font-bold uppercase tracking-widest text-slate-400">
                  Closing Cash Balance
                  <span className="ml-2 text-slate-600 font-normal normal-case tracking-normal">
                    (Opening {fmt(opening_cash_balance)} + Net {fmtNet(net_cash_flow)})
                  </span>
                </td>
                <td />
                <td />
                <td className={`px-4 py-3 text-right font-mono text-base font-bold tabular-nums whitespace-nowrap border-l border-slate-700 ${
                  closing_cash_balance >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}>
                  ₹ {fmt(closing_cash_balance)}
                </td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* ── Validation Banner ─────────────────────────────────────────────── */}
      {!isLoading && !isError && !isEmpty && (
        <div className={`flex items-center gap-3 px-6 py-2.5 border-t text-xs font-semibold tracking-wide uppercase ${
          is_balanced
            ? 'bg-green-50 dark:bg-green-900/20 border-green-100 dark:border-green-800 text-green-700 dark:text-green-400'
            : 'bg-red-50 dark:bg-red-900/20 border-red-100 dark:border-red-800 text-red-700 dark:text-red-400'
        }`}>
          {is_balanced ? (
            <>
              <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
              Cash Flow Successfully Reconciled — Closing Balance ₹ {fmt(closing_cash_balance)}
              <span className="ml-auto flex items-center gap-2 font-mono text-[11px]">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-500" />
                Net: {fmtNet(net_cash_flow)}
              </span>
            </>
          ) : (
            <>
              <AlertTriangle className="w-4 h-4 flex-shrink-0" />
              Cash Flow Reconciliation Difference Detected — Review Postings
              <span className="ml-auto flex items-center gap-2 font-mono text-[11px]">
                <TrendingDown className="w-3.5 h-3.5 text-red-500" />
                Difference: {fmt(Math.abs(closing_cash_balance - (opening_cash_balance + net_cash_flow)))}
              </span>
            </>
          )}
          {isLoading && <Loader2 className="w-3 h-3 animate-spin text-slate-400" />}
        </div>
      )}
    </div>
  );
};

export default CashFlowStatement;