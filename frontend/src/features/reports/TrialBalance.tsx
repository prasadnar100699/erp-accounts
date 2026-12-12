// frontend/src/features/reports/TrialBalance.tsx
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  Table,
  Button,
  Select,
  Tag,
  Space,
  Empty,
  Typography,
  Input,
  DatePicker,
  Modal,
  Alert,
  Checkbox,
  Divider,
  message,
  Tooltip,
  Dropdown,
} from 'antd';
import { todayYmd } from '@/lib/dateFormat';
import {
  ReloadOutlined,
  SearchOutlined,
  DownloadOutlined,
  PrinterOutlined,
  FilePdfOutlined,
  InfoCircleOutlined,
  CaretRightOutlined,
  CaretDownOutlined,
  CheckCircleOutlined,
  ExclamationCircleOutlined,
  ClearOutlined,
  MoreOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { MenuProps } from 'antd';
import dayjs from 'dayjs';

import { useTrialBalance, useTrialBalanceRefresh } from '@/hooks/useTrialBalance';
import {
  fetchTrialBalanceFilterOptions,
  type TBRow,
  type TBTotals,
} from '@/services/trialBalanceApi';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

const { Text } = Typography;

// ─── Types ───────────────────────────────────────────────────────────────────

type PeriodPreset = 'fiscal' | 'ytd' | 'thisMonth' | 'lastMonth' | 'custom';
type BalanceFilter = 'ALL' | 'DR' | 'CR';
type ViewMode = 'detailed' | 'condensed';

export interface TBFilters {
  fromDate: string;
  toDate: string;
  fiscalPeriodName: string;
  period: PeriodPreset;
  search: string;
  groupId: string;
  accountType: string;
  balanceType: BalanceFilter;
  view: ViewMode;
  includeZero: boolean;
  onlyWithTransactions: boolean;
  expandAll: boolean;
  showOpening: boolean;
  showPeriod: boolean;
}

const DEFAULT_FILTERS: TBFilters = {
  fromDate: '',
  toDate: '',
  fiscalPeriodName: '',
  period: 'fiscal',
  search: '',
  groupId: '',
  accountType: '',
  balanceType: 'ALL',
  view: 'detailed',
  includeZero: false,
  onlyWithTransactions: false,
  expandAll: true,
  showOpening: true,
  showPeriod: true,
};

/** Fallback only if the filter-options API fails */
const FALLBACK_NATURE_OPTIONS = [
  { value: '', label: 'All Natures' },
  { value: 'ASSET', label: 'Assets' },
  { value: 'LIABILITY', label: 'Liabilities' },
  { value: 'EQUITY', label: 'Equity / Capital' },
  { value: 'INCOME', label: 'Income' },
  { value: 'EXPENSE', label: 'Expenses' },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

const fmt = (v: number | string | null | undefined): string =>
  formatCurrencyFromMaster(Number(v || 0));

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

const amount = (v: number) =>
  v === 0 ? <span style={{ color: '#d9d9d9' }}>0.00</span> : fmt(v);

type TBView = TBRow & { hasChildren: boolean };

// ─── Formula modal ───────────────────────────────────────────────────────────

interface FormulaModalProps {
  open: boolean;
  onClose: () => void;
  fromDate: string;
  toDate: string;
  example: TBRow | null;
}

const FormulaModal: React.FC<FormulaModalProps> = ({ open, onClose, fromDate, toDate, example }) => {
  const side = (n: number) => (Math.abs(n) < 0.005 ? '' : n > 0 ? ' Dr' : ' Cr');
  const ex = example
    ? (() => {
        const openingNet = example.openingDebit - example.openingCredit;
        const closingNet = openingNet + example.periodDebit - example.periodCredit;
        return { openingNet, closingNet };
      })()
    : null;

  const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
    <div style={{ marginBottom: 12 }}>
      <Text strong style={{ display: 'block', marginBottom: 4 }}>
        {title}
      </Text>
      <div style={{ fontSize: 13, color: '#434343', lineHeight: 1.55 }}>{children}</div>
    </div>
  );

  return (
    <Modal
      title={
        <Space>
          <InfoCircleOutlined style={{ color: '#1677ff' }} />
          How the Trial Balance is calculated
        </Space>
      }
      open={open}
      onCancel={onClose}
      width={720}
      footer={
        <Button type="primary" onClick={onClose}>
          Close
        </Button>
      }
      styles={{ body: { maxHeight: '70vh', overflowY: 'auto' } }}
    >
      <Section title="Data source">
        All figures come from posted entries in the General Ledger (
        <Text code>general_ledger_entries</Text>), in the base currency. The <b>To</b> date is
        inclusive.
      </Section>

      <Section title="Per-ledger formulas">
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li>
            <b>Opening balance</b> = <Text code>Σ Debit − Σ Credit</Text> of all entries dated{' '}
            <b>before</b> {display(fromDate)}. Positive → Debit, negative → Credit.
          </li>
          <li>
            <b>Transactions</b> = <Text code>Σ Debit</Text> and <Text code>Σ Credit</Text> of
            entries from {display(fromDate)} to {display(toDate)} (inclusive).
          </li>
          <li>
            <b>Closing balance</b> = <Text code>Opening + Debit − Credit</Text>. Positive → Debit
            (Dr), negative → Credit (Cr).
          </li>
        </ul>
      </Section>

      <Section title="Groups">
        A group shows the <b>net</b> of everything under it. Children of Dr 100 and Cr 40 therefore
        give a net Dr 60.
      </Section>

      <Section title="Grand total and the Dr = Cr check">
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li>Grand totals add each <b>ledger</b> once (groups are never double-counted).</li>
          <li>
            <b>Difference</b> = Total Closing Debit − Total Closing Credit. Books are balanced when
            the difference is below 0.01 and period Debit = period Credit.
          </li>
        </ul>
      </Section>

      {example && ex && (
        <>
          <Divider style={{ margin: '10px 0' }} />
          <Section title="Example from your data">
            <div
              style={{
                border: '1px solid #f0f0f0',
                background: '#fafafa',
                borderRadius: 6,
                padding: 10,
                fontFamily: 'monospace',
                fontSize: 12,
              }}
            >
              <div style={{ fontFamily: 'inherit', fontWeight: 600, marginBottom: 4 }}>
                {example.code} — {example.name}
              </div>
              <div>
                Opening = {fmt(example.openingDebit)} − {fmt(example.openingCredit)} ={' '}
                {fmt(Math.abs(ex.openingNet))}
                {side(ex.openingNet)}
              </div>
              <div>
                Transactions = Dr {fmt(example.periodDebit)} , Cr {fmt(example.periodCredit)}
              </div>
              <div>
                Closing = {fmt(Math.abs(ex.openingNet))}
                {side(ex.openingNet)} + {fmt(example.periodDebit)} − {fmt(example.periodCredit)} ={' '}
                <b>
                  {fmt(Math.abs(ex.closingNet))}
                  {side(ex.closingNet)}
                </b>
              </div>
            </div>
          </Section>
        </>
      )}
    </Modal>
  );
};

// ─── Main Component ──────────────────────────────────────────────────────────

export const TrialBalance: React.FC = () => {
  const [filters, setFilters] = useState<TBFilters>(() => ({
    ...DEFAULT_FILTERS,
    fromDate: todayYmd(),
    toDate: todayYmd(),
    period: 'custom',
  }));
  const [fiscalRange, setFiscalRange] = useState<{ from: string; to: string } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<number>>(new Set());
  const [searchRaw, setSearchRaw] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Dynamic filter options from DB (via reports module)
  const [natureOptions, setNatureOptions] = useState<Array<{ value: string; label: string }>>([
    { value: '', label: 'All Natures' },
  ]);
  const [groupOptions, setGroupOptions] = useState<Array<{ value: string; label: string }>>([
    { value: '', label: 'All Groups' },
  ]);

  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [printing, setPrinting] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  // Load Nature + Group lists from backend (chart_of_accounts)
  useEffect(() => {
    let cancelled = false;
    fetchTrialBalanceFilterOptions()
      .then((opts) => {
        if (cancelled) return;
        setNatureOptions([
          { value: '', label: 'All Natures' },
          ...(opts.accountTypes ?? []),
        ]);
        setGroupOptions([
          { value: '', label: 'All Groups' },
          ...(opts.groups ?? []).map((g) => ({
            value: String(g.id),
            label: g.label || `${g.code} - ${g.name}`,
          })),
        ]);
      })
      .catch((err) => {
        console.error('Failed to load TB filter options from API', err);
        if (!cancelled) {
          setNatureOptions(FALLBACK_NATURE_OPTIONS);
          setGroupOptions([{ value: '', label: 'All Groups' }]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const queryParams = useMemo(
    () => ({
      ...(filters.fromDate ? { from_date: filters.fromDate } : {}),
      ...(filters.toDate ? { to_date: filters.toDate } : {}),
      ...(filters.search ? { search: filters.search } : {}),
      ...(filters.groupId ? { groupId: Number(filters.groupId) } : {}),
      ...(filters.accountType ? { accountType: filters.accountType } : {}),
      ...(filters.balanceType !== 'ALL' ? { balanceType: filters.balanceType } : {}),
      ...(filters.view === 'condensed' ? { view: 'condensed' as const } : {}),
      ...(filters.onlyWithTransactions ? { onlyWithTransactions: true } : {}),
      include_zero_balance: filters.includeZero,
    }),
    [
      filters.fromDate,
      filters.toDate,
      filters.search,
      filters.groupId,
      filters.accountType,
      filters.balanceType,
      filters.view,
      filters.onlyWithTransactions,
      filters.includeZero,
    ],
  );

  const { data, isLoading, isError, error, refetch } = useTrialBalance({ params: queryParams });
  const invalidate = useTrialBalanceRefresh();

  const rows: TBRow[] = data?.rows ?? [];
  const zeroTotals: TBTotals = {
    openingDebit: 0,
    openingCredit: 0,
    periodDebit: 0,
    periodCredit: 0,
    closingDebit: 0,
    closingCredit: 0,
  };
  const totals: TBTotals = data?.displayedTotals ?? data?.totals ?? zeroTotals;

  const booksBalanced = data?.isBalanced ?? true;
  const booksDiff = Math.abs(data?.difference ?? 0);
  const closingNet = totals.closingDebit - totals.closingCredit;
  const shownDiff = Math.abs(closingNet);
  const shownBalanced = shownDiff < 0.01;

  const hasRowFilter =
    !!filters.search ||
    !!filters.groupId ||
    !!filters.accountType ||
    filters.balanceType !== 'ALL' ||
    filters.onlyWithTransactions;

  // Sync fiscal period resolved by backend into local filter state
  useEffect(() => {
    const fp = data?.fiscalPeriod;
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
  }, [data]);

  const setFilter = useCallback(<K extends keyof TBFilters>(key: K, value: TBFilters[K]) => {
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
    searchTimer.current = setTimeout(() => setFilter('search', value), 300);
  };

  const handleExpandAllChange = (checked: boolean) => {
    setFilter('expandAll', checked);
    if (checked) setCollapsed(new Set());
  };

  const toggleCollapsed = useCallback((id: number) => {
    setFilters((prev) => ({ ...prev, expandAll: false }));
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const handleRefresh = async () => {
    invalidate();
    try {
      await refetch();
      message.success('Trial balance refreshed');
    } catch {
      message.error('Failed to refresh trial balance');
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
    setCollapsed(new Set());
  };

  const activeFilterCount =
    (filters.search ? 1 : 0) +
    (filters.groupId ? 1 : 0) +
    (filters.accountType ? 1 : 0) +
    (filters.balanceType !== 'ALL' ? 1 : 0) +
    (filters.view !== 'detailed' ? 1 : 0) +
    (filters.includeZero ? 1 : 0) +
    (filters.onlyWithTransactions ? 1 : 0) +
    (!filters.expandAll ? 1 : 0) +
    (!filters.showOpening ? 1 : 0) +
    (!filters.showPeriod ? 1 : 0);

  const visibleRows = useMemo<TBView[]>(() => {
    const out: TBView[] = [];
    let collapsedLevel: number | null = null;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      if (collapsedLevel !== null) {
        if (r.level > collapsedLevel) continue;
        collapsedLevel = null;
      }
      const hasChildren = (rows[i + 1]?.level ?? -1) > r.level;
      out.push({ ...r, hasChildren });
      const expanded = filters.expandAll || !!filters.search || !collapsed.has(r.id);
      if (hasChildren && !expanded) collapsedLevel = r.level;
    }
    return out;
  }, [rows, filters.expandAll, filters.search, collapsed]);

  useEffect(() => {
    setCurrentPage(1);
  }, [filters, data]);

  const isEmpty = !isLoading && !isError && visibleRows.length === 0;

  const exampleRow = useMemo(
    () =>
      rows.find(
        (r) =>
          !r.isGroup && (r.openingDebit || r.openingCredit || r.periodDebit || r.periodCredit),
      ) ?? null,
    [rows],
  );

  const handleExportCsv = () => {
    if (!rows.length) {
      message.warning('No data available to export');
      return;
    }
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      [
        'Code',
        'Particulars',
        'Opening Dr',
        'Opening Cr',
        'Period Dr',
        'Period Cr',
        'Closing Dr',
        'Closing Cr',
        'Closing Balance',
      ]
        .map(esc)
        .join(','),
      ...rows.map((r) =>
        [
          r.code,
          '  '.repeat(r.level) + r.name,
          r.openingDebit,
          r.openingCredit,
          r.periodDebit,
          r.periodCredit,
          r.closingDebit,
          r.closingCredit,
          r.closingBalance ? `${r.closingBalance} ${r.closingBalanceType}` : '0',
        ]
          .map(esc)
          .join(','),
      ),
      [
        '',
        'TOTAL',
        totals.openingDebit,
        totals.openingCredit,
        totals.periodDebit,
        totals.periodCredit,
        totals.closingDebit,
        totals.closingCredit,
        shownBalanced ? 'BALANCED' : `DIFF ${closingNet.toFixed(2)}`,
      ]
        .map(esc)
        .join(','),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `trial-balance_${filters.fromDate}_${filters.toDate}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    message.success(`${rows.length} row(s) exported successfully`);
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

  const COL_W = 120;
  const tintClosing = () => ({ style: { background: '#f5f9ff' } });

  const columns: ColumnsType<TBView> = useMemo(() => {
    const debit = (title: string, key: keyof TBRow, tint = false) => ({
      title,
      dataIndex: key as string,
      key: String(key),
      width: COL_W,
      align: 'right' as const,
      className: 'tabular-nums whitespace-nowrap',
      onCell: tint ? tintClosing : undefined,
      render: (v: number) => amount(Number(v)),
    });

    const cols: ColumnsType<TBView> = [
      {
        title: 'Code',
        dataIndex: 'code',
        key: 'code',
        width: 110,
        render: (code: string) => (
          <Text className="font-mono text-xs" style={{ color: '#1677ff' }} strong>
            {code}
          </Text>
        ),
      },
      {
        title: 'Particulars',
        key: 'name',
        width: 320,
        render: (_: unknown, r: TBView) => {
          const expanded = filters.expandAll || !!filters.search || !collapsed.has(r.id);
          return (
            <div
              className="flex items-center gap-1 whitespace-nowrap"
              style={{ paddingLeft: r.level * 16 }}
            >
              {r.hasChildren ? (
                expanded ? (
                  <CaretDownOutlined style={{ fontSize: 11, color: '#8c8c8c' }} />
                ) : (
                  <CaretRightOutlined style={{ fontSize: 11, color: '#8c8c8c' }} />
                )
              ) : (
                <span style={{ display: 'inline-block', width: 11 }} />
              )}
              <span className={r.isGroup ? 'font-semibold' : ''} title={r.name}>
                {highlightText(r.name, filters.search)}
              </span>
            </div>
          );
        },
      },
    ];

    if (filters.showOpening) {
      cols.push({
        title: 'Opening',
        align: 'center',
        children: [debit('Debit', 'openingDebit'), debit('Credit', 'openingCredit')],
      });
    }

    if (filters.showPeriod) {
      cols.push({
        title: 'Transactions',
        align: 'center',
        children: [debit('Debit', 'periodDebit'), debit('Credit', 'periodCredit')],
      });
    }

    cols.push({
      title: 'Closing',
      align: 'center',
      children: [
        debit('Debit', 'closingDebit', true),
        debit('Credit', 'closingCredit', true),
        {
          title: 'Balance',
          key: 'closingBalance',
          width: 130,
          align: 'right',
          className: 'tabular-nums whitespace-nowrap',
          onCell: tintClosing,
          render: (_: unknown, r: TBView) =>
            r.closingBalance === 0 ? (
              <span style={{ color: '#d9d9d9' }}>—</span>
            ) : (
              <>
                {fmt(r.closingBalance)}{' '}
                <Text type="secondary" className="text-xs">
                  {r.closingBalanceType}
                </Text>
              </>
            ),
        },
      ],
    });

    return cols;
  }, [filters.showOpening, filters.showPeriod, filters.expandAll, filters.search, collapsed]);

  const leafCount = 2 + (filters.showOpening ? 2 : 0) + (filters.showPeriod ? 2 : 0) + 3;
  const scrollX =
    110 +
    320 +
    COL_W * ((filters.showOpening ? 2 : 0) + (filters.showPeriod ? 2 : 0) + 2) +
    130;

  const renderSummary = () => {
    let i = 0;
    const num = (v: number) => {
      const idx = i++;
      return (
        <Table.Summary.Cell key={idx} index={idx} align="right">
          <span className="tabular-nums font-semibold">{fmt(v)}</span>
        </Table.Summary.Cell>
      );
    };

    const totalCells: React.ReactNode[] = [
      <Table.Summary.Cell key="lbl" index={0} colSpan={2}>
        <Text strong>Grand Total{hasRowFilter ? ' (filtered)' : ''}</Text>
      </Table.Summary.Cell>,
    ];
    i = 2;
    if (filters.showOpening) totalCells.push(num(totals.openingDebit), num(totals.openingCredit));
    if (filters.showPeriod) totalCells.push(num(totals.periodDebit), num(totals.periodCredit));
    totalCells.push(num(totals.closingDebit), num(totals.closingCredit));
    {
      const idx = i++;
      totalCells.push(
        <Table.Summary.Cell key={idx} index={idx} align="right">
          <span className="tabular-nums font-semibold">
            {shownBalanced ? '—' : `${fmt(shownDiff)} ${closingNet > 0 ? 'Dr' : 'Cr'}`}
          </span>
        </Table.Summary.Cell>,
      );
    }

    const bad = !shownBalanced && !hasRowFilter;

    return (
      <Table.Summary fixed>
        <Table.Summary.Row style={{ background: '#fafafa' }}>{totalCells}</Table.Summary.Row>
        <Table.Summary.Row style={{ background: bad ? '#fff1f0' : '#fafafa' }}>
          <Table.Summary.Cell index={0} colSpan={leafCount - 3}>
            <Text type="secondary" style={{ fontSize: 11, textTransform: 'uppercase' }}>
              Difference (Dr – Cr){hasRowFilter ? ' — of displayed rows' : ''}
            </Text>
          </Table.Summary.Cell>
          <Table.Summary.Cell index={leafCount - 3} colSpan={3} align="right">
            {shownBalanced ? (
              <Text strong style={{ color: '#389e0d' }}>
                <CheckCircleOutlined /> Balanced
              </Text>
            ) : (
              <Text strong type={hasRowFilter ? 'secondary' : 'danger'}>
                {!hasRowFilter && <ExclamationCircleOutlined />} {fmt(shownDiff)}{' '}
                {closingNet > 0 ? 'Dr' : 'Cr'}
              </Text>
            )}
          </Table.Summary.Cell>
        </Table.Summary.Row>
      </Table.Summary>
    );
  };

  const moreMenuItems: MenuProps['items'] = [
    {
      key: 'formula',
      icon: <InfoCircleOutlined />,
      label: 'How it is calculated',
      onClick: () => setInfoOpen(true),
    },
    {
      key: 'csv',
      icon: <DownloadOutlined />,
      label: 'Export CSV',
      disabled: isLoading || isError || isEmpty,
      onClick: handleExportCsv,
    },
    {
      key: 'pdf',
      icon: <FilePdfOutlined />,
      label: 'Export PDF / Print',
      disabled: isLoading || isError || isEmpty,
      onClick: handlePrint,
    },
    { type: 'divider' },
    {
      key: 'clear',
      icon: <ClearOutlined />,
      label: `Clear filters${activeFilterCount ? ` (${activeFilterCount})` : ''}`,
      disabled: activeFilterCount === 0,
      onClick: handleClearFilters,
    },
  ];

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      {/* ═══════════════ SINGLE COMPACT TOOLBAR ═══════════════ */}
      <div
        className="print:hidden flex-shrink-0 border-b bg-white"
        style={{ padding: '8px 12px' }}
      >
        {/* Row 1: Title + period label + actions */}
        <div
          className="flex flex-wrap items-center gap-x-2 gap-y-2"
          style={{ marginBottom: 8 }}
        >
          <Space size={6} align="center" style={{ marginRight: 4 }}>
            <Text strong style={{ fontSize: 15, whiteSpace: 'nowrap' }}>
              Trial Balance
            </Text>
            {!isLoading && !isError && data && (
              booksBalanced ? (
                <Tag color="success" icon={<CheckCircleOutlined />} style={{ margin: 0 }}>
                  Balanced
                </Tag>
              ) : (
                <Tag color="error" icon={<ExclamationCircleOutlined />} style={{ margin: 0 }}>
                  Out of balance
                </Tag>
              )
            )}
          </Space>

          <Text type="secondary" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
            {filters.fiscalPeriodName ? `${filters.fiscalPeriodName} · ` : ''}
            {filters.fromDate && filters.toDate
              ? `${display(filters.fromDate)} → ${display(filters.toDate)}`
              : 'Resolving…'}
          </Text>

          <div style={{ flex: 1 }} />

          <Space size={6} wrap>
            <Button
              size="small"
              icon={<ReloadOutlined />}
              onClick={handleRefresh}
              loading={isLoading}
            >
              Refresh
            </Button>
            <Button
              size="small"
              icon={<DownloadOutlined />}
              disabled={isLoading || isError || isEmpty}
              onClick={handleExportCsv}
            >
              CSV
            </Button>
            <Button
              size="small"
              icon={<PrinterOutlined />}
              disabled={isLoading || isError || isEmpty}
              onClick={handlePrint}
            >
              Print
            </Button>
            <Dropdown menu={{ items: moreMenuItems }} trigger={['click']}>
              <Button size="small" icon={<MoreOutlined />} />
            </Dropdown>
          </Space>
        </div>

        {/* Row 2: All filters — Nature & Group come from DB */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
          <Select
            size="small"
            value={filters.period}
            onChange={(v) => handlePeriodPreset(v as PeriodPreset)}
            style={{ width: 150 }}
            options={[
              {
                value: 'fiscal',
                label: filters.fiscalPeriodName
                  ? `Fiscal (${filters.fiscalPeriodName})`
                  : 'Fiscal Period',
              },
              { value: 'ytd', label: 'Year to Date' },
              { value: 'thisMonth', label: 'This Month' },
              { value: 'lastMonth', label: 'Last Month' },
              { value: 'custom', label: 'Custom' },
            ]}
          />

          <DatePicker
            size="small"
            value={filters.fromDate ? dayjs(filters.fromDate) : null}
            onChange={(val) => handleDateChange('fromDate', val)}
            disabledDate={(cur) =>
              !!filters.toDate && !!cur && cur.isAfter(dayjs(filters.toDate), 'day')
            }
            format="DD/MM/YYYY"
            allowClear={false}
            style={{ width: 118 }}
            placeholder="From"
          />
          <DatePicker
            size="small"
            value={filters.toDate ? dayjs(filters.toDate) : null}
            onChange={(val) => handleDateChange('toDate', val)}
            disabledDate={(cur) =>
              !!filters.fromDate && !!cur && cur.isBefore(dayjs(filters.fromDate), 'day')
            }
            format="DD/MM/YYYY"
            allowClear={false}
            style={{ width: 118 }}
            placeholder="To"
          />

          {/* Nature — dynamic from chart_of_accounts.account_type */}
          <Select
            size="small"
            value={filters.accountType}
            onChange={(v) => setFilter('accountType', v)}
            style={{ width: 130 }}
            options={natureOptions}
            placeholder="Nature"
          />

          {/* Group — dynamic from chart_of_accounts (is_group = 1) */}
          <Select
            size="small"
            showSearch
            value={filters.groupId}
            onChange={(v) => setFilter('groupId', v)}
            style={{ width: 170 }}
            optionFilterProp="label"
            placeholder="Group"
            options={groupOptions}
          />

          <Select
            size="small"
            value={filters.balanceType}
            onChange={(v) => setFilter('balanceType', v as BalanceFilter)}
            style={{ width: 110 }}
            options={[
              { value: 'ALL', label: 'All Bal.' },
              { value: 'DR', label: 'Debit only' },
              { value: 'CR', label: 'Credit only' },
            ]}
          />

          <Select
            size="small"
            value={filters.view}
            onChange={(v) => setFilter('view', v as ViewMode)}
            style={{ width: 130 }}
            options={[
              { value: 'detailed', label: 'Detailed' },
              { value: 'condensed', label: 'Condensed' },
            ]}
          />

          <Input
            size="small"
            placeholder="Search…"
            prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
            value={searchRaw}
            onChange={handleSearchInput}
            allowClear
            onClear={() => {
              setSearchRaw('');
              setFilter('search', '');
            }}
            style={{ width: 160 }}
          />

          <Space size={4} wrap>
            <Tooltip title="Show zero balances">
              <Checkbox
                checked={filters.includeZero}
                onChange={(e) => setFilter('includeZero', e.target.checked)}
                style={{ fontSize: 12 }}
              >
                <span className="hidden sm:inline">Zero</span>
              </Checkbox>
            </Tooltip>
            <Tooltip title="Only accounts with transactions in period">
              <Checkbox
                checked={filters.onlyWithTransactions}
                onChange={(e) => setFilter('onlyWithTransactions', e.target.checked)}
                style={{ fontSize: 12 }}
              >
                <span className="hidden sm:inline">Txns</span>
              </Checkbox>
            </Tooltip>
            <Tooltip title="Show Opening columns">
              <Checkbox
                checked={filters.showOpening}
                onChange={(e) => setFilter('showOpening', e.target.checked)}
                style={{ fontSize: 12 }}
              >
                <span className="hidden sm:inline">Opening</span>
              </Checkbox>
            </Tooltip>
            <Tooltip title="Show Transactions columns">
              <Checkbox
                checked={filters.showPeriod}
                onChange={(e) => setFilter('showPeriod', e.target.checked)}
                style={{ fontSize: 12 }}
              >
                <span className="hidden sm:inline">Period</span>
              </Checkbox>
            </Tooltip>
            <Tooltip title="Expand / collapse all groups">
              <Checkbox
                checked={filters.expandAll}
                disabled={filters.view === 'condensed'}
                onChange={(e) => handleExpandAllChange(e.target.checked)}
                style={{ fontSize: 12 }}
              >
                <span className="hidden sm:inline">Expand</span>
              </Checkbox>
            </Tooltip>
          </Space>

          {activeFilterCount > 0 && (
            <Button
              size="small"
              type="link"
              icon={<ClearOutlined />}
              onClick={handleClearFilters}
              style={{ paddingInline: 4 }}
            >
              Clear ({activeFilterCount})
            </Button>
          )}

          <Text type="secondary" style={{ fontSize: 11, marginLeft: 'auto' }}>
            {visibleRows.length} rows
          </Text>
        </div>
      </div>

      {/* Print-only title */}
      <div className="hidden print:block px-4 py-2 text-sm font-semibold">
        Trial Balance — {filters.fiscalPeriodName} ({display(filters.fromDate)} to{' '}
        {display(filters.toDate)})
      </div>

      {/* Error */}
      {isError && !isLoading && (
        <div style={{ padding: '8px 12px' }} className="flex-shrink-0">
          <Alert
            type="error"
            showIcon
            message="Failed to load trial balance"
            description={(error as Error)?.message || 'Please try again.'}
            action={
              <Button size="small" danger onClick={handleRefresh}>
                Retry
              </Button>
            }
          />
        </div>
      )}

      {/* Table */}
      <div className="flex-1 flex flex-col overflow-hidden min-h-0">
        <Table<TBView>
          columns={columns}
          dataSource={isError ? [] : visibleRows}
          rowKey="id"
          loading={isLoading}
          bordered
          size="small"
          sticky
          rowClassName={(r) => (r.isGroup ? 'bg-slate-50 font-semibold' : '')}
          onRow={(r) => ({
            onClick: () => {
              if (r.hasChildren) toggleCollapsed(r.id);
            },
            style: { cursor: r.hasChildren ? 'pointer' : 'default' },
          })}
          locale={{
            emptyText: (
              <Empty
                description={
                  hasRowFilter || filters.includeZero
                    ? 'No ledgers match your filters'
                    : 'No trial balance records found for this period'
                }
              >
                {activeFilterCount > 0 && (
                  <Button size="small" onClick={handleClearFilters}>
                    Clear filters
                  </Button>
                )}
              </Empty>
            ),
          }}
          pagination={
            printing
              ? false
              : {
                  current: currentPage,
                  pageSize,
                  total: visibleRows.length,
                  showSizeChanger: true,
                  pageSizeOptions: ['25', '50', '100', '200'],
                  showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`,
                  onChange: (page, size) => {
                    setCurrentPage(page);
                    if (size && size !== pageSize) {
                      setPageSize(size);
                      setCurrentPage(1);
                    }
                  },
                  size: 'small',
                  position: ['bottomRight'],
                }
          }
          scroll={printing ? { x: scrollX } : { x: scrollX, y: 'calc(100vh - 280px)' }}
          summary={isEmpty || isError ? undefined : renderSummary}
        />
      </div>

      {/* Slim status bar */}
      {!isLoading && !isError && data && !isEmpty && (
        <div className="flex-shrink-0 print:hidden border-t" style={{ padding: '4px 12px' }}>
          <Alert
            banner
            type={booksBalanced ? 'success' : 'error'}
            showIcon
            style={{ padding: '4px 8px' }}
            message={
              booksBalanced
                ? 'Books verified: total debits equal total credits across all accounts'
                : `Imbalance: debits and credits differ by ${fmt(booksDiff)}`
            }
            action={
              <Button size="small" type="link" onClick={() => setInfoOpen(true)}>
                How calculated?
              </Button>
            }
          />
        </div>
      )}

      <FormulaModal
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        fromDate={filters.fromDate}
        toDate={filters.toDate}
        example={exampleRow}
      />
    </div>
  );
};

export default TrialBalance;