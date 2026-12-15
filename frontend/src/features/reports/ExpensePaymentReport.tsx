import { DateRangeFilter } from '../../components/common/DateRangeFilter';
// frontend/src/features/expense-reports/ExpensePaymentReport.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '@/lib/api';
import {
  Button, DatePicker, Descriptions, Drawer, Input, InputNumber, Select, Space,
  Table, Tag, Timeline, Tooltip, Typography, message,
} from 'antd';
import { ClearOutlined, DownloadOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import type { SorterResult } from 'antd/es/table/interface';
import dayjs, { Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';

const { Text } = Typography;
const { RangePicker } = DatePicker;
const API = '/expense-reports/payments';

type PayStatus = 'PAID' | 'CASH_PAID' | 'PENDING' | 'PARTIAL' | 'REJECTED';
type ApprStatus = 'APPROVED' | 'PENDING' | 'NOT_POSTED';
type Mode = 'CASH' | 'BANK' | 'OTHER';

interface Row {
  source: string; sourceLabel: string; sourceId: number; txnDate: string | null;
  voucherNo: string; voucherType: string; expenseCategory: string; expenseLedger: string;
  payeeType: string; payeeName: string; department: string; currency: string; originalAmount: number;
  grossAmount: number; taxAmount: number; netAmount: number; paymentMode: Mode; rawPaymentMode: string;
  cashOut: number; bankOut: number; otherOut: number; cashBankAccount: string;
  approvalStatus: ApprStatus; paymentStatus: PayStatus; createdBy: string; approvedBy: string;
  reference: string; journalEntryId: number | null;
}

interface Summary {
  paymentCount: number; grossAmount: number; taxAmount: number; netAmount: number;
  cashOut: number; bankOut: number; otherOut: number; totalOut: number;
  paidCount: number; paidAmount: number; pendingCount: number; pendingAmount: number;
  unapprovedCount: number;
  bySource: Array<{ source: string; label: string; count: number; amount: number }>;
}

interface Opt { id: number | string; name: string }
interface Filters { sources: Opt[]; payeeTypes: string[]; createdBy: Opt[] }

interface Q {
  range: [string, string] | null; sources: string[]; payeeType?: string; paymentMode?: string;
  paymentStatus?: string; approvalStatus?: string; createdBy?: number; minAmount?: number; search: string;
}

const todayRange = (): [string, string] => {
  const today = todayYmd();
  return [today, today];
};
const initialQ = (): Q => ({ range: todayRange(), sources: [], search: '' });

// ── formatting ───────────────────────────────────────────────────────────────
const fmt = (v: number) =>
  formatCurrencyFromMaster(Number(v || 0));
const money = (v: number) => (Math.abs(v) < 0.005 ? <span style={{ color: '#d9d9d9' }}>—</span> : fmt(v));
const formatDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : v || '—');
const pretty = (v?: string) => (v ? v.replace(/_/g, ' ') : '—');

const PAY_META: Record<PayStatus, { color: string; label: string }> = {
  PAID: { color: 'success', label: 'Paid' },
  CASH_PAID: { color: 'processing', label: 'Cash Paid' },
  PENDING: { color: 'warning', label: 'Pending' },
  PARTIAL: { color: 'orange', label: 'Partial' },
  REJECTED: { color: 'error', label: 'Rejected' },
};
const APPR_META: Record<ApprStatus, { color: string; label: string }> = {
  APPROVED: { color: 'success', label: 'Approved' },
  PENDING: { color: 'warning', label: 'Pending' },
  NOT_POSTED: { color: 'default', label: 'Not Posted' },
};
const MODE_COLOR: Record<Mode, string> = { CASH: 'green', BANK: 'blue', OTHER: 'purple' };
const SOURCE_COLORS = ['#1677ff', '#52c41a', '#fa8c16', '#722ed1', '#eb2f96', '#13c2c2'];

const SORT_KEYS: Record<string, string> = { txnDate: 'DATE', grossAmount: 'AMOUNT', voucherNo: 'VOUCHER' };
const DEFAULT_SORT = { by: 'DATE', order: 'desc' as 'asc' | 'desc' };

function toParams(q: Q) {
  const p: Record<string, any> = {};
  if (q.range) { p.fromDate = q.range[0]; p.toDate = q.range[1]; }
  if (q.sources.length) p.sources = q.sources.join(',');
  (['payeeType', 'paymentMode', 'paymentStatus', 'approvalStatus', 'createdBy', 'minAmount'] as const).forEach((k) => {
    if (q[k] !== undefined && q[k] !== null && q[k] !== '') p[k] = q[k];
  });
  if (q.search.trim()) p.search = q.search.trim();
  return p;
}

// ── building blocks ──────────────────────────────────────────────────────────
const Kpi: React.FC<{ label: string; value: string; sub?: string; color?: string; accent?: string }> =
  ({ label, value, sub, color, accent }) => (
    <div className="bg-white border rounded"
      style={{ padding: '4px 10px', minWidth: 125, flex: '1 1 125px', borderLeft: `3px solid ${accent || '#d9d9d9'}` }}>
      <Text type="secondary" style={{ fontSize: 10, textTransform: 'uppercase', lineHeight: 1.2, display: 'block' }}>{label}</Text>
      <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 600, color, lineHeight: 1.3 }}>{value}</div>
      {sub && <Text type="secondary" style={{ fontSize: 10, lineHeight: 1.1 }}>{sub}</Text>}
    </div>
  );

