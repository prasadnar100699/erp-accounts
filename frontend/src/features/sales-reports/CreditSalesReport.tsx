import { DateRangeFilter } from '../../components/common/DateRangeFilter';
// frontend/src/features/sales-reports/CreditSalesReport.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { todayYmd } from '@/lib/dateFormat';
import api from '@/lib/api';
import {
  Button, DatePicker, Descriptions, Drawer, Input, InputNumber, Progress, Segmented, Select,
  Space, Table, Tag, Timeline, Tooltip, Typography, message,
} from 'antd';
import {
  ClearOutlined, DownloadOutlined, ReloadOutlined, SearchOutlined, WarningOutlined, FilePdfOutlined,
} from '@ant-design/icons';
import { useSalesDocumentPrint } from '@/components/common/pdf/useSalesDocumentPrint';
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import type { SorterResult } from 'antd/es/table/interface';
import dayjs, { Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;
const { RangePicker } = DatePicker;
const API = '/sales-reports/credit';

type Aging = 'not_due' | '0-30' | '31-60' | '61-90' | '90+' | 'SETTLED' | 'NA';
type PayStatus = 'PAID' | 'PARTIAL' | 'UNPAID' | 'NOT_APPROVED';
type LimitStatus = 'WITHIN_LIMIT' | 'NEAR_LIMIT' | 'EXCEEDED' | 'NO_LIMIT';

interface Row {
  invoiceId: number; invoiceNo: string; paymentMode: string; invoiceDate: string;
  customerCode: string; customerName: string; customerCategory: string;
  department: string; currency: string; paymentTerms: string; dueDate: string;
  grossAmount: number; discountAmount: number; taxAmount: number; netAmount: number; totalAmount: number;
  previousOutstanding: number; collectedAmount: number; creditNoteAmount: number; outstandingAmount: number;
  daysOverdue: number; agingCategory: Aging;
  creditLimit: number; customerOutstanding: number; creditUtilisation: number | null;
  creditLimitStatus: LimitStatus;
  obrStatus: string; paymentStatus: PayStatus; approvalStatus: string;
  createdBy: string; approvedBy: string;
}

interface Summary {
  invoiceCount: number; customerCount: number; grossAmount: number; discountAmount: number;
  taxAmount: number; netAmount: number; totalAmount: number; collectedAmount: number; creditNoteAmount: number;
  outstandingAmount: number; overdueAmount: number; overdueCount: number; collectionRate: number;
  overLimitCustomers: number;
  aging: { notDue: number; d1_30: number; d31_60: number; d61_90: number; d90Plus: number };
}

interface Opt { id: number; name: string }
interface Filters {
  departments: Opt[]; clients: Opt[]; customerCategories: string[];
  approvalStatuses: string[]; obrStatuses: string[]; createdBy: Opt[]; approvedBy: Opt[];
}

interface Q {
  departmentIds: number[]; clientIds: number[];
  customerCategory?: string; approvalStatus: string;
  paymentStatus?: string; creditLimitStatus?: string; agingBucket: string;
  obrStatus?: string; createdBy?: number; approvedBy?: number;
  minOutstanding?: number; search: string;
  invRange: [string, string] | null; asOfDate: string | null;
}

const createDefaultQ = (): Q => {
  const today = todayYmd();
  return {
    departmentIds: [],
    clientIds: [],
    approvalStatus: 'APPROVED',
    agingBucket: 'ALL',
    search: '',
    invRange: [today, today],
    asOfDate: today,
  };
};

// ── formatting ───────────────────────────────────────────────────────────────
const fmt = (v: number, currencyCode?: string) =>
  formatCurrency(v, { currencyCode });
const money = (v: number, currencyCode?: string) =>
  Math.abs(v) < 0.005 ? <span style={{ color: '#d9d9d9' }}>—</span> : fmt(v, currencyCode);
const formatDate = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format('DD MM YYYY') : v || '—';

// ── visual language ──────────────────────────────────────────────────────────
const AGING_META: Record<Aging, { color: string; label: string }> = {
  not_due: { color: '#52c41a', label: 'Not Due' },
  '0-30': { color: '#faad14', label: '1–30' },
  '31-60': { color: '#fa8c16', label: '31–60' },
  '61-90': { color: '#f5222d', label: '61–90' },
  '90+': { color: '#a8071a', label: '90+' },
  SETTLED: { color: '#bfbfbf', label: 'Settled' },
  NA: { color: '#d9d9d9', label: 'N/A' },
};

const PAY_META: Record<PayStatus, { color: string; label: string }> = {
  PAID: { color: 'success', label: 'Paid' },
  PARTIAL: { color: 'processing', label: 'Partial' },
  UNPAID: { color: 'warning', label: 'Unpaid' },
  NOT_APPROVED: { color: 'default', label: 'Not Approved' },
};

const LIMIT_META: Record<LimitStatus, { color: string; label: string }> = {
  WITHIN_LIMIT: { color: 'success', label: 'Within' },
  NEAR_LIMIT: { color: 'orange', label: 'Near Limit' },
  EXCEEDED: { color: 'error', label: 'Exceeded' },
  NO_LIMIT: { color: 'default', label: 'No Limit' },
};

const AGING_QUICK = [
  { label: 'All', value: 'ALL' },
  { label: 'Overdue', value: 'OVERDUE' },
  { label: 'Not Due', value: 'NOT_DUE' },
  { label: '1–30', value: 'D1_30' },
  { label: '31–60', value: 'D31_60' },
  { label: '61–90', value: 'D61_90' },
  { label: '90+', value: 'D90_PLUS' },
  { label: 'Settled', value: 'SETTLED' },
];

const DEFAULT_SORT = { by: 'INVOICE_DATE', order: 'desc' as 'asc' | 'desc' };
const SORT_KEYS: Record<string, string> = {
  invoiceDate: 'INVOICE_DATE', dueDate: 'DUE_DATE', netAmount: 'NET',
  outstandingAmount: 'OUTSTANDING', daysOverdue: 'DAYS_OVERDUE', customerName: 'CUSTOMER',
};

function toParams(q: Q) {
  const p: Record<string, any> = { approvalStatus: q.approvalStatus };
  if (q.departmentIds.length) p.departmentIds = q.departmentIds.join(',');
  if (q.clientIds.length) p.clientIds = q.clientIds.join(',');
  (['customerCategory', 'paymentStatus', 'creditLimitStatus', 'obrStatus', 'createdBy', 'approvedBy', 'minOutstanding'] as const)
    .forEach((k) => { if (q[k] !== undefined && q[k] !== null && q[k] !== '') p[k] = q[k]; });
  if (q.agingBucket !== 'ALL') p.agingBucket = q.agingBucket;
  if (q.search.trim()) p.search = q.search.trim();
  if (q.invRange) { p.fromDate = q.invRange[0]; p.toDate = q.invRange[1]; }
  if (q.asOfDate) p.asOfDate = q.asOfDate;
  return p;
}

// ── small building blocks ────────────────────────────────────────────────────
const Kpi: React.FC<{ label: string; value: string; sub?: string; color?: string; accent?: string }> =
  ({ label, value, sub, color, accent }) => (
    <div className="bg-white border rounded"
      style={{ padding: '4px 10px', minWidth: 130, flex: '1 1 130px', borderLeft: `3px solid ${accent || '#d9d9d9'}` }}>
      <Text type="secondary" style={{ fontSize: 10, textTransform: 'uppercase', lineHeight: 1.2, display: 'block' }}>{label}</Text>
      <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 600, color, lineHeight: 1.3 }}>{value}</div>
      {sub && <Text type="secondary" style={{ fontSize: 10, lineHeight: 1.1 }}>{sub}</Text>}
    </div>
  );

