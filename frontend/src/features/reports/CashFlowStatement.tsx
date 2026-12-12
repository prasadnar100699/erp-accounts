// frontend/src/features/reports/CashFlowStatement.tsx
import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { todayYmd } from '@/lib/dateFormat';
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
  Card,
  Row,
  Col,
} from 'antd';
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
  AuditOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import type { MenuProps } from 'antd';
import dayjs from 'dayjs';

import { useCashFlow } from '@/hooks/useCashFlow';
import {
  formatCurrency as formatCurrencyFromMaster,
  getCurrencySymbol,
} from '@/lib/currencyFormatting';

const { Text, Title } = Typography;

// ─── Types (unchanged) ───────────────────────────────────────────────────────

export type ActivityType = 'operating' | 'investing' | 'financing';
type PeriodPreset = 'fiscal' | 'ytd' | 'thisMonth' | 'lastMonth' | 'custom';
type ViewMode = 'detailed' | 'condensed';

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

export interface CashAccountSummary {
  id: number;
  code: string;
  name: string;
  opening: number;
  receipts: number;
  payments: number;
  closing: number;
}

export interface CashAccountOption {
  id: number;
  code: string;
  name: string;
}

export interface FiscalPeriodMeta {
  id: number;
  name: string;
  fromDate: string;
  toDate: string;
}

/** Matches CashFlowResponse from the NestJS API (camelCase). */
export interface CFData {
  success: boolean;
  openingCashBalance: number;
  operatingActivities: CFNode[];
  investingActivities: CFNode[];
  financingActivities: CFNode[];
  totalInflow: number;
  totalOutflow: number;
  netCashFlow: number;
  closingCashBalance: number;
  ledgerClosingBalance: number;
  difference: number;
  isBalanced: boolean;
  displayedTotals: { inflow: number; outflow: number; net: number };
  isFiltered: boolean;
  cashAccounts: CashAccountSummary[];
  cashAccountOptions: CashAccountOption[];
  fiscalPeriod?: FiscalPeriodMeta;
}

export interface CFFilters {
  fromDate: string;
  toDate: string;
  fiscalPeriodName: string;
  period: PeriodPreset;
  search: string;
  activityType: '' | ActivityType;
  cashAccountId: string;
  view: ViewMode;
  expandAll: boolean;
}

const DEFAULT_FILTERS: CFFilters = {
  fromDate: '',
  toDate: '',
  fiscalPeriodName: '',
  period: 'fiscal',
  search: '',
  activityType: '',
  cashAccountId: '',
  view: 'detailed',
  expandAll: true,
};

const currencySymbol = () => getCurrencySymbol() || '';

const SECTION_LABEL: Record<ActivityType, string> = {
  operating: 'Operating Activities',
  investing: 'Investing Activities',
  financing: 'Financing Activities',
};

// Subtle accounting-friendly section backgrounds
const SECTION_BG: Record<ActivityType, string> = {
  operating: '#f0f7ff',
  investing: '#f9f0ff',
  financing: '#f6ffed',
};

const SECTION_BORDER: Record<ActivityType, string> = {
  operating: '#91caff',
  investing: '#d3adf7',
  financing: '#b7eb8f',
};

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

const inflowCell = (v: number) =>
  v === 0 ? (
    <span style={{ color: '#d9d9d9' }}>—</span>
  ) : (
    <span style={{ color: '#237804' }}>{fmt(v)}</span>
  );
const outflowCell = (v: number) =>
  v === 0 ? (
    <span style={{ color: '#d9d9d9' }}>—</span>
  ) : (
    <span style={{ color: '#cf1322' }}>{fmt(v)}</span>
  );
const netCell = (v: number) =>
  v === 0 ? (
    <span style={{ color: '#d9d9d9' }}>—</span>
  ) : (
    <span style={{ color: v > 0 ? '#237804' : '#cf1322', fontWeight: 600 }}>{fmtNet(v)}</span>
  );

interface CFRow {
  key: string;
  kind: 'section' | 'account';
  activity: ActivityType;
  code: string;
  name: string;
  inflow: number;
  outflow: number;
  net: number;
  expandable: boolean;
  expanded: boolean;
}

// ─── Formula modal (kept, minor polish) ──────────────────────────────────────

interface FormulaModalProps {
  open: boolean;
  onClose: () => void;
  fromDate: string;
  toDate: string;
  data: CFData | undefined;
}

