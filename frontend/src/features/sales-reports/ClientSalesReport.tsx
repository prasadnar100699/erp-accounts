import { DateRangeFilter } from '../../components/common/DateRangeFilter';
// frontend/src/features/sales-reports/ClientSalesReport.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Button, DatePicker, Descriptions, Drawer, Input, InputNumber, Progress, Segmented, Select, Space,
  Table, Tag, Timeline, Tooltip, Typography, message,
} from 'antd';
import type { TablePaginationConfig } from 'antd/es/table';
import type { SorterResult } from 'antd/es/table/interface';
import {
  ClearOutlined, DownloadOutlined, FilePdfOutlined, FilterOutlined, ReloadOutlined, SearchOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useSalesDocumentPrint } from '@/components/common/pdf/useSalesDocumentPrint';

const { Text } = Typography;
const API = '/sales-reports/client';

type Opt = { id: number; name: string };
type Filters = {
  clients: Opt[]; departments: Opt[]; createdBy: Opt[]; approvedBy: Opt[]; cashAccounts: Opt[];
  receivedBy?: Opt[]; currencies: string[]; approvalStatuses: string[]; obrStatuses: string[];
  customerCategories: string[];
};
type SalesRow = Record<string, any> & {
  invoiceId: number; invoiceNo: string; invoiceDate: string; customerName: string;
  salesType: 'CASH' | 'CREDIT'; invoiceTotal: number; receivedAmount: number;
  outstandingAmount: number; paymentStatus: string;
};

const initial = () => ({
  salesType: 'ALL',
  fromDate: undefined as string | undefined,
  toDate: undefined as string | undefined,
  dateBasis: 'INVOICE',
  departmentIds: [] as number[],
  clientIds: [] as number[],
  invoiceNumber: '',
  paymentStatus: 'ALL',
  collectionStatus: undefined as string | undefined,
  approvalStatus: 'ALL',
  obrStatus: undefined as string | undefined,
  createdBy: undefined as number | undefined,
  approvedBy: undefined as number | undefined,
  receivedBy: undefined as number | undefined,
  currency: undefined as string | undefined,
  cashAccountId: undefined as number | undefined,
  customerCategory: undefined as string | undefined,
  dueFromDate: undefined as string | undefined,
  dueToDate: undefined as string | undefined,
  agingBucket: 'ALL',
  creditLimitStatus: 'ALL',
  minOutstanding: undefined as number | undefined,
  asOfDate: dayjs().format('YYYY-MM-DD') as string | undefined,
  sortBy: 'INVOICE_DATE',
  sortOrder: 'desc' as 'asc' | 'desc',
  search: '',
});
type Q = ReturnType<typeof initial>;

const FILTER_KEYS: (keyof Q)[] = [
  'salesType', 'dateBasis', 'departmentIds', 'clientIds', 'invoiceNumber', 'paymentStatus', 'collectionStatus',
  'approvalStatus', 'obrStatus', 'createdBy', 'approvedBy', 'receivedBy', 'currency', 'cashAccountId',
  'customerCategory', 'dueFromDate', 'dueToDate', 'agingBucket', 'creditLimitStatus', 'minOutstanding',
  'asOfDate', 'search',
];
const ADVANCED_KEYS: (keyof Q)[] = [
  'invoiceNumber', 'collectionStatus', 'createdBy', 'approvedBy', 'receivedBy', 'currency', 'cashAccountId',
  'customerCategory', 'dueFromDate', 'dueToDate', 'agingBucket', 'creditLimitStatus', 'minOutstanding', 'asOfDate',
];
const CASH_ONLY: Partial<Q> = { collectionStatus: undefined, cashAccountId: undefined, receivedBy: undefined };
const CREDIT_ONLY: Partial<Q> = {
  dueFromDate: undefined, dueToDate: undefined, agingBucket: 'ALL', creditLimitStatus: 'ALL',
  minOutstanding: undefined, customerCategory: undefined,
};
const DROP_WHEN_ALL = new Set(['paymentStatus', 'agingBucket', 'creditLimitStatus']);

const SORT_KEYS: Record<string, string> = {
  invoiceDate: 'INVOICE_DATE', dueDate: 'DUE_DATE', netAmount: 'NET', outstandingAmount: 'OUTSTANDING',
  daysOverdue: 'DAYS_OVERDUE', customerName: 'CUSTOMER',
};

// ── formatting ──────────────────────────────────────────────────────────────
const fmt = (v: any, currencyCode?: string) => formatCurrency(Number(v ?? 0), { currencyCode });
const money = (v: any, currencyCode?: string) =>
  Math.abs(Number(v ?? 0)) < 0.005 ? <span style={{ color: '#d9d9d9' }}>—</span> : fmt(v, currencyCode);
const formatDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');
const dash = <span style={{ color: '#d9d9d9' }}>—</span>;

const toParams = (q: Q) => {
  const p: Record<string, any> = {};
  Object.entries(q).forEach(([k, v]) => {
    if (v === undefined || v === null || v === '') return;
    if (DROP_WHEN_ALL.has(k) && v === 'ALL') return;
    if (Array.isArray(v)) { if (v.length) p[k] = v.join(','); return; }
    p[k] = v;
  });
  return p;
};