/** Clickable stacked bar: where the receivable money sits by age. */
const AgingBar: React.FC<{ s: Summary; active: string; onPick: (v: string) => void }> = ({ s, active, onPick }) => {
  const segs = [
    { key: 'NOT_DUE', label: 'Not Due', amt: s.aging.notDue, color: AGING_META.not_due.color },
    { key: 'D1_30', label: '1–30', amt: s.aging.d1_30, color: AGING_META['0-30'].color },
    { key: 'D31_60', label: '31–60', amt: s.aging.d31_60, color: AGING_META['31-60'].color },
    { key: 'D61_90', label: '61–90', amt: s.aging.d61_90, color: AGING_META['61-90'].color },
    { key: 'D90_PLUS', label: '90+', amt: s.aging.d90Plus, color: AGING_META['90+'].color },
  ];
  const total = segs.reduce((a, x) => a + x.amt, 0);
  return (
    <div className="bg-white border rounded" style={{ padding: '5px 10px', flex: '2 1 380px', minWidth: 320 }}>
      <div className="flex items-center justify-between">
        <Text type="secondary" style={{ fontSize: 10, textTransform: 'uppercase' }}>Receivables by age</Text>
        <Text className="tabular-nums" style={{ fontSize: 11 }}>
          <b>{fmt(total)}</b>{' '}
          {s.overdueAmount > 0 && total > 0 && (
            <span style={{ color: '#cf1322' }}>· {Math.round((s.overdueAmount / total) * 100)}% overdue</span>
          )}
        </Text>
      </div>
      <div className="flex" style={{ height: 14, borderRadius: 3, overflow: 'hidden', background: '#f0f0f0', margin: '3px 0' }}>
        {segs.map((x) => x.amt > 0 && (
          <Tooltip key={x.key} title={`${x.label}: ${fmt(x.amt)}`}>
            <div onClick={() => onPick(active === x.key ? 'ALL' : x.key)}
              style={{
                width: `${(x.amt / (total || 1)) * 100}%`, background: x.color, cursor: 'pointer',
                opacity: active === 'ALL' || active === x.key ? 1 : 0.35, transition: 'opacity .15s',
              }} />
          </Tooltip>
        ))}
      </div>
      <div className="flex flex-wrap" style={{ gap: '0 12px' }}>
        {segs.map((x) => (
          <span key={x.key} onClick={() => onPick(active === x.key ? 'ALL' : x.key)}
            style={{ fontSize: 10.5, cursor: 'pointer', opacity: active === 'ALL' || active === x.key ? 1 : 0.5 }}>
            <span style={{ display: 'inline-block', width: 7, height: 7, borderRadius: 2, background: x.color, marginRight: 3 }} />
            {x.label} <b className="tabular-nums">{fmt(x.amt)}</b>
          </span>
        ))}
      </div>
    </div>
  );
};

