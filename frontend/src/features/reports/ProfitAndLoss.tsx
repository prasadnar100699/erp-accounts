// frontend/src/features/reports/ProfitAndLoss.tsx
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { todayYmd } from '@/lib/dateFormat';
import {
  Table,
  Button,
  Select,
  Tag,
  Empty,
  Typography,
  Input,
  DatePicker,
  Modal,
  Alert,
  Checkbox,
  Divider,
  Popover,
  Badge,
  Dropdown,
  Tooltip,
  Grid,
  message,
} from 'antd';
import {
  ReloadOutlined,
  SearchOutlined,
  DownloadOutlined,
  PrinterOutlined,
  FilePdfOutlined,
  FileExcelOutlined,
  InfoCircleOutlined,
  CaretRightOutlined,
  CaretDownOutlined,
  ClearOutlined,
  FilterOutlined,
  RiseOutlined,
  FallOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { useProfitLoss, useProfitLossRefresh } from '@/hooks/useProfitLoss';
import { fetchProfitLossFilterOptions } from '@/services/profitLossApi';
import type { PLData, PLNode, PLSection, PLGroupOption } from '@/services/profitLossApi';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

const { Text } = Typography;

// ─── Types ───────────────────────────────────────────────────────────────────

type PeriodPreset = 'fiscal' | 'ytd' | 'thisMonth' | 'lastMonth' | 'custom';
type ViewMode = 'detailed' | 'condensed';

export interface PLFilters {
  fromDate: string;
  toDate: string;
  fiscalPeriodName: string;
  period: PeriodPreset;
  search: string;
  groupId: string;           // '' = all
  section: '' | PLSection;
  view: ViewMode;
  includeZero: boolean;
  compare: boolean;
  showPercent: boolean;
  expandAll: boolean;
}

const DEFAULT_FILTERS: PLFilters = {
  fromDate: '',
  toDate: '',
  fiscalPeriodName: '',
  period: 'fiscal',
  search: '',
  groupId: '',
  section: '',
  view: 'detailed',
  includeZero: false,
  compare: false,
  showPercent: false,
  expandAll: true,
};

interface SectionDef {
  key: PLSection;
  label: string;
  expense: boolean;
  bg: string;
  border: string;
}

const SECTION_DEFS: SectionDef[] = [
  { key: 'income', label: 'Revenue / Income', expense: false, bg: '#f0f7ff', border: '#91caff' },
  { key: 'cogs', label: 'Less: Cost of Goods Sold', expense: true, bg: '#fff7e6', border: '#ffd591' },
  { key: 'opex', label: 'Less: Operating Expenses', expense: true, bg: '#fff7e6', border: '#ffd591' },
  { key: 'otherIncome', label: 'Add: Other Income', expense: false, bg: '#f6ffed', border: '#b7eb8f' },
  { key: 'otherExpense', label: 'Less: Other Expenses', expense: true, bg: '#fff1f0', border: '#ffa39e' },
];

const SECTION_OPTIONS = [
  { value: '', label: 'All Sections' },
  { value: 'income', label: 'Revenue / Income' },
  { value: 'cogs', label: 'Cost of Goods Sold' },
  { value: 'opex', label: 'Operating Expenses' },
  { value: 'otherIncome', label: 'Other Income' },
  { value: 'otherExpense', label: 'Other Expenses' },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

const fmt = (v: number | string | null | undefined): string =>
  formatCurrencyFromMaster(Number(v || 0));

const fmtNet = (v: number): string => (v < 0 ? `(${fmt(Math.abs(v))})` : fmt(v));

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const display = (s: string) => (s ? dayjs(s).format('DD/MM/YYYY') : '—');

function presetRange(
  key: PeriodPreset,
  fiscal: { from: string; to: string } | null,
): { from: string; to: string } | null {
  const now = new Date(`${todayYmd()}T12:00:00`);
  switch (key) {
    case 'fiscal':
      return fiscal;
    case 'ytd':
      return fiscal ? { from: fiscal.from, to: ymd(now) } : null;
    case 'thisMonth':
      return {
        from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)),
        to: ymd(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
      };
    case 'lastMonth':
      return {
        from: ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
        to: ymd(new Date(now.getFullYear(), now.getMonth(), 0)),
      };
    default:
      return null;
  }
}

function highlightText(text: string, q: string): React.ReactNode {
  if (!q) return text;
  const idx = text.toLowerCase().indexOf(q.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark style={{ background: '#fff1b8', padding: '0 2px', borderRadius: 2 }}>
        {text.slice(idx, idx + q.length)}
      </mark>
      {text.slice(idx + q.length)}
    </>
  );
}

const GREEN = '#237804';
const RED = '#cf1322';

const plainAmount = (v: number) =>
  Math.abs(v) < 0.005 ? <span style={{ color: '#d9d9d9' }}>—</span> : <span>{fmtNet(v)}</span>;

// Defined OUTSIDE the page component: components declared inside another
// component are re-created every render and make inputs lose focus.
const Field: React.FC<{ label: string; className?: string; children: React.ReactNode }> = ({
  label,
  className = '',
  children,
}) => (
  <div className={`flex flex-col gap-1 ${className}`}>
    <Text type="secondary" className="text-xs">{label}</Text>
    {children}
  </div>
);

const Sec: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="mb-3">
    <Text strong className="block mb-1">{title}</Text>
    <div className="text-sm text-slate-700 leading-relaxed">{children}</div>
  </div>
);