/** Clickable stacked bar: where the money went, by payment source. */
const SourceBar: React.FC<{ s: Summary; active: string[]; onPick: (v: string[]) => void }> = ({ s, active, onPick }) => {
  const total = s.bySource.reduce((a, x) => a + x.amount, 0);
  const toggle = (key: string) => onPick(active.includes(key) ? active.filter((k) => k !== key) : [...active, key]);
  const dim = (key: string) => (active.length === 0 || active.includes(key) ? 1 : 0.35);
  return (
    <div className="bg-white border rounded" style={{ padding: '5px 10px', flex: '2 1 380px', minWidth: 320 }}>
      <div className="flex items-center justify-between">
        <Text type="secondary" style={{ fontSize: 10, textTransform: 'uppercase' }}>Spend by source</Text>
        <Text className="tabular-nums" style={{ fontSize: 11 }}><b>{fmt(total)}</b></Text>
      </div>
      <div className="flex" style={{ height: 14, borderRadius: 3, overflow: 'hidden', background: '#f0f0f0', margin: '3px 0' }}>
        {s.bySource.map((x, i) => x.amount > 0 && (
          <Tooltip key={x.source} title={`${x.label}: ${fmt(x.amount)} (${x.count})`}>
            <div onClick={() => toggle(x.source)} style={{
              width: `${(x.amount / (total || 1)) * 100}%`, background: SOURCE_COLORS[i % SOURCE_COLORS.length],
              cursor: 'pointer', opacity: dim(x.source), transition: 'opacity .15s',
            }} />
          </Tooltip>
        ))}
      </div>
      <div className="flex flex-wrap" style={{ gap: '0 12px' }}>
        {s.bySource.map((x, i) => (
          <span key={x.source} onClick={() => toggle(x.source)} style={{ fontSize: 10.5, cursor: 'pointer', opacity: dim(x.source) }}>
            <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 2, marginRight: 3,
              background: SOURCE_COLORS[i % SOURCE_COLORS.length] }} />
            {x.label} <b className="tabular-nums">{fmt(x.amount)}</b>
          </span>
        ))}
      </div>
    </div>
  );
};