// ── page ─────────────────────────────────────────────────────────────────────
export const CreditSalesReport: React.FC = () => {
  const { print: printSalesInvoice, printingId } = useSalesDocumentPrint();
  const [q, setQ] = useState<Q>(createDefaultQ);
  const [applied, setApplied] = useState<Q>(createDefaultQ);
  const [searchRaw, setSearchRaw] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [filters, setFilters] = useState<Filters | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [asOf, setAsOf] = useState('');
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
      setRows(r.data.data); setSummary(r.data.summary);
      setTotal(r.data.pagination.total); setAsOf(r.data.asOfDate);
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Failed to load credit sales report');
    } finally { setLoading(false); }
  }, [applied, sort, page, limit]);

  useEffect(() => { load(); }, [load]);

  const set = <K extends keyof Q>(k: K, v: Q[K]) => {
    setQ((p) => ({ ...p, [k]: v }));
    setPage(1);
    setApplied((p) => ({ ...p, [k]: v }));
  };

  const pickAging = (bucket: string) => {
    const today = todayYmd();
    const isDefaultToday =
      Array.isArray(q.invRange) && q.invRange[0] === today && q.invRange[1] === today;

    setQ((p) => ({
      ...p,
      agingBucket: bucket,
      invRange: bucket !== 'ALL' && isDefaultToday ? null : p.invRange,
    }));
    setApplied((p) => ({
      ...p,
      agingBucket: bucket,
      invRange: bucket !== 'ALL' && isDefaultToday ? null : p.invRange,
    }));
    setPage(1);
  };

  const onSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value; setSearchRaw(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => set('search', v), 350);
  };

  const clear = () => {
    const defaultQ = createDefaultQ();
    setQ(defaultQ);
    setApplied(defaultQ);
    setSearchRaw('');
    setPage(1);
    setSort(DEFAULT_SORT);
  };

  const activeCount = useMemo(() => {
    let n = 0;
    const today = todayYmd();
    (Object.entries(q) as [keyof Q, any][]).forEach(([k, v]) => {
      if (k === 'approvalStatus') { if (v !== 'APPROVED') n += 1; return; }
      if (k === 'agingBucket') { if (v !== 'ALL') n += 1; return; }
      if (k === 'invRange') {
        if (!Array.isArray(v) || v[0] !== today || v[1] !== today) n += 1;
        return;
      }
      if (k === 'asOfDate') { if (v && v !== today) n += 1; return; }
      if (Array.isArray(v) ? v.length : !!v) n += 1;
    });
    return n;
  }, [q]);

  const invRangeVal = useMemo<[Dayjs, Dayjs] | null>(
    () => (q.invRange ? [dayjs(q.invRange[0]), dayjs(q.invRange[1])] : null),
    [q.invRange],
  );

  const onDateRangeChange = (d: null | (Dayjs | null)[]) => {
    set('invRange', d && d[0] && d[1] ? [d[0].format('YYYY-MM-DD'), d[1].format('YYYY-MM-DD')] : null);
  };

  // ── export (paged, same approach as the cash report) ──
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
      const sheet = data.slice(0, count).map((r, i) => ({
        '#': i + 1,
        'Invoice Date': formatDate(r.invoiceDate),
        'Sales Invoice No.': r.invoiceNo,
        'Payment Mode': r.paymentMode || '—',
        'Customer Code': r.customerCode,
        'Customer Name': r.customerName,
        'Customer Category': r.customerCategory,
        'Dept': r.department,
        'Currency': r.currency,
        'Payment Terms': r.paymentTerms,
        'Due Date': formatDate(r.dueDate),
        'Net Invoice': r.netAmount,
        'Discount': r.discountAmount,
        'Tax': r.taxAmount,
        'Total Amt.': r.totalAmount,
        'Previous Outstanding': r.previousOutstanding,
        'Amount Collected': r.collectedAmount,
        'Credit Note Adjustment': r.creditNoteAmount,
        'Outstanding Balance': r.outstandingAmount,
        'Days Overdue': r.daysOverdue,
        'Aging Category': AGING_META[r.agingCategory]?.label ?? r.agingCategory,
        'Credit Limit': r.creditLimit,
        'Credit Limit Status': LIMIT_META[r.creditLimitStatus]?.label ?? r.creditLimitStatus,
        'OBR Status': r.obrStatus,
        'Payment Status': PAY_META[r.paymentStatus]?.label ?? r.paymentStatus,
        'Created By': r.createdBy,
        'Approved By': r.approvedBy,
      }));
      const ws = XLSX.utils.json_to_sheet(sheet);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Credit Sales');
      XLSX.writeFile(wb, `credit-sales-report_${todayYmd()}.xlsx`);
    } catch {
      message.error('Export failed');
    } finally { setExporting(false); }
  };

  const openTrack = async (id: number) => {
    setTrack({ loading: true }); setTrackLoading(true);
    try {
      setTrack((await api.get(`${API}/${id}/track`, {
        params: applied.asOfDate ? { asOfDate: applied.asOfDate } : {},
      })).data.data);
    } catch { message.error('Failed to load invoice tracking'); setTrack(null); }
    finally { setTrackLoading(false); }
  };

  const sortOrder = (key: string) =>
    sort.by === key ? (sort.order === 'asc' ? 'ascend' as const : 'descend' as const) : null;

  const opts = (l: Opt[] = []) => l.map((o) => ({ value: o.id, label: o.name }));
  const strOpts = (l: string[] = []) => l.map((v) => ({ value: v, label: v }));

  const columns: ColumnsType<Row> = [
    { title: '#', width: 45, fixed: 'left', render: (_: unknown, __: Row, i: number) => (page - 1) * limit + i + 1 },
    {
      title: 'Sales Invoice No.', dataIndex: 'invoiceNo', width: 160, fixed: 'left',
      render: (v: string, r) => (
        <span style={{ borderLeft: `3px solid ${AGING_META[r.agingCategory]?.color || '#d9d9d9'}`, paddingLeft: 6 }}>
          <a onClick={() => openTrack(r.invoiceId)}>{v}</a>
        </span>
      ),
    },
    {
      title: 'Print', key: 'print', width: 55, fixed: 'left', align: 'center',
      render: (_: unknown, r: Row) => (
        <Tooltip title="Print sales invoice (PDF)">
          <Button
            type="text"
            size="small"
            icon={<FilePdfOutlined />}
            loading={printingId === r.invoiceId}
            onClick={() => printSalesInvoice(r.invoiceId, 'SI')}
          />
        </Tooltip>
      ),
    },
    {
      title: 'Invoice Date', dataIndex: 'invoiceDate', width: 100, render: formatDate,
      sorter: true, sortOrder: sortOrder('INVOICE_DATE'),
    },
    {
      title: 'Customer', dataIndex: 'customerName', width: 190, ellipsis: true,
      sorter: true, sortOrder: sortOrder('CUSTOMER'),
    },
    { title: 'Category', dataIndex: 'customerCategory', width: 95, ellipsis: true },
    { title: 'Dept', dataIndex: 'department', width: 110, ellipsis: true },
    { title: 'Terms', dataIndex: 'paymentTerms', width: 95 },
    { title: 'Payment Mode', dataIndex: 'paymentMode', width: 125, render: (v: string) => v || '—' },
    {
      title: 'Due Date', dataIndex: 'dueDate', width: 100, render: formatDate,
      sorter: true, sortOrder: sortOrder('DUE_DATE'),
    },
    {
      title: 'Net Invoice', dataIndex: 'netAmount', width: 120, align: 'right',
      render: (v: number, r) => <b>{fmt(v, r.currency)}</b>, sorter: true, sortOrder: sortOrder('NET'),
    },
    { title: 'Discount', dataIndex: 'discountAmount', width: 100, align: 'right', render: (v, r) => money(v, r.currency) },
    { title: 'Tax', dataIndex: 'taxAmount', width: 100, align: 'right', render: (v, r) => money(v, r.currency) },
    { title: 'Total Amt.', dataIndex: 'totalAmount', width: 110, align: 'right', render: (v, r) => money(v, r.currency) },
    {
      title: <Tooltip title="Customer's open balance on earlier invoices">Prev. Outstanding</Tooltip>,
      dataIndex: 'previousOutstanding', width: 125, align: 'right', render: (v, r) => money(v, r.currency),
    },
    {
      title: 'Collected', dataIndex: 'collectedAmount', width: 110, align: 'right',
      render: (v: number, r) => <span style={{ color: v ? '#237804' : undefined }}>{money(v, r.currency)}</span>,
    },
    {
      title: 'Credit Note', dataIndex: 'creditNoteAmount', width: 100, align: 'right',
      render: (v: number, r) => <span style={{ color: v ? '#531dab' : undefined }}>{money(v, r.currency)}</span>,
    },
    {
      title: 'Outstanding', dataIndex: 'outstandingAmount', width: 120, align: 'right',
      render: (v: number, r) => <span style={{ color: v ? '#cf1322' : undefined, fontWeight: v ? 600 : 400 }}>{money(v, r.currency)}</span>,
      sorter: true, sortOrder: sortOrder('OUTSTANDING'),
    },
    {
      title: 'Days O/D', dataIndex: 'daysOverdue', width: 85, align: 'right',
      sorter: true, sortOrder: sortOrder('DAYS_OVERDUE'),
      render: (v: number) => v > 0
        ? <span style={{ color: v > 60 ? '#cf1322' : '#d46b08', fontWeight: 600 }}>{v}</span>
        : <span style={{ color: '#d9d9d9' }}>—</span>,
    },
    {
      title: 'Aging', dataIndex: 'agingCategory', width: 90,
      render: (a: Aging) => (
        <Tag style={{ margin: 0 }} color={AGING_META[a]?.color}>{AGING_META[a]?.label ?? a}</Tag>
      ),
    },
    {
      title: 'Credit Limit', dataIndex: 'creditLimit', width: 130, align: 'right',
      render: (v: number, r) => v > 0 ? (
        <div>
          <div className="tabular-nums" style={{ lineHeight: 1.2 }}>{fmt(v, r.currency)}</div>
          <Tooltip title={`Customer outstanding ${fmt(r.customerOutstanding, r.currency)} (${r.creditUtilisation ?? 0}% of limit)`}>
            <Progress percent={Math.min(100, r.creditUtilisation ?? 0)} size={[100, 4]} showInfo={false}
              status={r.creditLimitStatus === 'EXCEEDED' ? 'exception' : 'normal'}
              strokeColor={r.creditLimitStatus === 'NEAR_LIMIT' ? '#fa8c16' : undefined} />
          </Tooltip>
        </div>
      ) : <span style={{ color: '#d9d9d9' }}>—</span>,
    },
    {
      title: 'Limit Status', dataIndex: 'creditLimitStatus', width: 105,
      render: (s: LimitStatus) => (
        <Tag style={{ margin: 0 }} color={LIMIT_META[s].color} icon={s === 'EXCEEDED' ? <WarningOutlined /> : undefined}>
          {LIMIT_META[s].label}
        </Tag>
      ),
    },
    { title: 'OBR', dataIndex: 'obrStatus', width: 85 },
    {
      title: 'Payment', dataIndex: 'paymentStatus', width: 115,
      render: (s: PayStatus) => <Tag style={{ margin: 0 }} color={PAY_META[s].color}>{PAY_META[s].label}</Tag>,
    },
    { title: 'Created By', dataIndex: 'createdBy', width: 130, ellipsis: true },
    { title: 'Approved By', dataIndex: 'approvedBy', width: 130, ellipsis: true },
  ];

  const onTableChange = (
    p: TablePaginationConfig,
    _f: unknown,
    sorter: SorterResult<Row> | SorterResult<Row>[],
    extra: { action: string },
  ) => {
    if (extra.action === 'sort') {
      const s = Array.isArray(sorter) ? sorter[0] : sorter;
      const key = SORT_KEYS[String(s?.field)];
      if (s?.order && key) setSort({ by: key, order: s.order === 'ascend' ? 'asc' : 'desc' });
      else setSort(DEFAULT_SORT);
      setPage(1);
    } else {
      setPage(p.current || 1); setLimit(p.pageSize || 50);
    }
  };

  const s = summary;
  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      {/* Header */}
      <div className="flex-shrink-0 border-b" style={{ padding: '6px 10px' }}>
        <div className="flex items-center gap-2 mb-1.5">
          <Text strong style={{ fontSize: 14 }}>Credit Sales Report</Text>
          {asOf && <Tag style={{ margin: 0 }}>As of {formatDate(asOf)}</Tag>}
          <div style={{ flex: 1 }} />
          <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>Refresh</Button>
          <Button size="small" type="primary" icon={<DownloadOutlined />} onClick={doExport}
            loading={exporting} disabled={!rows.length}>Export XLSX</Button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap items-center gap-1.5">
          <DateRangeFilter
            size="small"
            allowClear
            style={{ width: 215 }}
            format="DD/MM/YYYY"
            placeholder={['From date', 'To date']}
            value={invRangeVal}
            onChange={onDateRangeChange}
          />
          <Select size="small" mode="multiple" maxTagCount={1} allowClear placeholder="Department" style={{ width: 150 }}
            value={q.departmentIds} onChange={(v) => set('departmentIds', v)} options={opts(filters?.departments)} optionFilterProp="label" />
          <Select size="small" mode="multiple" maxTagCount={1} allowClear showSearch placeholder="Customer" style={{ width: 175 }}
            value={q.clientIds} onChange={(v) => set('clientIds', v)} options={opts(filters?.clients)} optionFilterProp="label" />
          <Select size="small" allowClear placeholder="Category" style={{ width: 125 }}
            value={q.customerCategory} onChange={(v) => set('customerCategory', v)}
            options={strOpts(filters?.customerCategories)} />
          <Select size="small" allowClear placeholder="Payment" style={{ width: 120 }}
            value={q.paymentStatus} onChange={(v) => set('paymentStatus', v)}
            options={[
              { value: 'UNPAID', label: 'Unpaid' }, { value: 'PARTIAL', label: 'Partial' },
              { value: 'PAID', label: 'Paid' }, { value: 'NOT_APPROVED', label: 'Not Approved' },
            ]} />
          <Select size="small" allowClear placeholder="Credit limit" style={{ width: 125 }}
            value={q.creditLimitStatus} onChange={(v) => set('creditLimitStatus', v)}
            options={[
              { value: 'EXCEEDED', label: 'Exceeded' }, { value: 'NEAR_LIMIT', label: 'Near limit (≥80%)' },
              { value: 'WITHIN_LIMIT', label: 'Within limit' }, { value: 'NO_LIMIT', label: 'No limit set' },
            ]} />
          <Select size="small" style={{ width: 125 }} value={q.approvalStatus}
            onChange={(v) => set('approvalStatus', v)}
            options={[{ value: 'APPROVED', label: 'Approved only' }, { value: 'ALL', label: 'All statuses' },
              ...strOpts((filters?.approvalStatuses ?? []).filter((x) => x !== 'APPROVED'))]} />
          <Select size="small" allowClear placeholder="OBR" style={{ width: 95 }}
            value={q.obrStatus} onChange={(v) => set('obrStatus', v)} options={strOpts(filters?.obrStatuses)} />
          <Select size="small" allowClear showSearch placeholder="Created by" style={{ width: 125 }}
            value={q.createdBy} onChange={(v) => set('createdBy', v)} options={opts(filters?.createdBy)} optionFilterProp="label" />
          <Select size="small" allowClear showSearch placeholder="Approved by" style={{ width: 125 }}
            value={q.approvedBy} onChange={(v) => set('approvedBy', v)} options={opts(filters?.approvedBy)} optionFilterProp="label" />
          <InputNumber size="small" min={0} placeholder="Min outstanding" style={{ width: 125 }}
            value={q.minOutstanding} onChange={(v) => set('minOutstanding', v ?? undefined)} />
          <Input size="small" allowClear placeholder="Invoice / OBR / customer" style={{ width: 175 }}
            prefix={<SearchOutlined />} value={searchRaw} onChange={onSearch}
            onClear={() => { setSearchRaw(''); set('search', ''); }} />
          {activeCount > 0 && (
            <Button size="small" type="link" style={{ padding: '0 4px' }} icon={<ClearOutlined />} onClick={clear}>
              Clear ({activeCount})
            </Button>
          )}
        </div>
      </div>

      {/* Insight strip: aging bar + KPIs */}
      {s && (
        <div className="flex-shrink-0 border-b flex flex-wrap gap-1.5" style={{ padding: '6px 10px', background: '#fafafa' }}>
          <AgingBar s={s} active={q.agingBucket} onPick={pickAging} />
          <Kpi label="Net Invoiced" value={fmt(s.netAmount)} sub={`${s.invoiceCount} inv · ${s.customerCount} cust`} accent="#1677ff" />
          <Kpi label="Collected" value={fmt(s.collectedAmount)} color="#237804" accent="#52c41a"
            sub={`${s.collectionRate}% of billed`} />
          <Kpi label="Credit Notes" value={fmt(s.creditNoteAmount)} color="#531dab" accent="#722ed1" />
          <Kpi label="Outstanding" value={fmt(s.outstandingAmount)} color="#cf1322" accent="#f5222d" />
          <Kpi label="Overdue" value={fmt(s.overdueAmount)} color="#d46b08" accent="#fa8c16"
            sub={`${s.overdueCount} invoices`} />
          <Kpi label="Over Credit Limit" value={String(s.overLimitCustomers)} accent="#a8071a"
            color={s.overLimitCustomers ? '#cf1322' : undefined} sub="customers" />
        </div>
      )}

      {/* Quick aging switch */}
      <div className="flex-shrink-0 border-b flex items-center gap-2" style={{ padding: '4px 10px' }}>
        <Text type="secondary" style={{ fontSize: 11 }}>Aging</Text>
        <Segmented size="small" value={q.agingBucket} options={AGING_QUICK}
          onChange={(v) => pickAging(String(v))} />
        <div style={{ flex: 1 }} />
        <Text type="secondary" style={{ fontSize: 11 }}>
          Outstanding = Net − Collected − Credit Notes · Due = Invoice date + customer credit period
        </Text>
      </div>

      {/* Table */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <Table<Row>
          size="small"
          bordered
          sticky
          tableLayout="fixed"
          loading={loading}
          rowKey="invoiceId"
          columns={columns}
          dataSource={rows}
          scroll={{ x: 2745, y: 'calc(100vh - 335px)' }}
          onChange={onTableChange as any}
          pagination={{
            current: page, pageSize: limit, total, size: 'small', showSizeChanger: true,
            pageSizeOptions: ['25', '50', '100', '200'],
            showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
          }}
          summary={() => s ? (
            <Table.Summary fixed>
              <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
                <Table.Summary.Cell index={0} colSpan={3}>Total (filtered)</Table.Summary.Cell>
                <Table.Summary.Cell index={3} colSpan={6} />
                <Table.Summary.Cell index={9} align="right">{fmt(s.netAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={10} align="right">{fmt(s.discountAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={11} align="right">{fmt(s.taxAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={12} align="right">{fmt(s.totalAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={13} align="right">—</Table.Summary.Cell>
                <Table.Summary.Cell index={14} align="right">{fmt(s.collectedAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={15} align="right">{fmt(s.creditNoteAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={16} align="right">{fmt(s.outstandingAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={17} colSpan={8} />
              </Table.Summary.Row>
            </Table.Summary>
          ) : null}
        />
      </div>

      {/* Tracking drawer */}
      <Drawer open={!!track} onClose={() => setTrack(null)} width={560} loading={trackLoading}
        title={track?.invoice ? `Track — ${track.invoice.invoiceNo}` : 'Track'}>
        {track?.invoice && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="Customer" span={2}>{track.invoice.customerName}</Descriptions.Item>
              <Descriptions.Item label="Terms">{track.invoice.paymentTerms}</Descriptions.Item>
              <Descriptions.Item label="Due">{formatDate(track.invoice.dueDate)}</Descriptions.Item>
              <Descriptions.Item label="Net Invoice">{fmt(track.invoice.netAmount, track.invoice.currency)}</Descriptions.Item>
              <Descriptions.Item label="Collected">{fmt(track.invoice.collectedAmount, track.invoice.currency)}</Descriptions.Item>
              <Descriptions.Item label="Credit Note">{fmt(track.invoice.creditNoteAmount, track.invoice.currency)}</Descriptions.Item>
              <Descriptions.Item label="Outstanding">
                <Text type={track.invoice.outstandingAmount ? 'danger' : undefined} strong>{fmt(track.invoice.outstandingAmount, track.invoice.currency)}</Text>
              </Descriptions.Item>
              <Descriptions.Item label="Aging">
                <Tag color={AGING_META[track.invoice.agingCategory as Aging]?.color}>
                  {AGING_META[track.invoice.agingCategory as Aging]?.label}
                </Tag>
                {track.invoice.daysOverdue > 0 && <Text type="danger">{track.invoice.daysOverdue} days</Text>}
              </Descriptions.Item>
              <Descriptions.Item label="Payment">
                <Tag color={PAY_META[track.invoice.paymentStatus as PayStatus].color}>
                  {PAY_META[track.invoice.paymentStatus as PayStatus].label}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Credit Limit" span={2}>
                {track.invoice.creditLimit > 0
                  ? `${fmt(track.invoice.customerOutstanding, track.invoice.currency)} of ${fmt(track.invoice.creditLimit, track.invoice.currency)} used (${track.invoice.creditUtilisation}%)`
                  : 'No limit set'}
                {' '}
                <Tag color={LIMIT_META[track.invoice.creditLimitStatus as LimitStatus].color}>
                  {LIMIT_META[track.invoice.creditLimitStatus as LimitStatus].label}
                </Tag>
              </Descriptions.Item>
            </Descriptions>

            <Timeline items={track.timeline.map((e: any) => ({
              color: ['RECEIPT', 'GL_POSTED'].includes(e.step) ? 'green' : e.step === 'CREDIT_NOTE' ? 'purple' : 'blue',
              children: (
                <>
                  <b>{e.step.replace('_', ' ')}</b> <Text type="secondary">{e.at}</Text>
                  <div>{e.detail}</div>
                  {e.by && <Text type="secondary">by {e.by}</Text>}
                </>
              ),
            }))} />

            {track.receipts.length > 0 && (
              <Table size="small" bordered pagination={false} rowKey="receiptNo" dataSource={track.receipts}
                title={() => <b>Receipts allocated</b>}
                columns={[
                  { title: 'Receipt', dataIndex: 'receiptNo' },
                  { title: 'Date', dataIndex: 'receiptDate', width: 95, render: formatDate },
                  { title: 'Mode', dataIndex: 'mode', width: 80 },
                  { title: 'Allocated', dataIndex: 'allocatedAmount', align: 'right', width: 105, render: money },
                ]} />
            )}

            {track.journalLines.length > 0 && (
              <Table size="small" bordered pagination={false} rowKey={(_, i) => String(i)}
                dataSource={track.journalLines} title={() => <b>Ledger posting</b>}
                columns={[
                  { title: 'Account', render: (_: unknown, l: any) => `${l.accountCode} - ${l.accountName}` },
                  { title: 'Debit', dataIndex: 'debit', align: 'right', width: 100, render: money },
                  { title: 'Credit', dataIndex: 'credit', align: 'right', width: 100, render: money },
                ]} />
            )}
          </Space>
        )}
      </Drawer>
    </div>
  );
};

export default CreditSalesReport;