const FormulaModal: React.FC<FormulaModalProps> = ({ open, onClose, fromDate, toDate, data }) => {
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
          How the Cash Flow Statement is calculated
        </Space>
      }
      open={open}
      onCancel={onClose}
      width={760}
      footer={
        <Button type="primary" onClick={onClose}>
          Close
        </Button>
      }
      styles={{ body: { maxHeight: '70vh', overflowY: 'auto' } }}
    >
      <Section title="Data source">
        Figures come from posted entries in the General Ledger (<Text code>general_ledger_entries</Text>), in
        the base currency. <b>From</b> and <b>To</b> are inclusive. &quot;Cash&quot; means the cash and bank
        ledgers mapped in Bank Ledger Mapping and Payment Modes (plus groups listed in{' '}
        <Text code>CASH_BANK_GROUP_CODES</Text>).
      </Section>

      <Section title="Opening cash balance">
        <Text code>Σ (Debit − Credit)</Text> of cash ledgers dated <b>before</b> {display(fromDate)}, plus any
        opening-balance journals dated inside the period. Opening-balance journals are never shown as an
        inflow.
      </Section>

      <Section title="Inflow and outflow">
        Every journal in the period that touches a cash ledger is examined. Each <b>non-cash line</b> of that
        journal shows where the cash came from or went to:
        <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
          <li>
            <Text code>Inflow = max(Credit − Debit, 0)</Text> — e.g. Cr Debtors when a customer pays.
          </li>
          <li>
            <Text code>Outflow = max(Debit − Credit, 0)</Text> — e.g. Dr Creditors when a supplier is paid.
          </li>
          <li>
            <Text code>Net = Inflow − Outflow</Text> per account, section and in total.
          </li>
        </ul>
        Transfers between two cash/bank ledgers have no non-cash line, so they are excluded (they net to zero).
      </Section>

      <Section title="Sections">
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li>
            <b>Operating</b> — income, expense, debtors, creditors, inventory, taxes, payroll and other
            assets/liabilities.
          </li>
          <li>
            <b>Investing</b> — fixed assets, property, plant, equipment, vehicles, investments.
          </li>
          <li>
            <b>Financing</b> — loans, borrowings, overdrafts and equity (capital, drawings, dividends).
          </li>
        </ul>
        The section follows the account type and the account&apos;s full group path.
      </Section>

      <Section title="Closing balance and verification">
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li>
            <b>Net cash flow</b> = <Text code>Operating + Investing + Financing</Text>
          </li>
          <li>
            <b>Closing cash</b> = <Text code>Opening + Net cash flow</Text>
          </li>
          <li>
            <b>Ledger closing</b> = <Text code>Σ (Debit − Credit)</Text> of cash ledgers up to{' '}
            {display(toDate)}
          </li>
          <li>
            <b>Difference</b> = <Text code>Ledger closing − Closing cash</Text>. Reconciled when it is below
            0.01. Otherwise look for a GL row with no journal link or an unbalanced journal.
          </li>
        </ul>
      </Section>

      <Section title="Filters">
        Activity, Search, View and Cash/Bank account are applied by the server. Balances, opening and closing
        never change with Activity or Search; the footer shows the total of the rows displayed. Choosing a
        single Cash/Bank account restricts the whole statement to that ledger, and other cash/bank ledgers then
        appear as ordinary accounts (a transfer from them is real cash for the selected ledger).
      </Section>

      {data && (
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
              <div>
                Opening = {fmtNet(data.openingCashBalance)}
              </div>
              <div>
                Net cash flow = Inflow {fmt(data.totalInflow)} − Outflow {fmt(data.totalOutflow)} ={' '}
                {fmtNet(data.netCashFlow)}
              </div>
              <div>
                Closing = {fmtNet(data.openingCashBalance)} + {fmtNet(data.netCashFlow)} ={' '}
                <b>{fmtNet(data.closingCashBalance)}</b>
              </div>
              <div>
                Ledger closing = {fmtNet(data.ledgerClosingBalance)} → Difference ={' '}
                <b>{fmtNet(data.difference)}</b>
              </div>
            </div>
          </Section>
        </>
      )}
    </Modal>
  );
};

// ─── Reconciliation modal (improved presentation) ────────────────────────────