// ─── Row model ───────────────────────────────────────────────────────────────

interface PLRow {
  key: string;
  kind: 'section' | 'account' | 'result';
  section?: PLSection;
  id?: number;
  code: string;
  name: string;
  amount: number;
  previous: number;
  depth: number;
  hasChildren: boolean;
  expanded: boolean;
  isGroup: boolean;
  isExpense: boolean;
  tone?: 'gross' | 'operating' | 'net';
  collapseKey?: string;
}

// ─── Formula modal ───────────────────────────────────────────────────────────

interface FormulaModalProps {
  open: boolean;
  onClose: () => void;
  fromDate: string;
  toDate: string;
  data: PLData | undefined;
}

const FormulaModal: React.FC<FormulaModalProps> = ({ open, onClose, fromDate, toDate, data }) => {
  const t = data?.totals;
  const code = (s: string) => <Text code>{s}</Text>;

  return (
    <Modal
      title={<span><InfoCircleOutlined style={{ color: '#1677ff' }} /> How the Profit &amp; Loss is calculated</span>}
      open={open}
      onCancel={onClose}
      width={760}
      style={{ top: 24 }}
      footer={<Button type="primary" onClick={onClose}>Close</Button>}
      styles={{ body: { maxHeight: '70vh', overflowY: 'auto' } }}
    >
      <Sec title="Data source and period">
        Figures come from posted entries in the General Ledger ({code('general_ledger_entries')}) for
        Income and Expense accounts only, in the base currency, from <b>{display(fromDate)}</b> to{' '}
        <b>{display(toDate)}</b> (both inclusive). Unlike the Trial Balance, a Profit &amp; Loss covers the
        period only, so there is no opening balance.
      </Sec>

      <Sec title="Account amounts">
        <ul className="list-disc pl-5 space-y-1">
          <li><b>Income account</b> = {code('Σ Credit − Σ Debit')}</li>
          <li><b>Expense account</b> = {code('Σ Debit − Σ Credit')}</li>
          <li>Returns and discounts that post on the opposite side reduce the amount (shown in brackets if the result is negative).</li>
          <li><b>Group</b> = its own postings + the sum of everything under it.</li>
        </ul>
      </Sec>

      <Sec title="Which section an account belongs to">
        The section is decided from the account&apos;s <b>full Chart of Accounts path</b>
        {' '}(e.g. <i>Expenses › Direct Expenses › Freight</i>), not just its name:
        <ul className="list-disc pl-5 space-y-1 mt-1">
          <li><b>Other Income</b> – Income whose path contains: other income, interest income, exchange gain, forex gain, discount received.</li>
          <li><b>Revenue</b> – all other Income accounts.</li>
          <li><b>Cost of Goods Sold</b> – Expense whose path contains: cost of goods, cost of sales, cost of revenue, COGS, direct expense, purchase.</li>
          <li><b>Other Expenses</b> – Expense whose path contains: other expense, interest expense, finance cost, exchange loss, forex loss.</li>
          <li><b>Operating Expenses</b> – all remaining Expense accounts.</li>
        </ul>
        To move an account, place it under a group with a matching name in the Chart of Accounts.
      </Sec>

      <Sec title="Profit lines">
        <ul className="list-disc pl-5 space-y-1">
          <li><b>Gross Profit</b> = {code('Revenue − Cost of Goods Sold')}</li>
          <li><b>Operating Profit</b> = {code('Gross Profit − Operating Expenses')}</li>
          <li><b>Net Profit / (Loss)</b> = {code('Operating Profit + Other Income − Other Expenses')} (before tax)</li>
          <li><b>Gross margin %</b> = Gross Profit ÷ Revenue × 100 &nbsp;·&nbsp; <b>Net margin %</b> = Net Profit ÷ Revenue × 100</li>
          <li><b>% of Revenue</b> (optional column) = the line ÷ total Revenue × 100.</li>
        </ul>
      </Sec>

      <Sec title="Compare with previous period">
        The previous period has the <b>same number of days</b> and ends the day before the From date.
        {' '}<b>Change</b> = {code('Current − Previous')}; <b>Change %</b> = {code('Change ÷ |Previous| × 100')}.
        For expenses, an increase is shown in red; for income and profit, an increase is shown in green.
      </Sec>

      <Sec title="Filters">
        <ul className="list-disc pl-5 space-y-1">
          <li><b>Section / Group</b> – one section, or one group with everything under it.</li>
          <li><b>Search</b> – code or name; a matching group shows its whole subtree.</li>
          <li><b>Condensed</b> – groups only.</li>
          <li><b>Show zero balances</b> – include ledgers with no amount in the period.</li>
          <li>When a Section, Group or Search filter is active the profit lines are hidden, section totals cover the rows displayed, and the fixed bottom row still shows the full-statement Net Profit.</li>
        </ul>
      </Sec>

      {t && (
        <>
          <Divider style={{ margin: '8px 0 12px' }} />
          <Sec title="Example from your data">
            <div className="rounded border border-slate-200 bg-slate-50 p-3 font-mono text-xs space-y-1">
              <div>Revenue = {fmtNet(t.income)}</div>
              <div>Gross Profit = {fmtNet(t.income)} − {fmtNet(t.cogs)} = <b>{fmtNet(t.grossProfit)}</b></div>
              <div>Operating Profit = {fmtNet(t.grossProfit)} − {fmtNet(t.opex)} = <b>{fmtNet(t.operatingProfit)}</b></div>
              <div>
                Net Profit = {fmtNet(t.operatingProfit)} + {fmtNet(t.otherIncome)} − {fmtNet(t.otherExpense)} ={' '}
                <b>{fmtNet(t.netProfit)}</b>
              </div>
            </div>
          </Sec>
        </>
      )}

      <Sec title="Things to know">
        <ul className="list-disc pl-5 space-y-1">
          <li>Net Profit here is the same figure the Balance Sheet shows as Current Year Profit / Loss for the same dates.</li>
          <li>Inactive accounts appear only if they have an amount in the period.</li>
        </ul>
      </Sec>
    </Modal>
  );
};