// ── visual language (same as the Cash / Credit reports) ─────────────────────
type Aging = 'not_due' | '0-30' | '31-60' | '61-90' | '90+' | 'SETTLED' | 'NA';
const AGING_META: Record<string, { color: string; label: string }> = {
  not_due: { color: '#52c41a', label: 'Not Due' },
  '0-30': { color: '#faad14', label: '1–30' },
  '31-60': { color: '#fa8c16', label: '31–60' },
  '61-90': { color: '#f5222d', label: '61–90' },
  '90+': { color: '#a8071a', label: '90+' },
  SETTLED: { color: '#bfbfbf', label: 'Settled' },
  NA: { color: '#d9d9d9', label: 'N/A' },
};
const PAY_META: Record<string, { color: string; label: string }> = {
  PAID: { color: 'success', label: 'Paid' },
  PARTIAL: { color: 'processing', label: 'Partial' },
  PARTIALLY_PAID: { color: 'processing', label: 'Partial' },
  UNPAID: { color: 'warning', label: 'Unpaid' },
  NOT_APPROVED: { color: 'default', label: 'Not Approved' },
};
const COLLECTION_META: Record<string, { color: string; label: string }> = {
  RECEIVED: { color: 'success', label: 'Received' },
  PENDING_RECEIPT: { color: 'warning', label: 'Pending Receipt' },
  NOT_APPROVED: { color: 'default', label: 'Not Approved' },
};
const LIMIT_META: Record<string, { color: string; label: string }> = {
  WITHIN_LIMIT: { color: 'success', label: 'Within' },
  NEAR_LIMIT: { color: 'orange', label: 'Near Limit' },
  EXCEEDED: { color: 'error', label: 'Exceeded' },
  NO_LIMIT: { color: 'default', label: 'No Limit' },
};
const APPROVAL_COLOR: Record<string, string> = { APPROVED: 'green', REJECTED: 'red' };
const OBR_COLOR: Record<string, string> = { SUCCESS: 'green', FAILED: 'red', CANCELLED: 'volcano' };

const Kpi: React.FC<{ label: string; value: string; sub?: string; color?: string; accent?: string }> =
  ({ label, value, sub, color, accent }) => (
    <div className="bg-white border rounded"
      style={{ padding: '4px 10px', minWidth: 140, flex: '1 1 140px', borderLeft: `3px solid ${accent || '#d9d9d9'}` }}>
      <Text type="secondary" style={{ fontSize: 10, textTransform: 'uppercase', lineHeight: 1.2, display: 'block' }}>{label}</Text>
      <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 600, color, lineHeight: 1.3 }}>{value}</div>
      {sub && <Text type="secondary" style={{ fontSize: 10, lineHeight: 1.1 }}>{sub}</Text>}
    </div>
  );