const ReconModal: React.FC<{ open: boolean; onClose: () => void; data: CFData | undefined }> = ({
  open,
  onClose,
  data,
}) => {
  const rows = data?.cashAccounts ?? [];
  const sum = (k: keyof CashAccountSummary) => rows.reduce((s, r) => s + Number(r[k]), 0);

  const columns: ColumnsType<CashAccountSummary> = [
    {
      title: 'Cash / bank ledger',
      key: 'name',
      render: (_: unknown, r) => (
        <>
          <Text className="font-mono text-xs" style={{ color: '#1677ff' }}>
            {r.code}
          </Text>{' '}
          {r.name}
        </>
      ),
    },
    {
      title: 'Opening',
      dataIndex: 'opening',
      align: 'right',
      width: 120,
      render: (v: number) => <span className="tabular-nums">{fmtNet(v)}</span>,
    },
    {
      title: 'Receipts (Dr)',
      dataIndex: 'receipts',
      align: 'right',
      width: 120,
      render: (v: number) => <span className="tabular-nums">{fmt(v)}</span>,
    },
    {
      title: 'Payments (Cr)',
      dataIndex: 'payments',
      align: 'right',
      width: 120,
      render: (v: number) => <span className="tabular-nums">{fmt(v)}</span>,
    },
    {
      title: 'Closing',
      dataIndex: 'closing',
      align: 'right',
      width: 120,
      render: (v: number) => (
        <b className="tabular-nums">{fmtNet(v)}</b>
      ),
    },
  ];

  return (
    <Modal
      title={
        <Space>
          <AuditOutlined style={{ color: '#1677ff' }} />
          Cash &amp; Bank Position
        </Space>
      }
      open={open}
      onCancel={onClose}
      width={860}
      footer={
        <Button type="primary" onClick={onClose}>
          Close
        </Button>
      }
    >
      <Table<CashAccountSummary>
        columns={columns}
        dataSource={rows}
        rowKey="id"
        size="small"
        bordered
        pagination={false}
        locale={{
          emptyText: (
            <Empty description="No cash or bank ledger activity. Check Bank Ledger Mapping." />
          ),
        }}
        summary={() =>
          rows.length ? (
            <Table.Summary.Row style={{ background: '#fafafa' }}>
              <Table.Summary.Cell index={0}>
                <Text strong>Total</Text>
              </Table.Summary.Cell>
              {(['opening', 'receipts', 'payments', 'closing'] as const).map((k, i) => (
                <Table.Summary.Cell key={k} index={i + 1} align="right">
                  <b className="tabular-nums">
                    {k === 'opening' || k === 'closing' ? fmtNet(sum(k)) : fmt(sum(k))}
                  </b>
                </Table.Summary.Cell>
              ))}
            </Table.Summary.Row>
          ) : null
        }
      />
      {data && (
        <Alert
          style={{ marginTop: 12 }}
          type={data.isBalanced ? 'success' : 'error'}
          showIcon
          message={
            data.isBalanced
              ? 'Statement closing equals ledger closing.'
              : `Statement and ledgers differ by ${fmtNet(data.difference)}.`
          }
          description={
            <>
              Statement closing {fmtNet(data.closingCashBalance)} · Ledger closing{' '}
              {fmtNet(data.ledgerClosingBalance)}. Receipts and payments above include bank ↔ cash transfers,
              which are excluded from inflow/outflow.
            </>
          }
        />
      )}
    </Modal>
  );
};

// ─── KPI Card ────────────────────────────────────────────────────────────────

const KpiCard: React.FC<{
  label: string;
  value: number;
  tone?: 'neutral' | 'in' | 'out' | 'net';
  prefix?: string;
}> = ({ label, value, tone = 'neutral' }) => {
  const color =
    tone === 'in'
      ? '#237804'
      : tone === 'out'
        ? '#cf1322'
        : tone === 'net'
          ? value >= 0
            ? '#237804'
            : '#cf1322'
          : '#262626';

  return (
    <Card
      size="small"
      bordered
      style={{ height: '100%', borderRadius: 6 }}
      styles={{ body: { padding: '10px 12px' } }}
    >
      <Text
        type="secondary"
        style={{
          fontSize: 11,
          textTransform: 'uppercase',
          letterSpacing: 0.4,
          display: 'block',
          marginBottom: 4,
        }}
      >
        {label}
      </Text>
      <div
        className="tabular-nums"
        style={{ fontSize: 16, fontWeight: 600, color, whiteSpace: 'nowrap' }}
      >
        {tone === 'net' || tone === 'neutral' ? fmtNet(value) : fmt(value)}
      </div>
    </Card>
  );
};

// ─── Main Component ──────────────────────────────────────────────────────────