// ─── Main Component ──────────────────────────────────────────────────────────

export const ProfitAndLoss: React.FC = () => {
  const screens = Grid.useBreakpoint();
  const compact = screens.md === false;

  const [filters, setFilters] = useState<PLFilters>(() => ({
    ...DEFAULT_FILTERS,
    fromDate: todayYmd(),
    toDate: todayYmd(),
    period: 'custom',
  }));
  const [fiscalRange, setFiscalRange] = useState<{ from: string; to: string } | null>(null);

  const [collapsedSections, setCollapsedSections] = useState<Set<PLSection>>(new Set());
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const [searchRaw, setSearchRaw] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [groupOptions, setGroupOptions] = useState<Array<{ value: string; label: string }>>([
    { value: '', label: 'All Groups' },
  ]);

  const [printing, setPrinting] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  // Table area height → inner scroll height (page itself never scrolls)
  const wrapRef = useRef<HTMLDivElement>(null);
  const [wrapH, setWrapH] = useState(0);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWrapH(entry.contentRect.height));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Group list from the chart of accounts (INCOME / EXPENSE groups only)
  useEffect(() => {
    let cancelled = false;
    fetchProfitLossFilterOptions()
      .then(({ groups }) => {
        if (cancelled) return;
        setGroupOptions([
          { value: '', label: 'All Groups' },
          ...groups.map((g: PLGroupOption) => ({
            value: String(g.id),
            label: g.label || `${g.code} - ${g.name}`,
          })),
        ]);
      })
      .catch((err) => console.error('Failed to load P&L filter options', err));
    return () => { cancelled = true; };
  }, []);

  // ── API ────────────────────────────────────────────────────────────────────
  const queryParams = useMemo(
    () => ({
      ...(filters.fromDate ? { from_date: filters.fromDate } : {}),
      ...(filters.toDate ? { to_date: filters.toDate } : {}),
      ...(filters.search ? { search: filters.search } : {}),
      ...(filters.groupId ? { groupId: Number(filters.groupId) } : {}),
      ...(filters.section ? { section: filters.section } : {}),
      ...(filters.view === 'condensed' ? { view: 'condensed' as const } : {}),
      ...(filters.compare ? { compare: true } : {}),
      include_zero_balance: filters.includeZero,
    }),
    [
      filters.fromDate, filters.toDate, filters.search, filters.groupId,
      filters.section, filters.view, filters.compare, filters.includeZero,
    ],
  );

  const { data, isLoading, isError, error, refetch } = useProfitLoss({ params: queryParams });
  const invalidate = useProfitLossRefresh();
  const pl = data as PLData | undefined;

  const totals = pl?.totals;
  const prevTotals = pl?.previousTotals ?? null;
  const compare = !!pl?.compare;
  const netProfit = totals?.netProfit ?? 0;

  // Sync the backend-resolved fiscal period into the filters
  useEffect(() => {
    const fp = pl?.fiscalPeriod;
    if (!fp) return;
    setFiscalRange((prev) => prev ?? { from: fp.fromDate, to: fp.toDate });
    setFilters((prev) => {
      const next = {
        ...prev,
        fromDate: prev.fromDate || fp.fromDate,
        toDate: prev.toDate || fp.toDate,
        fiscalPeriodName: fp.name || prev.fiscalPeriodName,
      };
      return next.fromDate === prev.fromDate &&
        next.toDate === prev.toDate &&
        next.fiscalPeriodName === prev.fiscalPeriodName
        ? prev
        : next;
    });
  }, [pl]);

  // ── Filter helpers ─────────────────────────────────────────────────────────
  const setFilter = useCallback(<K extends keyof PLFilters>(key: K, value: PLFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  }, []);

  const handlePeriodPreset = (key: PeriodPreset) => {
    const range = presetRange(key, fiscalRange);
    setFilters((prev) => ({
      ...prev,
      period: key,
      ...(range ? { fromDate: range.from, toDate: range.to } : {}),
    }));
  };

  const handleDateChange = (key: 'fromDate' | 'toDate', val: dayjs.Dayjs | null) => {
    if (!val) return;
    setFilters((prev) => ({ ...prev, [key]: val.format('YYYY-MM-DD'), period: 'custom' }));
  };

  const handleSearchInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;
    setSearchRaw(value);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => setFilter('search', value.trim()), 300);
  };

  const handleExpandAllChange = (checked: boolean) => {
    setFilter('expandAll', checked);
    if (checked) {
      setCollapsedSections(new Set());
      setCollapsedGroups(new Set());
    }
  };

  const toggleSection = useCallback((s: PLSection) => {
    setFilters((prev) => ({ ...prev, expandAll: false }));
    setCollapsedSections((prev) => {
      const next = new Set(prev);
      if (next.has(s)) next.delete(s);
      else next.add(s);
      return next;
    });
  }, []);

  const toggleGroup = useCallback((key: string) => {
    setFilters((prev) => ({ ...prev, expandAll: false }));
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const handleRefresh = async () => {
    invalidate();
    try {
      await refetch();
      message.success('Profit & Loss refreshed');
    } catch {
      message.error('Failed to refresh Profit & Loss');
    }
  };

  const handleClearFilters = () => {
    setFilters((prev) => ({
      ...DEFAULT_FILTERS,
      fromDate: prev.fromDate,
      toDate: prev.toDate,
      fiscalPeriodName: prev.fiscalPeriodName,
      period: prev.period,
    }));
    setSearchRaw('');
    setCollapsedSections(new Set());
    setCollapsedGroups(new Set());
  };

  const moreCount =
    (filters.section ? 1 : 0) + (filters.groupId ? 1 : 0) + (filters.view !== 'detailed' ? 1 : 0) +
    (filters.includeZero ? 1 : 0) + (filters.compare ? 1 : 0) + (filters.showPercent ? 1 : 0) +
    (!filters.expandAll ? 1 : 0);
  const activeFilterCount = moreCount + (filters.search ? 1 : 0);

  // ── Rows ───────────────────────────────────────────────────────────────────
  const rows = useMemo<PLRow[]>(() => {
    if (!pl) return [];
    const out: PLRow[] = [];
    const forceOpen = filters.expandAll || !!filters.search;

    const flatten = (nodes: PLNode[], def: SectionDef, depth: number) => {
      for (const n of nodes) {
        const children = n.children ?? [];
        const hasChildren = children.length > 0;
        const ck = `${def.key}:${n.id}`;
        const expanded = forceOpen || !collapsedGroups.has(ck);
        out.push({
          key: `acc-${ck}`,
          kind: 'account',
          section: def.key,
          id: n.id,
          code: n.code,
          name: n.name,
          amount: n.amount,
          previous: n.previousAmount,
          depth,
          hasChildren,
          expanded,
          isGroup: n.isGroup,
          isExpense: def.expense,
          collapseKey: ck,
        });
        if (hasChildren && expanded) flatten(children, def, depth + 1);
      }
    };

    const addSection = (key: PLSection) => {
      const def = SECTION_DEFS.find((d) => d.key === key)!;
      const forest = pl.sections?.[key] ?? [];
      if (!forest.length) return;

      const disp = pl.displayed?.[key] ?? { amount: 0, previousAmount: 0 };
      const expanded = forceOpen || !collapsedSections.has(key);

      out.push({
        key: `sec-${key}`,
        kind: 'section',
        section: key,
        code: '',
        name: def.label,
        amount: disp.amount,
        previous: disp.previousAmount,
        depth: 0,
        hasChildren: true,
        expanded,
        isGroup: true,
        isExpense: def.expense,
      });
      if (expanded) flatten(forest, def, 0);
    };

    const addResult = (key: string, name: string, tone: PLRow['tone'], amount: number, previous: number) => {
      out.push({
        key: `res-${key}`,
        kind: 'result',
        code: '',
        name,
        amount,
        previous,
        depth: 0,
        hasChildren: false,
        expanded: false,
        isGroup: false,
        isExpense: false,
        tone,
      });
    };

    const t = pl.totals;
    const p = pl.previousTotals;
    const showResults = !pl.isFiltered;

    addSection('income');
    addSection('cogs');
    if (showResults) addResult('gross', 'Gross Profit', 'gross', t.grossProfit, p?.grossProfit ?? 0);
    addSection('opex');
    if (showResults) addResult('operating', 'Operating Profit', 'operating', t.operatingProfit, p?.operatingProfit ?? 0);
    addSection('otherIncome');
    addSection('otherExpense');
    if (showResults) addResult('net', 'Net Profit / (Loss)', 'net', t.netProfit, p?.netProfit ?? 0);

    return out;
  }, [pl, filters.expandAll, filters.search, collapsedSections, collapsedGroups]);

  const accountRowCount = rows.filter((r) => r.kind === 'account').length;
  const isEmpty = !isLoading && !isError && !!pl && accountRowCount === 0;
  const canAct = !isLoading && !isError && !isEmpty && !!pl;

  // ── Export / print ─────────────────────────────────────────────────────────
  const handleExportCsv = () => {
    if (!pl || !rows.length) {
      message.warning('No data available to export');
      return;
    }
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const line = (...c: Array<string | number>) => c.map(esc).join(',');
    const income = pl.totals.income;

    const head = ['Code', 'Particulars', compare ? 'Current' : 'Amount'];
    if (compare) head.push('Previous', 'Change', 'Change %');
    if (filters.showPercent) head.push('% of Revenue');

    const body = rows.map((r) => {
      const cells: Array<string | number> = [
        r.code,
        (r.kind === 'account' ? '  '.repeat(r.depth + 1) : '') + r.name,
        r.amount,
      ];
      if (compare) {
        const ch = r.amount - r.previous;
        cells.push(r.previous, ch, r.previous ? ((ch / Math.abs(r.previous)) * 100).toFixed(1) : '');
      }
      if (filters.showPercent) cells.push(income ? ((r.amount / income) * 100).toFixed(1) : '');
      return line(...cells);
    });

    const lines = [
      line('Profit & Loss', `${filters.fromDate} to ${filters.toDate}`, filters.fiscalPeriodName),
      '',
      line(...head),
      ...body,
      '',
      line('', 'Gross margin %', pl.grossMargin),
      line('', 'Net margin %', pl.netMargin),
    ];

    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `profit-loss_${filters.fromDate}_${filters.toDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    message.success(`${accountRowCount} row(s) exported successfully`);
  };

  const handlePrint = () => setPrinting(true);
  useEffect(() => {
    if (!printing) return;
    const t = setTimeout(() => {
      window.print();
      setPrinting(false);
    }, 200);
    return () => clearTimeout(t);
  }, [printing]);

  // ── Columns ────────────────────────────────────────────────────────────────
  const CODE_W = 100;
  const NAME_W = compact ? 220 : 340;
  const NUM_W = 140;
  const SMALL_W = 100;

  const incomeTotal = totals?.income ?? 0;

  const amountCell = (r: PLRow) => {
    if (r.kind === 'result') {
      return (
        <b style={{ color: r.amount < 0 ? RED : GREEN }}>
          {Math.abs(r.amount) < 0.005 ? '—' : fmtNet(r.amount)}
        </b>
      );
    }
    if (r.kind === 'section') return <b>{plainAmount(r.amount)}</b>;
    return <span className={r.isGroup ? 'font-semibold' : ''}>{plainAmount(r.amount)}</span>;
  };

  const goodWhenUp = (r: PLRow) => !r.isExpense;

  const columns: ColumnsType<PLRow> = useMemo(() => {
    const cols: ColumnsType<PLRow> = [];

    if (!compact) {
      cols.push({
        title: 'Code',
        dataIndex: 'code',
        key: 'code',
        width: CODE_W,
        render: (c: string) =>
          c ? <Text className="font-mono text-xs" style={{ color: '#1677ff' }} strong>{c}</Text> : null,
      });
    }

    cols.push({
      title: 'Particulars',
      key: 'name',
      width: NAME_W,
      fixed: compact ? 'left' : undefined,
      render: (_: unknown, r: PLRow) => {
        const caret = r.hasChildren ? (
          r.expanded
            ? <CaretDownOutlined style={{ fontSize: 11, color: '#8c8c8c', marginTop: 5 }} />
            : <CaretRightOutlined style={{ fontSize: 11, color: '#8c8c8c', marginTop: 5 }} />
        ) : (
          <span style={{ display: 'inline-block', width: 11, flexShrink: 0 }} />
        );

        if (r.kind === 'section') {
          return (
            <div className="flex items-start gap-1 whitespace-nowrap">
              {caret}
              <span className="font-semibold">{r.name}</span>
            </div>
          );
        }
        if (r.kind === 'result') {
          return (
            <div className="flex items-center gap-1 whitespace-nowrap font-bold">
              <span style={{ display: 'inline-block', width: 11 }} />
              {r.tone === 'net' && (r.amount >= 0
                ? <RiseOutlined style={{ color: GREEN }} />
                : <FallOutlined style={{ color: RED }} />)}
              {r.name}
            </div>
          );
        }
        return (
          <div className="flex items-start gap-1" style={{ paddingLeft: 14 + r.depth * (compact ? 12 : 18) }}>
            {caret}
            <div className="min-w-0">
              <div className={`truncate ${r.isGroup ? 'font-semibold' : ''}`} title={r.name}>
                {highlightText(r.name, filters.search)}
              </div>
              {compact && (
                <Text className="font-mono text-[10px]" style={{ color: '#1677ff' }}>{r.code}</Text>
              )}
            </div>
          </div>
        );
      },
    });

    cols.push({
      title: compare ? 'Current' : 'Amount',
      key: 'amount',
      width: NUM_W,
      align: 'right',
      className: 'tabular-nums whitespace-nowrap',
      onCell: () => ({ style: { background: '#f5f9ff' } }),
      render: (_: unknown, r: PLRow) => amountCell(r),
    });

    if (compare) {
      cols.push(
        {
          title: 'Previous',
          key: 'previous',
          width: NUM_W,
          align: 'right',
          className: 'tabular-nums whitespace-nowrap',
          render: (_: unknown, r: PLRow) => <span style={{ color: '#595959' }}>{plainAmount(r.previous)}</span>,
        },
        {
          title: 'Change',
          key: 'change',
          width: NUM_W,
          align: 'right',
          className: 'tabular-nums whitespace-nowrap',
          render: (_: unknown, r: PLRow) => {
            const ch = r.amount - r.previous;
            if (Math.abs(ch) < 0.005) return <span style={{ color: '#d9d9d9' }}>—</span>;
            const good = goodWhenUp(r) ? ch > 0 : ch < 0;
            return (
              <span style={{ color: good ? GREEN : RED }}>
                {ch > 0 ? '+' : '−'}{fmt(Math.abs(ch))}
              </span>
            );
          },
        },
        {
          title: 'Change %',
          key: 'changePct',
          width: SMALL_W,
          align: 'right',
          className: 'tabular-nums whitespace-nowrap',
          render: (_: unknown, r: PLRow) => {
            const ch = r.amount - r.previous;
            if (!r.previous || Math.abs(ch) < 0.005) return <span style={{ color: '#d9d9d9' }}>—</span>;
            const pct = (ch / Math.abs(r.previous)) * 100;
            const good = goodWhenUp(r) ? ch > 0 : ch < 0;
            return (
              <span style={{ color: good ? GREEN : RED }}>
                {pct > 0 ? '+' : '−'}{Math.abs(pct).toFixed(1)}%
              </span>
            );
          },
        },
      );
    }

    if (filters.showPercent) {
      cols.push({
        title: '% of Revenue',
        key: 'pct',
        width: SMALL_W + 10,
        align: 'right',
        className: 'tabular-nums whitespace-nowrap',
        render: (_: unknown, r: PLRow) =>
          incomeTotal && Math.abs(r.amount) >= 0.005
            ? <span style={{ color: '#595959' }}>{((r.amount / incomeTotal) * 100).toFixed(1)}%</span>
            : <span style={{ color: '#d9d9d9' }}>—</span>,
      });
    }

    return cols;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [compact, compare, filters.showPercent, filters.search, incomeTotal, NAME_W]);

  const nameCols = compact ? 1 : 2;
  const scrollX =
    (compact ? 0 : CODE_W) + NAME_W + NUM_W +
    (compare ? NUM_W * 2 + SMALL_W : 0) +
    (filters.showPercent ? SMALL_W + 10 : 0);

  // ── Fixed summary: full-statement Net Profit ───────────────────────────────
  const renderSummary = () => {
    if (!totals) return null;
    let i = nameCols;
    const cell = (content: React.ReactNode) => {
      const idx = i++;
      return (
        <Table.Summary.Cell key={idx} index={idx} align="right">{content}</Table.Summary.Cell>
      );
    };

    const prev = prevTotals?.netProfit ?? 0;
    const ch = netProfit - prev;
    const goodChange = ch > 0;
    const cells: React.ReactNode[] = [
      <Table.Summary.Cell key="lbl" index={0} colSpan={nameCols}>
        <Text strong>Net Profit / (Loss){pl?.isFiltered ? ' — full statement' : ''}</Text>
      </Table.Summary.Cell>,
      cell(
        <b className="tabular-nums" style={{ color: netProfit < 0 ? RED : GREEN }}>
          {fmtNet(netProfit)}
        </b>,
      ),
    ];
    if (compare) {
      cells.push(
        cell(<span className="tabular-nums" style={{ color: '#595959' }}>{plainAmount(prev)}</span>),
        cell(
          Math.abs(ch) < 0.005
            ? <span style={{ color: '#d9d9d9' }}>—</span>
            : <span className="tabular-nums" style={{ color: goodChange ? GREEN : RED }}>
                {ch > 0 ? '+' : '−'}{fmt(Math.abs(ch))}
              </span>,
        ),
        cell(
          !prev || Math.abs(ch) < 0.005
            ? <span style={{ color: '#d9d9d9' }}>—</span>
            : <span className="tabular-nums" style={{ color: goodChange ? GREEN : RED }}>
                {ch > 0 ? '+' : '−'}{Math.abs((ch / Math.abs(prev)) * 100).toFixed(1)}%
              </span>,
        ),
      );
    }
    if (filters.showPercent) {
      cells.push(
        cell(
          <span className="tabular-nums" style={{ color: '#595959' }}>
            {incomeTotal ? `${pl?.netMargin.toFixed(1)}%` : '—'}
          </span>,
        ),
      );
    }

    return (
      <Table.Summary fixed>
        <Table.Summary.Row style={{ background: netProfit < 0 ? '#fff1f0' : '#f6ffed' }}>
          {cells}
        </Table.Summary.Row>
      </Table.Summary>
    );
  };

  // ── Toolbar pieces ─────────────────────────────────────────────────────────
  const resultTag =
    pl && !isLoading && !isError ? (
      <Tooltip
        title={`Gross margin ${pl.grossMargin.toFixed(1)}% · Net margin ${pl.netMargin.toFixed(1)}% (of revenue). Click for the formula.`}
      >
        <Tag
          className="!m-0 cursor-pointer whitespace-nowrap"
          color={netProfit >= 0 ? 'success' : 'error'}
          icon={netProfit >= 0 ? <RiseOutlined /> : <FallOutlined />}
          onClick={() => setInfoOpen(true)}
        >
          {netProfit >= 0 ? 'Net Profit' : 'Net Loss'} {fmt(Math.abs(netProfit))}
        </Tag>
      </Tooltip>
    ) : null;

  const moreFilters = (
    <div className="grid grid-cols-2 gap-3" style={{ width: 340, maxWidth: '78vw' }}>
      <Field label="Section" className="col-span-2">
        <Select
          size="small"
          value={filters.section}
          onChange={(v) => setFilter('section', v as PLFilters['section'])}
          options={SECTION_OPTIONS}
        />
      </Field>
      <Field label="Group" className="col-span-2">
        <Select
          size="small"
          showSearch
          value={filters.groupId}
          onChange={(v) => setFilter('groupId', v)}
          optionFilterProp="label"
          options={groupOptions}
        />
      </Field>
      <Field label="View" className="col-span-2">
        <Select
          size="small"
          value={filters.view}
          onChange={(v) => setFilter('view', v as ViewMode)}
          options={[
            { value: 'detailed', label: 'Detailed (Groups + Ledgers)' },
            { value: 'condensed', label: 'Condensed (Groups only)' },
          ]}
        />
      </Field>

      <div className="col-span-2 grid grid-cols-2 gap-x-3 gap-y-1">
        <Checkbox checked={filters.compare} onChange={(e) => setFilter('compare', e.target.checked)}>
          Compare previous
        </Checkbox>
        <Checkbox checked={filters.showPercent} onChange={(e) => setFilter('showPercent', e.target.checked)}>
          % of revenue
        </Checkbox>
        <Checkbox checked={filters.includeZero} onChange={(e) => setFilter('includeZero', e.target.checked)}>
          Zero balances
        </Checkbox>
        <Checkbox
          checked={filters.expandAll}
          disabled={filters.view === 'condensed'}
          onChange={(e) => handleExpandAllChange(e.target.checked)}
        >
          Expand all
        </Checkbox>
      </div>

      <div className="col-span-2 flex justify-end">
        <Button size="small" icon={<ClearOutlined />} onClick={handleClearFilters} disabled={!activeFilterCount}>
          Reset filters
        </Button>
      </div>
    </div>
  );

  const exportItems = [
    { key: 'excel', icon: <FileExcelOutlined style={{ color: '#389e0d' }} />, label: 'Export Excel (CSV)' },
    { key: 'pdf', icon: <FilePdfOutlined style={{ color: '#cf1322' }} />, label: 'Export PDF' },
    { key: 'print', icon: <PrinterOutlined />, label: 'Print' },
  ];
  const handleExportMenu = ({ key }: { key: string }) => {
    if (key === 'excel') handleExportCsv();
    else handlePrint();
  };

  const tableY = Math.max(140, wrapH - 90);

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full min-h-0 bg-white overflow-hidden">
      {/* Single toolbar: title · filters · actions */}
      <div className="border-b bg-slate-50 px-3 py-2 flex flex-wrap items-center gap-2 flex-shrink-0 print:hidden">
        <div className="flex items-center gap-2 mr-1">
          <Text strong className="text-sm whitespace-nowrap">Profit &amp; Loss</Text>
          {resultTag}
          {pl && !isLoading && !isError && (
            <>
              <Tag className="!m-0 hidden xl:inline-block" color="blue">
                Revenue {fmt(totals?.income)}
              </Tag>
              title={
                typeof pl.grossMargin === 'number' && typeof pl.netMargin === 'number'
                  ? `Gross margin ${pl.grossMargin.toFixed(1)}% · Net margin ${pl.netMargin.toFixed(1)}% (of revenue). Click for the formula.`
                  : 'Click for the formula.'
              }
            </>
          )}
        </div>

        <Select
          size="small"
          value={filters.period}
          onChange={(v) => handlePeriodPreset(v as PeriodPreset)}
          style={{ width: 118 }}
          options={[
            { value: 'fiscal', label: filters.fiscalPeriodName || 'Fiscal Period' },
            { value: 'ytd', label: 'Year to Date' },
            { value: 'thisMonth', label: 'This Month' },
            { value: 'lastMonth', label: 'Last Month' },
            { value: 'custom', label: 'Custom' },
          ]}
        />
        <DatePicker
          size="small"
          inputReadOnly
          placeholder="From"
          value={filters.fromDate ? dayjs(filters.fromDate) : null}
          onChange={(val) => handleDateChange('fromDate', val)}
          disabledDate={(cur) => !!filters.toDate && !!cur && cur.isAfter(dayjs(filters.toDate), 'day')}
          format="DD/MM/YYYY"
          allowClear={false}
          style={{ width: 126 }}
        />
        <DatePicker
          size="small"
          inputReadOnly
          placeholder="To"
          value={filters.toDate ? dayjs(filters.toDate) : null}
          onChange={(val) => handleDateChange('toDate', val)}
          disabledDate={(cur) => !!filters.fromDate && !!cur && cur.isBefore(dayjs(filters.fromDate), 'day')}
          format="DD/MM/YYYY"
          allowClear={false}
          style={{ width: 126 }}
        />
        <Input
          size="small"
          placeholder="Search code or name"
          prefix={<SearchOutlined />}
          value={searchRaw}
          onChange={handleSearchInput}
          allowClear
          onClear={() => { setSearchRaw(''); setFilter('search', ''); }}
          style={{ width: 170 }}
        />
        <Popover content={moreFilters} trigger="click" placement="bottomLeft" arrow={false}>
          <Badge count={moreCount} size="small" offset={[-2, 2]}>
            <Button size="small" icon={<FilterOutlined />}>Filters</Button>
          </Badge>
        </Popover>
        {activeFilterCount > 0 && (
          <Tooltip title="Reset filters">
            <Button size="small" type="text" icon={<ClearOutlined />} onClick={handleClearFilters} />
          </Tooltip>
        )}

        <div className="ml-auto flex items-center gap-2">
          <Tooltip title="How is this calculated?">
            <Button size="small" icon={<InfoCircleOutlined />} onClick={() => setInfoOpen(true)}>
              <span className="hidden lg:inline">Formula</span>
            </Button>
          </Tooltip>
          <Tooltip title="Refresh">
            <Button size="small" icon={<ReloadOutlined />} onClick={handleRefresh} loading={isLoading} />
          </Tooltip>
          <Dropdown menu={{ items: exportItems, onClick: handleExportMenu }} trigger={['click']} disabled={!canAct}>
            <Button size="small" type="primary" icon={<DownloadOutlined />} disabled={!canAct}>
              <span className="hidden sm:inline">Export</span>
            </Button>
          </Dropdown>
        </div>
      </div>

      {/* Print-only title */}
      <div className="hidden print:block px-6 py-3 text-sm font-semibold">
        Profit &amp; Loss — {filters.fiscalPeriodName} ({display(filters.fromDate)} to {display(filters.toDate)})
      </div>

      {/* Error */}
      {isError && !isLoading && (
        <Alert
          banner
          type="error"
          showIcon
          message={(error as Error)?.message || 'Failed to load Profit & Loss'}
          action={<Button size="small" danger onClick={handleRefresh}>Retry</Button>}
          className="flex-shrink-0"
        />
      )}

      {/* Table area — fills remaining height, scrolls inside */}
      <div ref={wrapRef} className="flex-1 min-h-0 overflow-hidden">
        <Table<PLRow>
          columns={columns}
          dataSource={isError ? [] : rows}
          rowKey="key"
          loading={isLoading}
          bordered
          size="small"
          pagination={false}
          rowClassName={(r) => (r.kind === 'account' && r.isGroup ? 'bg-slate-50' : '')}
          onRow={(r) => {
            const def = r.section ? SECTION_DEFS.find((d) => d.key === r.section) : undefined;
            const clickable = (r.kind === 'section') || (r.kind === 'account' && r.hasChildren);
            return {
              onClick: () => {
                if (r.kind === 'section' && r.section) toggleSection(r.section);
                else if (r.kind === 'account' && r.hasChildren && r.collapseKey) toggleGroup(r.collapseKey);
              },
              style: {
                cursor: clickable ? 'pointer' : 'default',
                ...(r.kind === 'section' && def
                  ? { background: def.bg, fontWeight: 600, borderLeft: `3px solid ${def.border}` }
                  : {}),
                ...(r.kind === 'result'
                  ? {
                      background: r.tone === 'net' ? (r.amount < 0 ? '#fff1f0' : '#f6ffed') : '#fafafa',
                      fontWeight: 700,
                    }
                  : {}),
              },
            };
          }}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={
                  activeFilterCount
                    ? 'No accounts match your filters'
                    : 'No income or expense postings in this period'
                }
              >
                {activeFilterCount > 0 && <Button size="small" onClick={handleClearFilters}>Reset filters</Button>}
              </Empty>
            ),
          }}
          scroll={printing ? { x: scrollX } : { x: scrollX, y: tableY }}
          summary={isEmpty || isError || !pl ? undefined : renderSummary}
        />
      </div>

      <FormulaModal
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        fromDate={filters.fromDate}
        toDate={filters.toDate}
        data={pl}
      />
    </div>
  );
};

export default ProfitAndLoss;