// ── page ────────────────────────────────────────────────────────────────────
export default function ClientSalesReport() {
  const { print: printSalesInvoice, printingId } = useSalesDocumentPrint();
  const defaults = useMemo(initial, []);
  const [q, setQ] = useState<Q>(initial);
  const [applied, setApplied] = useState<Q>(initial);
  const [searchRaw, setSearchRaw] = useState('');
  const [invoiceRaw, setInvoiceRaw] = useState('');
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const invoiceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);

  const [filters, setFilters] = useState<Filters | null>(null);
  const [rows, setRows] = useState<SalesRow[]>([]);
  const [summary, setSummary] = useState<any>(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);

  const [track, setTrack] = useState<any>(null);
  const [trackLoading, setTrackLoading] = useState(false);

  useEffect(() => {
    api.get(`${API}/filters`).then((r) => setFilters(r.data.data))
      .catch(() => message.error('Unable to load report filter options'));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await api.get(API, { params: { ...toParams(applied), page, limit } });
      setRows(data.data ?? []);
      setSummary(data.summary);
      setTotal(data.pagination?.total ?? 0);
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Unable to generate Client Sales Report');
    } finally { setLoading(false); }
  }, [applied, page, limit]);

  useEffect(() => { load(); }, [load]);

  const setMany = (patch: Partial<Q>) => {
    setQ((p) => ({ ...p, ...patch }));
    setApplied((p) => ({ ...p, ...patch }));
    setPage(1);
  };
  const set = <K extends keyof Q>(k: K, v: Q[K]) => setMany({ [k]: v } as Partial<Q>);

  const onSearch = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value; setSearchRaw(v);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => set('search', v), 350);
  };
  const onInvoice = (e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value; setInvoiceRaw(v);
    if (invoiceTimer.current) clearTimeout(invoiceTimer.current);
    invoiceTimer.current = setTimeout(() => set('invoiceNumber', v), 350);
  };
  const onSalesType = (v: string) =>
    setMany({ salesType: v, ...(v === 'CASH' ? CREDIT_ONLY : {}), ...(v === 'CREDIT' ? CASH_ONLY : {}) });

  const clear = () => {
    const d = initial();
    setQ(d); setApplied(d); setPage(1);
    setSearchRaw(''); setInvoiceRaw('');
  };

  const changed = (k: keyof Q) => JSON.stringify(q[k]) !== JSON.stringify(defaults[k]);
  const activeCount = useMemo(
    () => FILTER_KEYS.filter(changed).length + (changed('fromDate') || changed('toDate') ? 1 : 0),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q],
  );
  const advancedCount = useMemo(
    () => ADVANCED_KEYS.filter(changed).length,
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [q],
  );

  const showCash = q.salesType !== 'CREDIT';
  const showCredit = q.salesType !== 'CASH';

  const opts = (l: Opt[] = []) => l.map((o) => ({ value: o.id, label: o.name }));
  const strOpts = (l: string[] = []) => l.map((v) => ({ value: v, label: v }));
  const labelOpts = (l: string[]) => l.map((x) => ({ value: x, label: x.replaceAll('_', ' ') }));

  const dateRange: [Dayjs, Dayjs] | null = q.fromDate && q.toDate ? [dayjs(q.fromDate), dayjs(q.toDate)] : null;
  const dueRange: [Dayjs, Dayjs] | null = q.dueFromDate && q.dueToDate ? [dayjs(q.dueFromDate), dayjs(q.dueToDate)] : null;

  const sortOrderOf = (key: string) =>
    q.sortBy === key ? (q.sortOrder === 'asc' ? 'ascend' as const : 'descend' as const) : null;

  // ── tracking drawer (calls the cash or credit track endpoint by sales type) ──
  const openTrack = async (r: SalesRow) => {
    const base = r.salesType === 'CASH' ? '/sales-reports/cash' : '/sales-reports/credit';
    setTrack({ loading: true }); setTrackLoading(true);
    try {
      const res = await api.get(`${base}/${r.invoiceId}/track`, {
        params: r.salesType === 'CREDIT' && applied.asOfDate ? { asOfDate: applied.asOfDate } : {},
      });
      setTrack({ type: r.salesType, ...res.data.data });
    } catch { message.error('Failed to load invoice tracking'); setTrack(null); }
    finally { setTrackLoading(false); }
  };

  // ── columns: union of the Cash and Credit report columns, grouped ──
  const columns = useMemo(() => [
    { title: '#', width: 45, fixed: 'left' as const, render: (_: any, __: any, i: number) => (page - 1) * limit + i + 1 },
    {
      title: 'Invoice Date', dataIndex: 'invoiceDate', width: 100, fixed: 'left' as const, render: formatDate,
      sorter: true, sortOrder: sortOrderOf('INVOICE_DATE'),
    },
    {
      title: 'Invoice No.', dataIndex: 'invoiceNo', width: 150, fixed: 'left' as const,
      render: (v: string, r: SalesRow) => (
        <span style={{
          borderLeft: `3px solid ${r.salesType === 'CREDIT' ? (AGING_META[r.agingCategory]?.color || '#d9d9d9') : '#52c41a'}`,
          paddingLeft: 6,
        }}>
          <a onClick={() => openTrack(r)}>{v || r.invoiceNumber || '—'}</a>
        </span>
      ),
    },
    {
      title: 'Print', key: 'print', width: 55, fixed: 'left' as const, align: 'center' as const,
      render: (_: unknown, r: SalesRow) => (
        <Tooltip title="Print sales invoice (PDF)">
          <Button type="text" size="small" icon={<FilePdfOutlined />}
            loading={printingId === r.invoiceId}
            onClick={() => printSalesInvoice(r.invoiceId, 'SI')} />
        </Tooltip>
      ),
    },
    {
      title: 'Client',
      children: [
        { title: 'Code', dataIndex: 'customerCode', width: 85 },
        {
          title: 'Client Name', dataIndex: 'customerName', width: 200, ellipsis: true,
          sorter: true, sortOrder: sortOrderOf('CUSTOMER'),
        },
        {
          title: 'Category', key: 'category', width: 105, ellipsis: true,
          render: (_: unknown, r: SalesRow) => r.customerCategory || r.customerType || '—',
        },
        {
          title: 'Type', dataIndex: 'salesType', width: 80,
          render: (v: string) => <Tag style={{ margin: 0 }} color={v === 'CASH' ? 'green' : 'blue'}>{v}</Tag>,
        },
        { title: 'Department', dataIndex: 'department', width: 115, ellipsis: true },
        { title: 'Cur.', dataIndex: 'currency', width: 55 },
      ],
    },
    {
      title: 'Invoice Amount',
      children: [
        {
          title: 'Net Invoice', dataIndex: 'netAmount', width: 115, align: 'right' as const,
          sorter: true, sortOrder: sortOrderOf('NET'),
          render: (_: number, r: SalesRow) => <b>{fmt(r.netAmount ?? r.netInvoiceAmount, r.currency)}</b>,
        },
        { title: 'Discount', dataIndex: 'discountAmount', width: 95, align: 'right' as const, render: (v: number, r: SalesRow) => money(v, r.currency) },
        { title: 'Tax', dataIndex: 'taxAmount', width: 95, align: 'right' as const, render: (v: number, r: SalesRow) => money(v, r.currency) },
        { title: 'Total Amt.', dataIndex: 'invoiceTotal', width: 115, align: 'right' as const, render: (v: number, r: SalesRow) => money(v, r.currency) },
      ],
    },
    {
      title: 'Payment',
      children: [
        {
          title: 'Received', dataIndex: 'receivedAmount', width: 115, align: 'right' as const,
          render: (v: number, r: SalesRow) => <span style={{ color: v ? '#237804' : undefined }}>{money(v, r.currency)}</span>,
        },
        {
          title: 'Credit Note', dataIndex: 'creditNoteAmount', width: 100, align: 'right' as const,
          render: (v: number, r: SalesRow) => <span style={{ color: v ? '#531dab' : undefined }}>{money(v, r.currency)}</span>,
        },
        {
          title: 'Outstanding', dataIndex: 'outstandingAmount', width: 120, align: 'right' as const,
          sorter: true, sortOrder: sortOrderOf('OUTSTANDING'),
          render: (v: number, r: SalesRow) => (
            <span style={{ color: Number(v) > 0 ? '#cf1322' : undefined, fontWeight: Number(v) > 0 ? 600 : 400 }}>{money(v, r.currency)}</span>
          ),
        },
        {
          title: <Tooltip title="Credit: customer's open balance on earlier invoices">Prev. Outstanding</Tooltip>,
          dataIndex: 'previousOutstanding', width: 125, align: 'right' as const,
          render: (v: number, r: SalesRow) => money(v, r.currency),
        },
        {
          title: <Tooltip title="Cash: received − invoice total (non-zero needs checking)">Variance</Tooltip>,
          dataIndex: 'variance', width: 95, align: 'right' as const,
          render: (v: number, r: SalesRow) => Math.abs(Number(v ?? 0)) < 0.005 ? dash : <Text type="danger">{fmt(v, r.currency)}</Text>,
        },
        {
          title: 'Payment Status', dataIndex: 'paymentStatus', width: 120,
          render: (v: string) => {
            const m = PAY_META[String(v)];
            return <Tag style={{ margin: 0 }} color={m?.color ?? 'default'}>{m?.label ?? String(v || '—').replaceAll('_', ' ')}</Tag>;
          },
        },
      ],
    },
    {
      title: 'Cash Receipt',
      children: [
        {
          title: 'Collection', dataIndex: 'collectionStatus', width: 125,
          render: (s: string) => s && COLLECTION_META[s]
            ? <Tag style={{ margin: 0 }} color={COLLECTION_META[s].color}>{COLLECTION_META[s].label}</Tag> : dash,
        },
        { title: 'Receipt Voucher', dataIndex: 'receiptVoucherNo', width: 140, render: (v: string) => v || dash },
        { title: 'Receipt Date', dataIndex: 'receiptDate', width: 105, render: (v: string) => v ? formatDate(v) : dash },
        { title: 'Days', dataIndex: 'daysToCollect', width: 55, align: 'right' as const, render: (v: number | null) => v ?? dash },
        { title: 'Received From', dataIndex: 'receivedFrom', width: 150, ellipsis: true, render: (v: string) => v || dash },
        { title: 'Cashier', dataIndex: 'receivedByCashier', width: 130, ellipsis: true, render: (v: string) => v || dash },
        { title: 'Cash Account', dataIndex: 'cashAccount', width: 165, ellipsis: true, render: (v: string) => v || dash },
      ],
    },
    {
      title: 'Credit Terms & Aging',
      children: [
        { title: 'Terms', dataIndex: 'paymentTerms', width: 95, render: (v: string) => v || dash },
        {
          title: 'Due Date', dataIndex: 'dueDate', width: 100, sorter: true, sortOrder: sortOrderOf('DUE_DATE'),
          render: (v: string) => v ? formatDate(v) : dash,
        },
        {
          title: 'Days O/D', dataIndex: 'daysOverdue', width: 85, align: 'right' as const,
          sorter: true, sortOrder: sortOrderOf('DAYS_OVERDUE'),
          render: (v: number) => v > 0
            ? <span style={{ color: v > 60 ? '#cf1322' : '#d46b08', fontWeight: 600 }}>{v}</span> : dash,
        },
        {
          title: 'Aging', dataIndex: 'agingCategory', width: 90,
          render: (a: Aging) => a && AGING_META[a]
            ? <Tag style={{ margin: 0 }} color={AGING_META[a].color}>{AGING_META[a].label}</Tag> : dash,
        },
        {
          title: 'Credit Limit', dataIndex: 'creditLimit', width: 130, align: 'right' as const,
          render: (v: number, r: SalesRow) => v > 0 ? (
            <div>
              <div className="tabular-nums" style={{ lineHeight: 1.2 }}>{fmt(v, r.currency)}</div>
              <Tooltip title={`Customer outstanding ${fmt(r.customerOutstanding, r.currency)} (${r.creditUtilisation ?? 0}% of limit)`}>
                <Progress percent={Math.min(100, r.creditUtilisation ?? 0)} size={[100, 4]} showInfo={false}
                  status={r.creditLimitStatus === 'EXCEEDED' ? 'exception' : 'normal'}
                  strokeColor={r.creditLimitStatus === 'NEAR_LIMIT' ? '#fa8c16' : undefined} />
              </Tooltip>
            </div>
          ) : dash,
        },
        {
          title: 'Limit Status', dataIndex: 'creditLimitStatus', width: 105,
          render: (s: string) => s && LIMIT_META[s] ? (
            <Tag style={{ margin: 0 }} color={LIMIT_META[s].color} icon={s === 'EXCEEDED' ? <WarningOutlined /> : undefined}>
              {LIMIT_META[s].label}
            </Tag>
          ) : dash,
        },
      ],
    },
    {
      title: 'Status & Audit',
      children: [
        {
          title: 'Approval', dataIndex: 'approvalStatus', width: 100,
          render: (v: string) => v ? <Tag style={{ margin: 0 }} color={APPROVAL_COLOR[String(v).toUpperCase()] ?? 'orange'}>{v}</Tag> : dash,
        },
        {
          title: 'OBR', dataIndex: 'obrStatus', width: 90,
          render: (v: string) => v ? <Tag style={{ margin: 0 }} color={OBR_COLOR[String(v).toUpperCase()]}>{v}</Tag> : dash,
        },
        { title: 'Created By', dataIndex: 'createdBy', width: 130, ellipsis: true, render: (v: string) => v || dash },
        { title: 'Approved By', dataIndex: 'approvedBy', width: 130, ellipsis: true, render: (v: string) => v || dash },
      ],
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
  ], [page, limit, q.sortBy, q.sortOrder, printingId, applied.asOfDate]);

  const onTableChange = (
    p: TablePaginationConfig,
    _f: unknown,
    sorter: SorterResult<SalesRow> | SorterResult<SalesRow>[],
    extra: { action: string },
  ) => {
    if (extra.action === 'sort') {
      const s = Array.isArray(sorter) ? sorter[0] : sorter;
      const key = SORT_KEYS[String(s?.field)];
      if (s?.order && key) setMany({ sortBy: key, sortOrder: s.order === 'ascend' ? 'asc' : 'desc' });
      else setMany({ sortBy: 'INVOICE_DATE', sortOrder: 'desc' });
    } else {
      setPage(p.current || 1); setLimit(p.pageSize || 50);
    }
  };

  // ── export ──
  const exportRows = async () => {
    setExporting(true);
    try {
      const all: SalesRow[] = [];
      const totalPages = Math.ceil(total / 500);
      for (let pg = 1; pg <= Math.max(1, totalPages); pg += 1) {
        const res = await api.get(API, { params: { ...toParams(applied), page: pg, limit: 500 } });
        all.push(...(res.data.data ?? []));
      }
      return all;
    } catch { message.error('Unable to retrieve all filtered rows for export'); return []; }
    finally { setExporting(false); }
  };

  const exportExcel = async () => {
    const data = await exportRows(); if (!data.length) return;
    const sheet = data.map((r, i) => ({
      '#': i + 1,
      'Invoice Date': formatDate(r.invoiceDate),
      'Invoice No': r.invoiceNo,
      'Client Code': r.customerCode,
      'Client': r.customerName,
      'Category': r.customerCategory || r.customerType || '',
      'Sales Type': r.salesType,
      'Department': r.department,
      'Currency': r.currency,
      'Net Invoice': r.netAmount ?? r.netInvoiceAmount ?? '',
      'Discount': r.discountAmount ?? '',
      'Tax': r.taxAmount ?? '',
      'Total Amt.': r.invoiceTotal,
      'Received': r.receivedAmount,
      'Credit Note': r.creditNoteAmount ?? '',
      'Outstanding': r.outstandingAmount,
      'Prev. Outstanding': r.previousOutstanding ?? '',
      'Variance': r.variance ?? '',
      'Payment Status': PAY_META[r.paymentStatus]?.label ?? r.paymentStatus,
      'Collection Status': COLLECTION_META[r.collectionStatus]?.label ?? r.collectionStatus ?? '',
      'Receipt Voucher': r.receiptVoucherNo || '',
      'Receipt Date': r.receiptDate ? formatDate(r.receiptDate) : '',
      'Days to Collect': r.daysToCollect ?? '',
      'Received From': r.receivedFrom || '',
      'Cashier': r.receivedByCashier || '',
      'Cash Account': r.cashAccount || '',
      'Payment Terms': r.paymentTerms || '',
      'Due Date': r.dueDate ? formatDate(r.dueDate) : '',
      'Days Overdue': r.daysOverdue ?? '',
      'Aging': AGING_META[r.agingCategory]?.label ?? r.agingCategory ?? '',
      'Credit Limit': r.creditLimit ?? '',
      'Limit Status': LIMIT_META[r.creditLimitStatus]?.label ?? r.creditLimitStatus ?? '',
      'Approval Status': r.approvalStatus,
      'OBR Status': r.obrStatus,
      'Created By': r.createdBy || '',
      'Approved By': r.approvedBy || '',
    }));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet), 'Client Sales');
    XLSX.writeFile(wb, `client-sales-report_${dayjs().format('YYYYMMDD')}.xlsx`);
  };

  const exportPdf = async () => {
    const data = await exportRows(); if (!data.length) return;
    const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a3' });
    pdf.setFontSize(16); pdf.text('Client Sales Report', 14, 14); pdf.setFontSize(9);
    pdf.text(`Period: ${applied.fromDate || 'All'} to ${applied.toDate || 'All'} | Sales Type: ${applied.salesType}`, 14, 21);
    const headers = ['#', 'Date', 'Invoice No', 'Client Code', 'Client', 'Type', 'Department', 'Currency', 'Invoice Total', 'Received', 'Outstanding', 'Payment'];
    const widths = [8, 20, 27, 22, 43, 15, 25, 14, 23, 21, 23, 22];
    const left = 10; let y = 29; const rowHeight = 6;
    const drawRow = (cells: any[], bold = false) => {
      let x = left; pdf.setFont('helvetica', bold ? 'bold' : 'normal'); pdf.setFontSize(6.5);
      cells.forEach((cell, i) => { pdf.text(String(cell ?? '—').slice(0, 30), x + 1, y + 4); x += widths[i]; });
      pdf.setDrawColor(220);
      pdf.line(left, y + rowHeight, left + widths.reduce((a, b) => a + b, 0), y + rowHeight);
      y += rowHeight;
    };
    drawRow(headers, true);
    data.forEach((r, i) => {
      if (y > 275) { pdf.addPage(); y = 15; drawRow(headers, true); }
      drawRow([
        i + 1, r.invoiceDate, r.invoiceNo, r.customerCode, r.customerName, r.salesType, r.department, r.currency,
        Number(r.invoiceTotal ?? 0).toFixed(2), Number(r.receivedAmount ?? 0).toFixed(2),
        Number(r.outstandingAmount ?? 0).toFixed(2), r.paymentStatus,
      ]);
    });
    pdf.save(`client-sales-report_${dayjs().format('YYYYMMDD')}.pdf`);
  };

  const s = summary;
  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      {/* Header + filters */}
      <div className="flex-shrink-0 border-b" style={{ padding: '6px 10px' }}>
        <div className="flex items-center gap-2 mb-1.5">
          <Text strong style={{ fontSize: 14 }}>Client Sales Report</Text>
          <Text type="secondary" style={{ fontSize: 11 }}>Cash Sales and Credit Sales · Accounts / Cashier</Text>
          <div style={{ flex: 1 }} />
          <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>Refresh</Button>
          <Button size="small" type="primary" icon={<DownloadOutlined />} onClick={exportExcel}
            loading={exporting} disabled={!rows.length}>Export XLSX</Button>
          <Button size="small" icon={<FilePdfOutlined />} onClick={exportPdf}
            loading={exporting} disabled={!rows.length}>PDF</Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Segmented size="small" value={q.salesType} onChange={(v) => onSalesType(String(v))}
            options={[{ label: 'All Sales', value: 'ALL' }, { label: 'Cash', value: 'CASH' }, { label: 'Credit', value: 'CREDIT' }]} />
          <DateRangeFilter size="small" allowClear style={{ width: 215 }} format="DD/MM/YYYY"
            placeholder={['From date', 'To date']} value={dateRange}
            onChange={(d: null | (Dayjs | null)[]) =>
              setMany({
                fromDate: d && d[0] && d[1] ? d[0].format('YYYY-MM-DD') : undefined,
                toDate: d && d[0] && d[1] ? d[1].format('YYYY-MM-DD') : undefined,
              })} />
          <Select size="small" style={{ width: 150 }} value={q.dateBasis} onChange={(v) => set('dateBasis', v)}
            options={[{ value: 'INVOICE', label: 'By invoice date' }, { value: 'RECEIPT', label: 'By receipt date (cash)' }]} />
          <Select size="small" mode="multiple" maxTagCount={1} allowClear placeholder="Department" style={{ width: 150 }}
            value={q.departmentIds} onChange={(v) => set('departmentIds', v)} options={opts(filters?.departments)} optionFilterProp="label" />
          <Select size="small" mode="multiple" maxTagCount={1} allowClear showSearch placeholder="Client" style={{ width: 175 }}
            value={q.clientIds} onChange={(v) => set('clientIds', v)} options={opts(filters?.clients)} optionFilterProp="label" />
          <Select size="small" allowClear placeholder="Payment" style={{ width: 120 }}
            value={q.paymentStatus === 'ALL' ? undefined : q.paymentStatus}
            onChange={(v) => set('paymentStatus', v ?? 'ALL')}
            options={[
              { value: 'PAID', label: 'Paid' }, { value: 'PARTIAL', label: 'Partially paid' },
              { value: 'UNPAID', label: 'Unpaid' }, { value: 'NOT_APPROVED', label: 'Not approved' },
            ]} />
          <Select size="small" style={{ width: 125 }} value={q.approvalStatus}
            onChange={(v) => set('approvalStatus', v)}
            options={[{ value: 'ALL', label: 'All statuses' }, { value: 'APPROVED', label: 'Approved only' },
              ...strOpts((filters?.approvalStatuses ?? []).filter((x) => x !== 'APPROVED'))]} />
          <Select size="small" allowClear placeholder="OBR" style={{ width: 95 }}
            value={q.obrStatus} onChange={(v) => set('obrStatus', v)} options={strOpts(filters?.obrStatuses)} />
          <Input size="small" allowClear placeholder="Client / invoice / OBR" style={{ width: 180 }}
            prefix={<SearchOutlined />} value={searchRaw} onChange={onSearch}
            onClear={() => { setSearchRaw(''); set('search', ''); }} />
          <Button size="small" icon={<FilterOutlined />} type={moreOpen || advancedCount ? 'primary' : 'default'} ghost={!moreOpen && !!advancedCount}
            onClick={() => setMoreOpen((v) => !v)}>
            More filters{advancedCount ? ` (${advancedCount})` : ''}
          </Button>
          {activeCount > 0 && (
            <Button size="small" type="link" style={{ padding: '0 4px' }} icon={<ClearOutlined />} onClick={clear}>
              Clear ({activeCount})
            </Button>
          )}
        </div>

        {moreOpen && (
          <div className="flex flex-wrap items-center gap-1.5" style={{ marginTop: 6, paddingTop: 6, borderTop: '1px dashed #e5e7eb' }}>
            <Input size="small" allowClear placeholder="Invoice number" style={{ width: 150 }}
              value={invoiceRaw} onChange={onInvoice}
              onClear={() => { setInvoiceRaw(''); set('invoiceNumber', ''); }} />
            <Select size="small" allowClear showSearch placeholder="Created by" style={{ width: 130 }}
              value={q.createdBy} onChange={(v) => set('createdBy', v)} options={opts(filters?.createdBy)} optionFilterProp="label" />
            <Select size="small" allowClear showSearch placeholder="Approved by" style={{ width: 130 }}
              value={q.approvedBy} onChange={(v) => set('approvedBy', v)} options={opts(filters?.approvedBy)} optionFilterProp="label" />
            <Select size="small" allowClear placeholder="Currency" style={{ width: 100 }}
              value={q.currency} onChange={(v) => set('currency', v)} options={strOpts(filters?.currencies)} />
            <InputNumber size="small" min={0} placeholder="Min outstanding" style={{ width: 125 }}
              value={q.minOutstanding} onChange={(v) => set('minOutstanding', v ?? undefined)} />

            {showCash && (
              <>
                <Select size="small" allowClear placeholder="Cash collection" style={{ width: 135 }}
                  value={q.collectionStatus} onChange={(v) => set('collectionStatus', v)}
                  options={[{ value: 'RECEIVED', label: 'Received' }, { value: 'PENDING_RECEIPT', label: 'Pending receipt' }]} />
                <Select size="small" allowClear showSearch placeholder="Cash account" style={{ width: 150 }}
                  value={q.cashAccountId} onChange={(v) => set('cashAccountId', v)} options={opts(filters?.cashAccounts)} optionFilterProp="label" />
                <Select size="small" allowClear showSearch placeholder="Cashier" style={{ width: 125 }}
                  value={q.receivedBy} onChange={(v) => set('receivedBy', v)} options={opts(filters?.receivedBy)} optionFilterProp="label" />
              </>
            )}

            {showCredit && (
              <>
                <Select size="small" allowClear placeholder="Category" style={{ width: 125 }}
                  value={q.customerCategory} onChange={(v) => set('customerCategory', v)} options={strOpts(filters?.customerCategories)} />
                <DateRangeFilter size="small" allowClear style={{ width: 215 }} format="DD/MM/YYYY"
                  placeholder={['Due from', 'Due to']} value={dueRange}
                  onChange={(d: null | (Dayjs | null)[]) =>
                    setMany({
                      dueFromDate: d && d[0] && d[1] ? d[0].format('YYYY-MM-DD') : undefined,
                      dueToDate: d && d[0] && d[1] ? d[1].format('YYYY-MM-DD') : undefined,
                    })} />
                <Select size="small" allowClear placeholder="Aging" style={{ width: 115 }}
                  value={q.agingBucket === 'ALL' ? undefined : q.agingBucket}
                  onChange={(v) => set('agingBucket', v ?? 'ALL')}
                  options={labelOpts(['OVERDUE', 'NOT_DUE', 'D1_30', 'D31_60', 'D61_90', 'D90_PLUS', 'SETTLED'])} />
                <Select size="small" allowClear placeholder="Credit limit" style={{ width: 125 }}
                  value={q.creditLimitStatus === 'ALL' ? undefined : q.creditLimitStatus}
                  onChange={(v) => set('creditLimitStatus', v ?? 'ALL')}
                  options={labelOpts(['WITHIN_LIMIT', 'NEAR_LIMIT', 'EXCEEDED', 'NO_LIMIT'])} />
                <DatePicker size="small" allowClear={false} placeholder="Aging as of" style={{ width: 125 }} format="DD/MM/YYYY"
                  value={q.asOfDate ? dayjs(q.asOfDate) : null}
                  onChange={(v) => set('asOfDate', v ? v.format('YYYY-MM-DD') : undefined)} />
              </>
            )}

            <Select size="small" style={{ width: 150 }} value={q.sortBy} onChange={(v) => set('sortBy', v)}
              options={[
                { value: 'INVOICE_DATE', label: 'Sort: Invoice date' }, { value: 'DUE_DATE', label: 'Sort: Due date' },
                { value: 'NET', label: 'Sort: Net amount' }, { value: 'OUTSTANDING', label: 'Sort: Outstanding' },
                { value: 'DAYS_OVERDUE', label: 'Sort: Days overdue' }, { value: 'CUSTOMER', label: 'Sort: Client' },
              ]} />
            <Select size="small" style={{ width: 115 }} value={q.sortOrder} onChange={(v) => set('sortOrder', v)}
              options={[{ value: 'desc', label: 'Descending' }, { value: 'asc', label: 'Ascending' }]} />
          </div>
        )}
      </div>

      {/* KPI cards */}
      {s && (
        <div className="flex-shrink-0 border-b flex flex-wrap gap-1.5" style={{ padding: '6px 10px', background: '#fafafa' }}>
          <Kpi label="Total Sales" value={fmt(s.invoiceTotal)} accent="#1677ff"
            sub={`${s.invoiceCount ?? 0} invoices`} />
          <Kpi label="Total Cash Sales" value={fmt(s.totalCashSales)} accent="#52c41a"
            sub={`${s.cashInvoiceCount ?? 0} invoices`} />
          <Kpi label="Total Credit Sales" value={fmt(s.totalCreditSales)} accent="#722ed1"
            sub={`${s.creditInvoiceCount ?? 0} invoices`} />
          <Kpi label="Total Received" value={fmt(s.receivedAmount)} color="#237804" accent="#52c41a"
            sub={`Cash ${fmt(s.cashReceived)} · Credit ${fmt(s.creditCollected)}`} />
          <Kpi label="Collection Rate" value={`${s.collectionRate ?? 0}%`} accent="#13c2c2" sub="received ÷ total sales" />
          <Kpi label="Total Outstanding" value={fmt(s.outstandingAmount)} color="#cf1322" accent="#f5222d" />
          <Kpi label="Cash Pending Receipt" value={fmt(s.cashPending)} color="#d46b08" accent="#fa8c16"
            sub={`${s.cashPendingCount ?? 0} approved invoices`} />
          <Kpi label="Credit Outstanding" value={fmt(s.creditOutstanding)} color="#cf1322" accent="#f5222d" />
          <Kpi label="Credit Overdue" value={fmt(s.overdueAmount)} color="#d46b08" accent="#fa8c16"
            sub={`${s.overdueCount ?? 0} invoices`} />
          <Kpi label="Credit Notes" value={fmt(s.creditNoteAmount)} color="#531dab" accent="#722ed1" />
          <Kpi label="Discount" value={fmt(s.discountAmount)} accent="#d9d9d9" />
          <Kpi label="Tax" value={fmt(s.taxAmount)} accent="#d9d9d9" />
        </div>
      )}

      {/* Table */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <Table<SalesRow>
          size="small"
          bordered
          sticky
          loading={loading}
          rowKey={(r) => `${r.salesType}-${r.invoiceId}`}
          columns={columns as any}
          dataSource={rows}
          scroll={{ x: 4000, y: 'calc(100vh - 340px)' }}
          onChange={onTableChange as any}
          pagination={{
            current: page, pageSize: limit, total, size: 'small', showSizeChanger: true,
            pageSizeOptions: ['25', '50', '100', '200', '500'],
            showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
          }}
          summary={() => s ? (
            <Table.Summary fixed>
              <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
                <Table.Summary.Cell index={0} colSpan={10}>Total (all filtered invoices)</Table.Summary.Cell>
                <Table.Summary.Cell index={10} align="right">{fmt(s.netAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={11} align="right">{fmt(s.discountAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={12} align="right">{fmt(s.taxAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={13} align="right">{fmt(s.invoiceTotal)}</Table.Summary.Cell>
                <Table.Summary.Cell index={14} align="right">{fmt(s.receivedAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={15} align="right">{fmt(s.creditNoteAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={16} align="right">{fmt(s.outstandingAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={17} colSpan={20} />
              </Table.Summary.Row>
            </Table.Summary>
          ) : null}
        />
      </div>

      {/* Tracking drawer: cash or credit layout depending on the invoice */}
      <Drawer open={!!track} onClose={() => setTrack(null)} width={560} loading={trackLoading}
        title={track?.invoice ? `Track — ${track.invoice.invoiceNo}` : 'Track'}>
        {track?.invoice && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            {track.type === 'CASH' ? (
              <Descriptions size="small" column={2} bordered>
                <Descriptions.Item label="Customer" span={2}>{track.invoice.customerName}</Descriptions.Item>
                <Descriptions.Item label="Total Amt.">{fmt(track.invoice.invoiceTotal, track.invoice.currency)}</Descriptions.Item>
                <Descriptions.Item label="Received">{fmt(track.invoice.receivedAmount, track.invoice.currency)}</Descriptions.Item>
                <Descriptions.Item label="Collection">
                  <Tag color={COLLECTION_META[track.invoice.collectionStatus]?.color}>
                    {COLLECTION_META[track.invoice.collectionStatus]?.label}
                  </Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Variance">{fmt(track.invoice.variance, track.invoice.currency)}</Descriptions.Item>
                <Descriptions.Item label="Receipt Voucher">{track.invoice.receiptVoucherNo || '—'}</Descriptions.Item>
                <Descriptions.Item label="Cashier">{track.invoice.receivedByCashier || '—'}</Descriptions.Item>
                <Descriptions.Item label="Cash Account" span={2}>{track.invoice.cashAccount || '—'}</Descriptions.Item>
              </Descriptions>
            ) : (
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
                  <Tag color={AGING_META[track.invoice.agingCategory]?.color}>{AGING_META[track.invoice.agingCategory]?.label}</Tag>
                  {track.invoice.daysOverdue > 0 && <Text type="danger">{track.invoice.daysOverdue} days</Text>}
                </Descriptions.Item>
                <Descriptions.Item label="Payment">
                  <Tag color={PAY_META[track.invoice.paymentStatus]?.color}>{PAY_META[track.invoice.paymentStatus]?.label}</Tag>
                </Descriptions.Item>
                <Descriptions.Item label="Credit Limit" span={2}>
                  {track.invoice.creditLimit > 0
                    ? `${fmt(track.invoice.customerOutstanding, track.invoice.currency)} of ${fmt(track.invoice.creditLimit, track.invoice.currency)} used (${track.invoice.creditUtilisation}%)`
                    : 'No limit set'}
                  {' '}
                  <Tag color={LIMIT_META[track.invoice.creditLimitStatus]?.color}>{LIMIT_META[track.invoice.creditLimitStatus]?.label}</Tag>
                </Descriptions.Item>
              </Descriptions>
            )}

            <Timeline items={(track.timeline ?? []).map((e: any) => ({
              color: ['RECEIPT', 'GL_POSTED', 'CASH_RECEIVED'].includes(e.step) ? 'green' : e.step === 'CREDIT_NOTE' ? 'purple' : 'blue',
              children: (
                <>
                  <b>{String(e.step).replace('_', ' ')}</b> <Text type="secondary">{e.at}</Text>
                  <div>{e.detail}</div>
                  {e.by && <Text type="secondary">by {e.by}</Text>}
                </>
              ),
            }))} />

            {(track.receipts?.length ?? 0) > 0 && (
              <Table size="small" bordered pagination={false} rowKey="receiptNo" dataSource={track.receipts}
                title={() => <b>Receipts allocated</b>}
                columns={[
                  { title: 'Receipt', dataIndex: 'receiptNo' },
                  { title: 'Date', dataIndex: 'receiptDate', width: 95, render: formatDate },
                  { title: 'Mode', dataIndex: 'mode', width: 80 },
                  { title: 'Allocated', dataIndex: 'allocatedAmount', align: 'right', width: 105, render: (v: number) => money(v) },
                ]} />
            )}

            {(track.journalLines?.length ?? 0) > 0 && (
              <Table size="small" bordered pagination={false} rowKey={(_, i) => String(i)}
                dataSource={track.journalLines} title={() => <b>Ledger posting</b>}
                columns={[
                  { title: 'Account', render: (_: unknown, l: any) => `${l.accountCode} - ${l.accountName}` },
                  { title: 'Debit', dataIndex: 'debit', align: 'right', width: 100, render: (v: number) => money(v) },
                  { title: 'Credit', dataIndex: 'credit', align: 'right', width: 100, render: (v: number) => money(v) },
                ]} />
            )}
          </Space>
        )}
      </Drawer>
    </div>
  );
}