export const CashFlowStatement: React.FC = () => {
  const [filters, setFilters] = useState<CFFilters>(() => ({
    ...DEFAULT_FILTERS,
    fromDate: todayYmd(),
    toDate: todayYmd(),
    period: 'custom',
  }));
  const [fiscalRange, setFiscalRange] = useState<{ from: string; to: string } | null>(null);
  const [collapsed, setCollapsed] = useState<Set<ActivityType>>(new Set());
  const [searchRaw, setSearchRaw] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [cashOptions, setCashOptions] = useState<CashAccountOption[]>([]);
  const [printing, setPrinting] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);
  const [reconOpen, setReconOpen] = useState(false);

  // Every filter is sent to the backend; the server returns the filtered statement.
  const queryParams = useMemo(
    () => ({
      ...(filters.fromDate ? { fromDate: filters.fromDate } : {}),
      ...(filters.toDate ? { toDate: filters.toDate } : {}),
      ...(filters.activityType ? { activityType: filters.activityType } : {}),
      ...(filters.search ? { search: filters.search } : {}),
      ...(filters.cashAccountId
        ? { cashAccountId: Number(filters.cashAccountId) }
        : {}),
      ...(filters.view === 'condensed' ? { view: 'condensed' as const } : {}),
    }),
    [
      filters.fromDate,
      filters.toDate,
      filters.activityType,
      filters.search,
      filters.cashAccountId,
      filters.view,
    ],
  );

  const { data: rawData, isLoading, isError, error, refetch } = useCashFlow(queryParams);
  const data = rawData as CFData | undefined;

  const openingCashBalance = data?.openingCashBalance ?? 0;
  const closingCashBalance = data?.closingCashBalance ?? 0;
  const netCashFlow = data?.netCashFlow ?? 0;
  const totalInflow = data?.totalInflow ?? 0;
  const totalOutflow = data?.totalOutflow ?? 0;
  const isBalanced = data?.isBalanced ?? true;
  const difference = data?.difference ?? 0;
  const isFiltered = data?.isFiltered ?? false;
  const shown = data?.displayedTotals ?? { inflow: 0, outflow: 0, net: 0 };

  // Activity nets for the summary strip
  const activityNets = useMemo(() => {
    const getNet = (nodes: CFNode[] | undefined) =>
      nodes?.reduce((s, n) => s + (n.net ?? 0), 0) ?? 0;
    return {
      operating: getNet(data?.operatingActivities),
      investing: getNet(data?.investingActivities),
      financing: getNet(data?.financingActivities),
    };
  }, [data]);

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

  // Keep the cash/bank account list (always full from the API) so it survives reloads
  useEffect(() => {
    if (data?.cashAccountOptions?.length) setCashOptions(data.cashAccountOptions);
  }, [data]);

  const setFilter = useCallback(<K extends keyof CFFilters>(key: K, value: CFFilters[K]) => {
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
    searchTimer.current = setTimeout(() => setFilter('search', value.trim()), 350);
  };

  const handleExpandAllChange = (checked: boolean) => {
    setFilter('expandAll', checked);
    if (checked) setCollapsed(new Set());
  };

  const toggleSection = useCallback((a: ActivityType) => {
    setFilters((prev) => ({ ...prev, expandAll: false }));
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(a)) next.delete(a);
      else next.add(a);
      return next;
    });
  }, []);

  const handleRefresh = async () => {
    try {
      await refetch();
      message.success('Cash flow refreshed');
    } catch {
      message.error('Failed to refresh cash flow');
    }
  };

  const activeFilterCount =
    (filters.search ? 1 : 0) +
    (filters.activityType ? 1 : 0) +
    (filters.cashAccountId ? 1 : 0) +
    (filters.view !== 'detailed' ? 1 : 0) +
    (!filters.expandAll ? 1 : 0);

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

  // Selected cash ledger label (for header badge)
  const selectedLedgerLabel = useMemo(() => {
    if (!filters.cashAccountId) return null;
    const opt = cashOptions.find((a) => String(a.id) === filters.cashAccountId);
    return opt ? `${opt.code} — ${opt.name}` : null;
  }, [filters.cashAccountId, cashOptions]);

  // ── Rows (section header rows + account rows) ──────────────────────────────

  const rows = useMemo<CFRow[]>(() => {
    if (!data) return [];
    const out: CFRow[] = [];
    const sections: Array<[ActivityType, CFNode[]]> = [
      ['operating', data.operatingActivities ?? []],
      ['investing', data.investingActivities ?? []],
      ['financing', data.financingActivities ?? []],
    ];
    for (const [activity, groups] of sections) {
      for (const g of groups) {
        const expandable = g.children.length > 0;
        const expanded = filters.expandAll || !collapsed.has(activity);
        out.push({
          key: `sec-${activity}`,
          kind: 'section',
          activity,
          code: '',
          name: SECTION_LABEL[activity],
          inflow: g.inflow,
          outflow: g.outflow,
          net: g.net,
          expandable,
          expanded,
        });
        if (expandable && expanded) {
          for (const c of g.children) {
            out.push({
              key: `acc-${activity}-${c.id}`,
              kind: 'account',
              activity,
              code: c.code,
              name: c.name,
              inflow: c.inflow,
              outflow: c.outflow,
              net: c.net,
              expandable: false,
              expanded: false,
            });
          }
        }
      }
    }
    return out;
  }, [data, filters.expandAll, collapsed]);

  const accountRowCount = rows.filter((r) => r.kind === 'account').length;
  const isEmpty = !isLoading && !isError && rows.length === 0;
  const canAct = !isLoading && !isError && !isEmpty;

  // ── Export / print ─────────────────────────────────────────────────────────

  const handleExportCsv = () => {
    if (!data || !rows.length) {
      message.warning('No data available to export');
      return;
    }
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const line = (...c: Array<string | number>) => c.map(esc).join(',');
    const lines: string[] = [
      line('Cash Flow Statement', `${filters.fromDate} to ${filters.toDate}`, filters.fiscalPeriodName),
      '',
      line('Code', 'Particulars', 'Inflow', 'Outflow', 'Net'),
      line('', 'Opening Cash Balance', '', '', openingCashBalance),
      ...rows.map((r) =>
        line(r.code, (r.kind === 'account' ? '  ' : '') + r.name, r.inflow, r.outflow, r.net),
      ),
      line(
        '',
        isFiltered ? 'Net Cash Flow (filtered rows)' : 'Net Cash Flow',
        shown.inflow,
        shown.outflow,
        shown.net,
      ),
      line('', 'Net Cash Flow (all activities)', totalInflow, totalOutflow, netCashFlow),
      line('', 'Closing Cash Balance (Opening + Net)', '', '', closingCashBalance),
      line('', 'Closing per Cash/Bank Ledgers', '', '', data.ledgerClosingBalance),
      line('', isBalanced ? 'RECONCILED' : 'DIFFERENCE', '', '', difference),
      '',
      line('Code', 'Cash/Bank Ledger', 'Opening', 'Receipts (Dr)', 'Payments (Cr)', 'Closing'),
      ...data.cashAccounts.map((a) => line(a.code, a.name, a.opening, a.receipts, a.payments, a.closing)),
    ];
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `cash-flow_${filters.fromDate}_${filters.toDate}.csv`;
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

  const columns: ColumnsType<CFRow> = useMemo(
    () => [
      {
        title: 'Code',
        dataIndex: 'code',
        key: 'code',
        width: 110,
        render: (code: string) =>
          code ? (
            <Text className="font-mono text-xs" style={{ color: '#1677ff' }} strong>
              {code}
            </Text>
          ) : null,
      },
      {
        title: 'Particulars',
        key: 'name',
        width: 360,
        render: (_: unknown, r: CFRow) => {
          if (r.kind === 'section') {
            return (
              <div className="flex items-center gap-1 whitespace-nowrap">
                {r.expandable ? (
                  r.expanded ? (
                    <CaretDownOutlined style={{ fontSize: 11, color: '#595959' }} />
                  ) : (
                    <CaretRightOutlined style={{ fontSize: 11, color: '#595959' }} />
                  )
                ) : (
                  <span style={{ display: 'inline-block', width: 11 }} />
                )}
                <span className="font-semibold" style={{ letterSpacing: 0.2 }}>
                  {r.name}
                </span>
              </div>
            );
          }
          return (
            <div className="whitespace-nowrap" style={{ paddingLeft: 27 }} title={r.name}>
              {highlightText(r.name, filters.search)}
            </div>
          );
        },
      },
      {
        title: `Cash Inflow (${currencySymbol()})`,
        dataIndex: 'inflow',
        key: 'inflow',
        width: 150,
        align: 'right',
        className: 'tabular-nums whitespace-nowrap',
        render: (v: number, r: CFRow) => (r.kind === 'section' ? <b>{fmt(v)}</b> : inflowCell(v)),
      },
      {
        title: `Cash Outflow (${currencySymbol()})`,
        dataIndex: 'outflow',
        key: 'outflow',
        width: 150,
        align: 'right',
        className: 'tabular-nums whitespace-nowrap',
        render: (v: number, r: CFRow) => (r.kind === 'section' ? <b>{fmt(v)}</b> : outflowCell(v)),
      },
      {
        title: `Net Cash Flow (${currencySymbol()})`,
        dataIndex: 'net',
        key: 'net',
        width: 160,
        align: 'right',
        className: 'tabular-nums whitespace-nowrap',
        onCell: () => ({ style: { background: '#f5f9ff' } }),
        render: (v: number) => netCell(v),
      },
    ],
    [filters.search],
  );

  const scrollX = 110 + 360 + 150 + 150 + 160;

  const renderSummary = () => (
    <Table.Summary fixed>
      <Table.Summary.Row style={{ background: '#fafafa' }}>
        <Table.Summary.Cell index={0} colSpan={2}>
          <Text strong>Net cash flow{isFiltered ? ' (filtered rows)' : ''}</Text>
        </Table.Summary.Cell>
        <Table.Summary.Cell index={2} align="right">
          <span className="tabular-nums font-semibold" style={{ color: '#237804' }}>
            {fmt(shown.inflow)}
          </span>
        </Table.Summary.Cell>
        <Table.Summary.Cell index={3} align="right">
          <span className="tabular-nums font-semibold" style={{ color: '#cf1322' }}>
            {fmt(shown.outflow)}
          </span>
        </Table.Summary.Cell>
        <Table.Summary.Cell index={4} align="right">
          <span className="tabular-nums font-semibold">{fmtNet(shown.net)}</span>
        </Table.Summary.Cell>
      </Table.Summary.Row>
      <Table.Summary.Row style={{ background: isBalanced ? '#f6ffed' : '#fff1f0' }}>
        <Table.Summary.Cell index={0} colSpan={4}>
          <Text type="secondary" style={{ fontSize: 11, textTransform: 'uppercase' }}>
            Closing cash balance (Opening {fmtNet(openingCashBalance)} + Net {fmtNet(netCashFlow)})
          </Text>
        </Table.Summary.Cell>
        <Table.Summary.Cell index={4} align="right">
          <span className="tabular-nums font-bold">
            {fmtNet(closingCashBalance)}
          </span>
        </Table.Summary.Cell>
      </Table.Summary.Row>
    </Table.Summary>
  );

  const moreMenuItems: MenuProps['items'] = [
    {
      key: 'formula',
      icon: <InfoCircleOutlined />,
      label: 'How it is calculated',
      onClick: () => setInfoOpen(true),
    },
    {
      key: 'recon',
      icon: <AuditOutlined />,
      label: 'Ledger reconciliation',
      disabled: isLoading || isError,
      onClick: () => setReconOpen(true),
    },
    {
      key: 'csv',
      icon: <DownloadOutlined />,
      label: 'Export CSV',
      disabled: !canAct,
      onClick: handleExportCsv,
    },
    {
      key: 'pdf',
      icon: <FilePdfOutlined />,
      label: 'Export PDF / Print',
      disabled: !canAct,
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

  const dateInvalid = !!filters.fromDate && !!filters.toDate && filters.fromDate > filters.toDate;

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      {/* ═══════════════ HEADER ═══════════════ */}
      <div className="print:hidden flex-shrink-0 border-b bg-white" style={{ padding: '8px 12px' }}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-2" style={{ marginBottom: 8 }}>
          <Space size={6} align="center" style={{ marginRight: 4 }}>
            <Text strong style={{ fontSize: 15, whiteSpace: 'nowrap' }}>
              Cash Flow Statement
            </Text>
            {!isLoading && !isError && data && (
              <Tooltip title="Open ledger reconciliation">
                <Tag
                  color={isBalanced ? 'success' : 'error'}
                  icon={isBalanced ? <CheckCircleOutlined /> : <ExclamationCircleOutlined />}
                  style={{ margin: 0, cursor: 'pointer' }}
                  onClick={() => setReconOpen(true)}
                >
                  {isBalanced ? 'Reconciled' : `Difference ${fmtNet(difference)}`}
                </Tag>
              </Tooltip>
            )}
            {selectedLedgerLabel && (
              <Tag color="processing" style={{ margin: 0 }}>
                Viewing: {selectedLedgerLabel}
              </Tag>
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
            <Button size="small" icon={<ReloadOutlined />} onClick={handleRefresh} loading={isLoading}>
              Apply Filters
            </Button>
            <Button size="small" icon={<DownloadOutlined />} disabled={!canAct} onClick={handleExportCsv}>
              CSV
            </Button>
            <Button size="small" icon={<PrinterOutlined />} disabled={!canAct} onClick={handlePrint}>
              Print
            </Button>
            <Dropdown menu={{ items: moreMenuItems }} trigger={['click']}>
              <Button size="small" icon={<MoreOutlined />} />
            </Dropdown>
          </Space>
        </div>

        {/* ═══════════════ FILTER TOOLBAR ═══════════════ */}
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
            disabledDate={(cur) => !!filters.toDate && !!cur && cur.isAfter(dayjs(filters.toDate), 'day')}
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

          <Select
            size="small"
            value={filters.activityType}
            onChange={(v) => setFilter('activityType', v as CFFilters['activityType'])}
            style={{ width: 140 }}
            options={[
              { value: '', label: 'All Activities' },
              { value: 'operating', label: 'Operating' },
              { value: 'investing', label: 'Investing' },
              { value: 'financing', label: 'Financing' },
            ]}
          />

          <Select
            size="small"
            showSearch
            value={filters.cashAccountId}
            onChange={(v) => setFilter('cashAccountId', v)}
            style={{ width: 200 }}
            optionFilterProp="label"
            placeholder="Cash / Bank"
            options={[
              { value: '', label: 'All Cash & Bank' },
              ...cashOptions.map((a) => ({ value: String(a.id), label: `${a.code} - ${a.name}` })),
            ]}
          />

          <Select
            size="small"
            value={filters.view}
            onChange={(v) => setFilter('view', v as ViewMode)}
            style={{ width: 120 }}
            options={[
              { value: 'detailed', label: 'Detailed' },
              { value: 'condensed', label: 'Condensed' },
            ]}
          />

          <Input
            size="small"
            placeholder="Search code or name…"
            prefix={<SearchOutlined style={{ color: '#bfbfbf' }} />}
            value={searchRaw}
            onChange={handleSearchInput}
            allowClear
            onClear={() => {
              setSearchRaw('');
              setFilter('search', '');
            }}
            style={{ width: 170 }}
          />

          <Tooltip title="Expand / collapse sections">
            <Checkbox
              checked={filters.expandAll}
              disabled={filters.view === 'condensed'}
              onChange={(e) => handleExpandAllChange(e.target.checked)}
              style={{ fontSize: 12 }}
            >
              <span className="hidden sm:inline">Expand</span>
            </Checkbox>
          </Tooltip>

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
          {dateInvalid && (
            <Text type="danger" style={{ fontSize: 11 }}>
              From is after To
            </Text>
          )}

          <Text type="secondary" style={{ fontSize: 11, marginLeft: 'auto' }}>
            {accountRowCount} rows
          </Text>
        </div>
      </div>

      {/* ═══════════════ KPI CARDS ═══════════════ */}
      {!isLoading && !isError && data && (
        <div className="print:hidden flex-shrink-0 border-b" style={{ padding: '10px 12px', background: '#fafafa' }}>
          <Row gutter={[10, 10]}>
            <Col xs={12} sm={8} md={4} lg={4}>
              <KpiCard label="Opening Cash" value={openingCashBalance} />
            </Col>
            <Col xs={12} sm={8} md={4} lg={4}>
              <KpiCard label="Cash Inflow" value={totalInflow} tone="in" />
            </Col>
            <Col xs={12} sm={8} md={4} lg={4}>
              <KpiCard label="Cash Outflow" value={totalOutflow} tone="out" />
            </Col>
            <Col xs={12} sm={8} md={4} lg={4}>
              <KpiCard label="Net Cash Flow" value={netCashFlow} tone="net" />
            </Col>
            <Col xs={12} sm={8} md={8} lg={8}>
              <KpiCard label="Closing Cash" value={closingCashBalance} />
            </Col>
          </Row>
        </div>
      )}

      {/* ═══════════════ ACTIVITY SUMMARY ═══════════════ */}
      {!isLoading && !isError && data && !isEmpty && (
        <div
          className="print:hidden flex-shrink-0 border-b"
          style={{ padding: '8px 12px', background: '#fff' }}
        >
          <Text
            type="secondary"
            style={{
              fontSize: 11,
              textTransform: 'uppercase',
              letterSpacing: 0.4,
              display: 'block',
              marginBottom: 6,
            }}
          >
            Cash Flow by Activity
          </Text>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr auto',
              maxWidth: 360,
              gap: '2px 16px',
              fontSize: 13,
            }}
          >
            <span>Operating Activities</span>
            <span
              className="tabular-nums"
              style={{ textAlign: 'right', color: activityNets.operating >= 0 ? '#237804' : '#cf1322' }}
            >
              {fmtNet(activityNets.operating)}
            </span>
            <span>Investing Activities</span>
            <span
              className="tabular-nums"
              style={{ textAlign: 'right', color: activityNets.investing >= 0 ? '#237804' : '#cf1322' }}
            >
              {fmtNet(activityNets.investing)}
            </span>
            <span>Financing Activities</span>
            <span
              className="tabular-nums"
              style={{ textAlign: 'right', color: activityNets.financing >= 0 ? '#237804' : '#cf1322' }}
            >
              {fmtNet(activityNets.financing)}
            </span>
            <Divider style={{ gridColumn: '1 / -1', margin: '4px 0' }} />
            <span style={{ fontWeight: 600 }}>Net Cash Flow</span>
            <span
              className="tabular-nums"
              style={{
                textAlign: 'right',
                fontWeight: 600,
                color: netCashFlow >= 0 ? '#237804' : '#cf1322',
              }}
            >
              {fmtNet(netCashFlow)}
            </span>
          </div>
        </div>
      )}

      {/* Print-only title */}
      <div className="hidden print:block px-4 py-2 text-sm font-semibold">
        Cash Flow Statement — {filters.fiscalPeriodName} ({display(filters.fromDate)} to{' '}
        {display(filters.toDate)})
        {selectedLedgerLabel ? ` · Viewing: ${selectedLedgerLabel}` : ''}
      </div>

      {/* Error */}
      {isError && !isLoading && (
        <div style={{ padding: '16px 12px' }} className="flex-shrink-0">
          <Alert
            type="error"
            showIcon
            message="Unable to load Cash Flow Statement"
            description={(error as Error)?.message || 'The report could not be generated. Please try again.'}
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
        <Table<CFRow>
          columns={columns}
          dataSource={isError ? [] : rows}
          rowKey="key"
          loading={isLoading}
          bordered
          size="small"
          sticky
          pagination={false}
          onRow={(r) => ({
            onClick: () => {
              if (r.kind === 'section' && r.expandable && filters.view !== 'condensed') {
                toggleSection(r.activity);
              }
            },
            style: {
              cursor: r.kind === 'section' && r.expandable ? 'pointer' : 'default',
              ...(r.kind === 'section'
                ? {
                    background: SECTION_BG[r.activity],
                    fontWeight: 600,
                    borderLeft: `3px solid ${SECTION_BORDER[r.activity]}`,
                  }
                : {}),
            },
          })}
          locale={{
            emptyText: (
              <Empty
                description={
                  <div style={{ maxWidth: 360, margin: '0 auto', textAlign: 'left' }}>
                    <div style={{ fontWeight: 600, marginBottom: 6 }}>No Cash Flow Activity</div>
                    <div style={{ color: '#595959', fontSize: 13, marginBottom: 8 }}>
                      There are no cash movements for the selected period.
                    </div>
                    <ul style={{ margin: 0, paddingLeft: 18, color: '#595959', fontSize: 13 }}>
                      <li>Change the date range</li>
                      <li>Remove filters</li>
                      <li>Select another Cash / Bank ledger</li>
                      <li>Check cash and bank ledger mapping</li>
                    </ul>
                  </div>
                }
              >
                {activeFilterCount > 0 && (
                  <Button size="small" onClick={handleClearFilters} style={{ marginTop: 8 }}>
                    Clear filters
                  </Button>
                )}
              </Empty>
            ),
          }}
          scroll={printing ? { x: scrollX } : { x: scrollX, y: 'calc(100vh - 420px)' }}
          summary={isEmpty || isError ? undefined : renderSummary}
        />
      </div>

      {/* ═══════════════ RECONCILIATION FOOTER ═══════════════ */}
      {!isLoading && !isError && data && !isEmpty && (
        <div className="flex-shrink-0 print:hidden border-t" style={{ padding: '8px 12px' }}>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '12px 24px',
              alignItems: 'center',
              fontSize: 13,
            }}
          >
            <div>
              <Text type="secondary">Statement Closing</Text>{' '}
              <b className="tabular-nums">
                {fmtNet(closingCashBalance)}
              </b>
            </div>
            <div>
              <Text type="secondary">Ledger Closing</Text>{' '}
              <b className="tabular-nums">
                {fmtNet(data.ledgerClosingBalance)}
              </b>
            </div>
            <div>
              <Text type="secondary">Difference</Text>{' '}
              <b
                className="tabular-nums"
                style={{ color: isBalanced ? '#237804' : '#cf1322' }}
              >
                {fmtNet(difference)}
              </b>
            </div>
            <Tag
              color={isBalanced ? 'success' : 'error'}
              icon={isBalanced ? <CheckCircleOutlined /> : <ExclamationCircleOutlined />}
              style={{ margin: 0 }}
            >
              {isBalanced ? 'RECONCILED' : 'DIFFERENCE'}
            </Tag>
            <div style={{ marginLeft: 'auto' }}>
              <Button size="small" type="link" onClick={() => setReconOpen(true)}>
                View Ledgers
              </Button>
              <Button size="small" type="link" onClick={() => setInfoOpen(true)}>
                How calculated?
              </Button>
            </div>
          </div>
        </div>
      )}

      <FormulaModal
        open={infoOpen}
        onClose={() => setInfoOpen(false)}
        fromDate={filters.fromDate}
        toDate={filters.toDate}
        data={data}
      />
      <ReconModal open={reconOpen} onClose={() => setReconOpen(false)} data={data} />
    </div>
  );
};

export default CashFlowStatement;