// ── page ─────────────────────────────────────────────────────────────────────
export const ExpensePaymentReport: React.FC = () => {
  const [q, setQ] = useState<Q>(initialQ);
  const [applied, setApplied] = useState<Q>(initialQ);
  const [searchRaw, setSearchRaw] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [filters, setFilters] = useState<Filters | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [total, setTotal] = useState(0);
  const [sort, setSort] = useState(DEFAULT_SORT);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [track, setTrack] = useState<any>(null);
  const [trackLoading, setTrackLoading] = useState(false);

  useEffect(() => {
    api.get(`${API}/filters`).then((r) => setFilters(r.data.data))
      .catch(() => message.error('Failed to load filter options'));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api.get(API, {
        params: { ...toParams(applied), sortBy: sort.by, sortOrder: sort.order, page, limit },
      });
      setRows(r.data.data); setSummary(r.data.summary); setTotal(r.data.pagination.total);
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Failed to load expense / payment report');
    } finally { setLoading(false); }
  }, [applied, sort, page, limit]);

  useEffect(() => { load(); }, [load]);

  const set = <K extends keyof Q>(k: K, v: Q[K]) => {
    setQ((p) => ({ ...p, [k]: v }));
    setPage(1);
    setApplied((p) => ({ ...p, [k]: v }));
  };

  const onSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value; setSearchRaw(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => set('search', v), 350);
  };

  const clear = () => {
    const fresh = initialQ();
    setQ(fresh); setApplied(fresh); setSearchRaw(''); setPage(1); setSort(DEFAULT_SORT);
  };

  // the default month range is not counted as an "active" filter
  const activeCount = useMemo(() => {
    let n = 0;
    (Object.entries(q) as [keyof Q, any][]).forEach(([k, v]) => {
      if (k === 'range') { if (!v || v[0] !== todayRange()[0] || v[1] !== todayRange()[1]) n += 1; return; }
      if (Array.isArray(v) ? v.length : !!v) n += 1;
    });
    return n;
  }, [q]);

  const rangeVal = (r: [string, string] | null): [Dayjs, Dayjs] | null => (r ? [dayjs(r[0]), dayjs(r[1])] : null);

  // ── export (paged) ──
  const doExport = async () => {
    setExporting(true);
    try {
      const size = 500;
      const base = { ...toParams(applied), sortBy: sort.by, sortOrder: sort.order };
      const first = await api.get(API, { params: { ...base, page: 1, limit: size } });
      const count = Math.min(Number(first.data.pagination?.total ?? 0), 10000);
      const data: Row[] = [...(first.data.data ?? [])];
      for (let p = 2; p <= Math.ceil(count / size); p += 1) {
        const r = await api.get(API, { params: { ...base, page: p, limit: size } });
        data.push(...(r.data.data ?? []));
      }
      const sheet = data.slice(0, count).map((r) => ({
        'Transaction Date': formatDate(r.txnDate),
        'Voucher Number': r.voucherNo,
        'Voucher Type': pretty(r.voucherType),
        'Source': r.sourceLabel,
        'Expense Category': r.expenseCategory,
        'Expense Ledger': r.expenseLedger,
        'Payee Type': r.payeeType,
        'Payee Name': r.payeeName,
        'Department': r.department,
        'Currency': r.currency,
        'Original Amount': r.originalAmount,
        'Gross Amount': r.grossAmount,
        'Tax': r.taxAmount,
        'Net Amount': r.netAmount,
        'Payment Mode': r.paymentMode,
        'Cash Out': r.cashOut,
        'Bank Out': r.bankOut,
        'Other Payment Out': r.otherOut,
        'Cash / Bank Account': r.cashBankAccount,
        'Approval Status': APPR_META[r.approvalStatus]?.label ?? r.approvalStatus,
        'Payment Status': PAY_META[r.paymentStatus]?.label ?? r.paymentStatus,
        'Created By': r.createdBy,
        'Approved By': r.approvedBy,
        'Reference Invoice / Voucher': r.reference,
      }));
      const ws = XLSX.utils.json_to_sheet(sheet);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Expense Payments');
      XLSX.writeFile(wb, `expense-payment-report_${todayYmd()}.xlsx`);
    } catch { message.error('Export failed'); } finally { setExporting(false); }
  };

  const openTrack = async (r: Row) => {
    setTrack({ loading: true }); setTrackLoading(true);
    try { setTrack((await api.get(`${API}/${r.source}/${r.sourceId}/track`)).data.data); }
    catch { message.error('Failed to load payment tracking'); setTrack(null); }
    finally { setTrackLoading(false); }
  };

  const sortOrder = (key: string) =>
    sort.by === key ? (sort.order === 'asc' ? 'ascend' as const : 'descend' as const) : null;

  const columns: ColumnsType<Row> = [
    { title: '#', width: 45, fixed: 'left', render: (_: unknown, __: Row, i: number) => (page - 1) * limit + i + 1 },
    { title: 'Date', dataIndex: 'txnDate', width: 95, fixed: 'left', render: formatDate, sorter: true, sortOrder: sortOrder('DATE') },
    {
      title: 'Voucher No', dataIndex: 'voucherNo', width: 150, fixed: 'left', sorter: true, sortOrder: sortOrder('VOUCHER'),
      render: (v: string, r) => <a onClick={() => openTrack(r)}>{v || '—'}</a>,
    },
    { title: 'Voucher Type', dataIndex: 'voucherType', width: 125, render: pretty },
    { title: 'Source', dataIndex: 'sourceLabel', width: 120, ellipsis: true },
    { title: 'Expense Category', dataIndex: 'expenseCategory', width: 150, ellipsis: true },
    { title: 'Expense Ledger', dataIndex: 'expenseLedger', width: 190, ellipsis: true },
    { title: 'Payee Type', dataIndex: 'payeeType', width: 120, ellipsis: true },
    { title: 'Payee', dataIndex: 'payeeName', width: 190, ellipsis: true },
    { title: 'Department', dataIndex: 'department', width: 110, ellipsis: true, render: (v: string) => v || '—' },
    { title: 'Cur.', dataIndex: 'currency', width: 55 },
    {
      title: <Tooltip title="Amount in local currency (paid / booked)">Gross</Tooltip>, dataIndex: 'grossAmount',
      width: 115, align: 'right', render: money, sorter: true, sortOrder: sortOrder('AMOUNT'),
    },
    { title: 'Tax', dataIndex: 'taxAmount', width: 95, align: 'right', render: money },
    { title: 'Net', dataIndex: 'netAmount', width: 115, align: 'right', render: (v: number) => <b>{fmt(v)}</b> },
    {
      title: 'Mode', dataIndex: 'paymentMode', width: 80,
      render: (m: Mode, r) => <Tooltip title={r.rawPaymentMode}><Tag style={{ margin: 0 }} color={MODE_COLOR[m]}>{m}</Tag></Tooltip>,
    },
    { title: 'Cash Out', dataIndex: 'cashOut', width: 110, align: 'right', render: (v: number) => <span style={{ color: v ? '#237804' : undefined }}>{money(v)}</span> },
    { title: 'Bank Out', dataIndex: 'bankOut', width: 110, align: 'right', render: (v: number) => <span style={{ color: v ? '#0958d9' : undefined }}>{money(v)}</span> },
    { title: 'Other Out', dataIndex: 'otherOut', width: 100, align: 'right', render: (v: number) => <span style={{ color: v ? '#531dab' : undefined }}>{money(v)}</span> },
    { title: 'Cash / Bank Account', dataIndex: 'cashBankAccount', width: 190, ellipsis: true },
    {
      title: 'Approval', dataIndex: 'approvalStatus', width: 100,
      render: (s: ApprStatus) => <Tag style={{ margin: 0 }} color={APPR_META[s].color}>{APPR_META[s].label}</Tag>,
    },
    {
      title: 'Payment', dataIndex: 'paymentStatus', width: 105,
      render: (s: PayStatus) => <Tag style={{ margin: 0 }} color={PAY_META[s].color}>{PAY_META[s].label}</Tag>,
    },
    { title: 'Created By', dataIndex: 'createdBy', width: 130, ellipsis: true },
    { title: 'Approved By', dataIndex: 'approvedBy', width: 130, ellipsis: true },
    { title: 'Reference', dataIndex: 'reference', width: 150, ellipsis: true },
  ];

  const onTableChange = (
    p: TablePaginationConfig, _f: unknown,
    sorter: SorterResult<Row> | SorterResult<Row>[], extra: { action: string },
  ) => {
    if (extra.action === 'sort') {
      const s = Array.isArray(sorter) ? sorter[0] : sorter;
      const key = SORT_KEYS[String(s?.field)];
      if (s?.order && key) setSort({ by: key, order: s.order === 'ascend' ? 'asc' : 'desc' });
      else setSort(DEFAULT_SORT);
      setPage(1);
    } else { setPage(p.current || 1); setLimit(p.pageSize || 50); }
  };

  const opts = (l: Opt[] = []) => l.map((o) => ({ value: o.id, label: o.name }));
  const s = summary;
  const p = track?.payment as Row | undefined;

  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      {/* Header + filters */}
      <div className="flex-shrink-0 border-b" style={{ padding: '6px 10px' }}>
        <div className="flex items-center gap-2 mb-1.5">
          <Text strong style={{ fontSize: 14 }}>Expense / Payment Report</Text>
          <div style={{ flex: 1 }} />
          <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>Refresh</Button>
          <Button size="small" type="primary" icon={<DownloadOutlined />} onClick={doExport}
            loading={exporting} disabled={!rows.length}>Export XLSX</Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <DateRangeFilter size="small" style={{ width: 225 }} format="DD/MM/YYYY" placeholder={['From date', 'To date']}
            value={rangeVal(q.range)}
            onChange={(d) => set('range', d && d[0] && d[1] ? [d[0].format('YYYY-MM-DD'), d[1].format('YYYY-MM-DD')] : null)} />
          <Select size="small" mode="multiple" maxTagCount={1} allowClear placeholder="Source" style={{ width: 160 }}
            value={q.sources} onChange={(v) => set('sources', v)}
            options={opts(filters?.sources)} optionFilterProp="label" />
          <Select size="small" allowClear placeholder="Payee type" style={{ width: 135 }}
            value={q.payeeType} onChange={(v) => set('payeeType', v)}
            options={(filters?.payeeTypes ?? []).map((v) => ({ value: v, label: v }))} />
          <Select size="small" allowClear placeholder="Mode" style={{ width: 95 }}
            value={q.paymentMode} onChange={(v) => set('paymentMode', v)}
            options={[{ value: 'CASH', label: 'Cash' }, { value: 'BANK', label: 'Bank' }, { value: 'OTHER', label: 'Other' }]} />
          <Select size="small" allowClear placeholder="Payment status" style={{ width: 130 }}
            value={q.paymentStatus} onChange={(v) => set('paymentStatus', v)}
            options={(Object.keys(PAY_META) as PayStatus[]).map((k) => ({ value: k, label: PAY_META[k].label }))} />
          <Select size="small" allowClear placeholder="Approval" style={{ width: 115 }}
            value={q.approvalStatus} onChange={(v) => set('approvalStatus', v)}
            options={(Object.keys(APPR_META) as ApprStatus[]).map((k) => ({ value: k, label: APPR_META[k].label }))} />
          <Select size="small" allowClear showSearch placeholder="Created by" style={{ width: 130 }}
            value={q.createdBy} onChange={(v) => set('createdBy', v)}
            options={opts(filters?.createdBy)} optionFilterProp="label" />
          <InputNumber size="small" min={0} placeholder="Min amount" style={{ width: 115 }}
            value={q.minAmount} onChange={(v) => set('minAmount', v ?? undefined)} />
          <Input size="small" allowClear placeholder="Voucher / reference / payee" style={{ width: 190 }}
            prefix={<SearchOutlined />} value={searchRaw} onChange={onSearch}
            onClear={() => { setSearchRaw(''); set('search', ''); }} />
          {activeCount > 0 && (
            <Button size="small" type="link" style={{ padding: '0 4px' }} icon={<ClearOutlined />} onClick={clear}>
              Clear ({activeCount})
            </Button>
          )}
        </div>
      </div>

      {/* Insight strip */}
      {s && (
        <div className="flex-shrink-0 border-b flex flex-wrap gap-1.5" style={{ padding: '6px 10px', background: '#fafafa' }}>
          <SourceBar s={s} active={q.sources} onPick={(v) => set('sources', v)} />
          <Kpi label="Payments" value={String(s.paymentCount)} accent="#1677ff"
            sub={s.unapprovedCount ? `${s.unapprovedCount} not approved` : 'all approved'} />
          <Kpi label="Gross" value={fmt(s.grossAmount)} accent="#13c2c2" sub={`Tax ${fmt(s.taxAmount)}`} />
          <Kpi label="Net" value={fmt(s.netAmount)} accent="#2f54eb" />
          <Kpi label="Cash Out" value={fmt(s.cashOut)} color="#237804" accent="#52c41a" />
          <Kpi label="Bank Out" value={fmt(s.bankOut)} color="#0958d9" accent="#1677ff" />
          <Kpi label="Other Out" value={fmt(s.otherOut)} color="#531dab" accent="#722ed1" />
          <Kpi label="Paid" value={fmt(s.paidAmount)} color="#237804" accent="#52c41a" sub={`${s.paidCount} vouchers`} />
          <Kpi label="Pending" value={fmt(s.pendingAmount)} color="#d46b08" accent="#fa8c16" sub={`${s.pendingCount} vouchers`} />
        </div>
      )}

      <div className="flex-shrink-0 border-b flex items-center" style={{ padding: '3px 10px' }}>
        <Text type="secondary" style={{ fontSize: 11 }}>
          Gross = amount paid/booked (local currency) · Net = Gross − input tax on the expense voucher ·
          Out columns count only money that has actually left (paid, or handed over in cash)
        </Text>
      </div>

      {/* Table */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <Table<Row>
          size="small" bordered sticky loading={loading} rowKey={(r) => `${r.source}-${r.sourceId}-${r.paymentMode}`}
          columns={columns} dataSource={rows} onChange={onTableChange as any}
          scroll={{ x: 3050, y: 'calc(100vh - 335px)' }}
          pagination={{
            current: page, pageSize: limit, total, size: 'small', showSizeChanger: true,
            pageSizeOptions: ['25', '50', '100', '200'],
            showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
          }}
          summary={() => s ? (
            <Table.Summary fixed>
              <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
                <Table.Summary.Cell index={0} colSpan={11}>Total (all filtered payments)</Table.Summary.Cell>
                <Table.Summary.Cell index={11} align="right">{fmt(s.grossAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={12} align="right">{fmt(s.taxAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={13} align="right">{fmt(s.netAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={14} />
                <Table.Summary.Cell index={15} align="right">{fmt(s.cashOut)}</Table.Summary.Cell>
                <Table.Summary.Cell index={16} align="right">{fmt(s.bankOut)}</Table.Summary.Cell>
                <Table.Summary.Cell index={17} align="right">{fmt(s.otherOut)}</Table.Summary.Cell>
                <Table.Summary.Cell index={18} colSpan={6} />
              </Table.Summary.Row>
            </Table.Summary>
          ) : null}
        />
      </div>

      {/* Tracking drawer */}
      <Drawer open={!!track} onClose={() => setTrack(null)} width={560} loading={trackLoading}
        title={p ? `Track — ${p.voucherNo || p.reference}` : 'Track'}>
        {p && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="Payee" span={2}>{p.payeeName} <Text type="secondary">({p.payeeType})</Text></Descriptions.Item>
              <Descriptions.Item label="Source">{p.sourceLabel}</Descriptions.Item>
              <Descriptions.Item label="Reference">{p.reference || '—'}</Descriptions.Item>
              <Descriptions.Item label="Gross">{p.currency} {fmt(p.grossAmount)}</Descriptions.Item>
              <Descriptions.Item label="Tax / Net">{fmt(p.taxAmount)} / {fmt(p.netAmount)}</Descriptions.Item>
              <Descriptions.Item label="Mode"><Tag color={MODE_COLOR[p.paymentMode]}>{p.paymentMode}</Tag> {p.rawPaymentMode}</Descriptions.Item>
              <Descriptions.Item label="Payment">
                <Tag color={PAY_META[p.paymentStatus].color}>{PAY_META[p.paymentStatus].label}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Expense Ledger" span={2}>{p.expenseLedger || '—'}</Descriptions.Item>
              <Descriptions.Item label="Cash / Bank" span={2}>{p.cashBankAccount || '—'}</Descriptions.Item>
            </Descriptions>

            <Timeline items={track.timeline.map((e: any) => ({
              color: e.step === 'GL_POSTED' ? 'green' : e.step === 'EXPENSE_BOOKED' ? 'purple' : 'blue',
              children: (
                <>
                  <b>{pretty(e.step)}</b> <Text type="secondary">{formatDate(e.at)}</Text>
                  <div>{e.detail}</div>
                  {e.by && <Text type="secondary">by {e.by}</Text>}
                </>
              ),
            }))} />

            {([['Expense booking', track.bookingLines], ['Payment posting', track.paymentLines]] as const).map(([title, lines]) =>
              lines.length > 0 && (
                <Table key={title} size="small" bordered pagination={false} rowKey={(_, i) => String(i)}
                  dataSource={lines} title={() => <b>{title}</b>}
                  columns={[
                    { title: 'Account', render: (_: unknown, l: any) => `${l.accountCode} - ${l.accountName}` },
                    { title: 'Debit', dataIndex: 'debit', align: 'right', width: 100, render: (v: number) => money(Number(v)) },
                    { title: 'Credit', dataIndex: 'credit', align: 'right', width: 100, render: (v: number) => money(Number(v)) },
                  ]} />
              ))}
          </Space>
        )}
      </Drawer>
    </div>
  );
};

export default ExpensePaymentReport;