import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Badge, Button, Card, Descriptions, Divider, Drawer, Empty, Input, InputNumber,
  Row, Select, Segmented, Space, Statistic, Table, Tag, Tooltip, Typography, message,
} from 'antd';
import {
  ClearOutlined, DownloadOutlined, EyeOutlined, FilterOutlined, ReloadOutlined,
  SearchOutlined, WalletOutlined, BankOutlined, FileSearchOutlined,
} from '@ant-design/icons';
import type { ColumnsType, TablePaginationConfig } from 'antd/es/table';
import type { SorterResult } from 'antd/es/table/interface';
import dayjs, { Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import api from '@/lib/api';
import { DateRangeFilter } from '@/components/common/DateRangeFilter';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import { useCompany } from '@/context/CompanyContext';

const { Text } = Typography;
const AP_API = '/ap/purchase-invoices';
const AR_API = '/sales-reports/credit';

type Range = [Dayjs, Dayjs] | null;
type Tab = 'payables' | 'receivables';

interface ApRow {
  id: number;
  invoiceNumber: string;
  proformaInvoiceNumber?: string | null;
  invoiceDate?: string | null;
  supplierId: number | null;
  supplierName: string;
  supplierCategory?: string;
  currency?: string;
  commercialInvoiceAmount?: number;
  totalAmount?: number;
  paidAmount?: number;
  payableAmount?: number;
  currentRequestAmount?: number;
  approvalStatus?: string;
  paymentStatus?: string;
  postingStatus?: string;
  journalEntryId?: number | null;
  bankName?: string | null;
  bankKey?: number | null;
  againstType?: string;
  category?: string;
  status?: string;
  canHold?: boolean;
  sendForApproval?: boolean;
  sentToBank?: string;
  sentToBankDate?: string;
  paymentDate?: string;
  bankReferenceNo?: string;
  swiftCopyId?: string;
  pendingBy?: string;
  reason?: string;
  remark?: string;
  amountNeedToPay?: number;
  partialPaidAmount?: number;
  [key: string]: any;
}

interface ArRow {
  invoiceId: number;
  invoiceNo: string;
  invoiceDate: string;
  dueDate?: string;
  customerName: string;
  customerCode?: string;
  customerCategory?: string;
  department?: string;
  currency?: string;
  totalAmount: number;
  collectedAmount: number;
  creditNoteAmount?: number;
  outstandingAmount: number;
  daysOverdue?: number;
  agingCategory?: string;
  paymentStatus?: string;
  approvalStatus?: string;
  obrStatus?: string;
  [key: string]: any;
}

const dateRangeDefault = (): Range => [dayjs().startOf('month'), dayjs()];
const dateParams = (range: Range) => range ? {
  fromDate: range[0].format('YYYY-MM-DD'),
  toDate: range[1].format('YYYY-MM-DD'),
} : {};

const money = (value: unknown, currency?: string) =>
  formatCurrency(Number(value || 0), { currencyCode: currency || undefined });
const dateText = (value?: string | null) =>
  value && dayjs(value).isValid() ? dayjs(value).format('DD/MM/YYYY') : '—';
const clean = (v: unknown) => v === null || v === undefined || v === '' ? '—' : String(v);
const statusColor = (value?: string) => {
  const s = String(value || '').toUpperCase();
  if (['PAID', 'APPROVED', 'POSTED', 'COMPLETED', 'YES', 'SENT'].includes(s)) return 'success';
  if (['REJECTED', 'CANCELLED', 'FAILED', 'NO'].includes(s)) return 'error';
  if (['PENDING', 'IN_PROCESS', 'PARTIAL', 'ON_HOLD', 'HOLD', 'WAITING'].includes(s)) return 'warning';
  return 'default';
};
const tag = (value?: string) => <Tag color={statusColor(value)} style={{ margin: 0 }}>{clean(value).replace(/_/g, ' ')}</Tag>;

const Kpi: React.FC<{ title: string; value: React.ReactNode; hint?: string; accent?: string }> =
  ({ title, value, hint, accent = '#1677ff' }) => (
    <div style={{ border: '1px solid #e8eaf0', borderLeft: `3px solid ${accent}`, borderRadius: 6, padding: '6px 10px', minWidth: 135, flex: '1 1 135px', background: '#fff' }}>
      <Text type="secondary" style={{ display: 'block', fontSize: 10, textTransform: 'uppercase', lineHeight: 1.3 }}>{title}</Text>
      <div style={{ fontSize: 15, fontWeight: 650, lineHeight: 1.45, color: '#1f2937', fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      {hint && <Text type="secondary" style={{ fontSize: 10 }}>{hint}</Text>}
    </div>
  );

const Field: React.FC<{ label: string; children: React.ReactNode; span?: number }> = ({ label, children }) => (
  <div style={{ minWidth: 125 }}>
    <Text type="secondary" style={{ display: 'block', fontSize: 10, marginBottom: 2 }}>{label}</Text>
    {children}
  </div>
);

const PayablesReceivablesReport: React.FC = () => {
  const company = useCompany();
  const companyKey = company?.company_key ?? undefined;
  const [tab, setTab] = useState<Tab>('payables');
  const [range, setRange] = useState<Range>(dateRangeDefault);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebouncedSearch(search.trim()), 350); return () => clearTimeout(t); }, [search]);
  const [supplierIds, setSupplierIds] = useState<number[]>([]);
  const [category, setCategory] = useState<string>();
  const [currency, setCurrency] = useState<string>();
  const [paymentStatus, setPaymentStatus] = useState<string>();
  const [approvalStatus, setApprovalStatus] = useState<string>();
  const [postingStatus, setPostingStatus] = useState<string>();
  const [queueStatus, setQueueStatus] = useState<string>();
  const [sentToBank, setSentToBank] = useState<string>();
  const [holdStatus, setHoldStatus] = useState<string>();
  const [sendForApproval, setSendForApproval] = useState<string>();
  const [againstType, setAgainstType] = useState<string>();
  const [pendingBy, setPendingBy] = useState('');
  const [partyType, setPartyType] = useState<string>();
  const [departmentKey, setDepartmentKey] = useState<number>();
  const [waitingCategory, setWaitingCategory] = useState<string>();
  const [apFilters, setApFilters] = useState<any>({});
  const [apRows, setApRows] = useState<ApRow[]>([]);
  const [apSummary, setApSummary] = useState<any>({});
  const [apTotal, setApTotal] = useState(0);

  const [arRows, setArRows] = useState<ArRow[]>([]);
  const [arSummary, setArSummary] = useState<any>({});
  const [arTotal, setArTotal] = useState(0);
  const [arFilters, setArFilters] = useState<any>({});
  const [clientIds, setClientIds] = useState<number[]>([]);
  const [departmentIds, setDepartmentIds] = useState<number[]>([]);
  const [customerCategory, setCustomerCategory] = useState<string>();
  const [arPaymentStatus, setArPaymentStatus] = useState<string>();
  const [agingBucket, setAgingBucket] = useState('ALL');
  const [obrStatus, setObrStatus] = useState<string>();
  const [createdBy, setCreatedBy] = useState<number>();
  const [approvedBy, setApprovedBy] = useState<number>();
  const [minOutstanding, setMinOutstanding] = useState<number>();

  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [loading, setLoading] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [apSort, setApSort] = useState<{ field: string; order: 'asc' | 'desc' }>({ field: 'invoiceDate', order: 'desc' });
  const [arSort, setArSort] = useState<{ field: string; order: 'asc' | 'desc' }>({ field: 'invoiceDate', order: 'desc' });

  useEffect(() => {
    api.get(`${AP_API}/filters`, { params: { ...(companyKey ? { companyKey } : {}), includeAllStatuses: true } })
      .then((r) => setApFilters(r.data?.data ?? r.data ?? {}))
      .catch(() => message.error('Unable to load supplier filter options'));
    api.get(`${AR_API}/filters`)
      .then((r) => setArFilters(r.data?.data ?? r.data ?? {}))
      .catch(() => message.error('Unable to load customer filter options'));
  }, [companyKey]);

  const apParams = useMemo(() => ({
    page, limit, companyKey, includeAllStatuses: true,
    supplierIds: supplierIds.length ? supplierIds.join(',') : undefined,
    category, postingStatus,
    paymentStatus,
    queueStatus,
    sentToBank,
    canHold: holdStatus,
    sendForApproval,
    againstType,
    pendingBy: pendingBy.trim() || undefined,
    partyType,
    departmentKey,
    waitingCategory,
    currency,
    search: debouncedSearch || undefined,
    ...dateParams(range),
    sortBy: apSort.field,
    sortOrder: apSort.order,
  }), [page, limit, companyKey, supplierIds, category, postingStatus, paymentStatus, queueStatus, sentToBank, holdStatus, sendForApproval, againstType, pendingBy, partyType, departmentKey, waitingCategory, currency, debouncedSearch, range, apSort]);

  const arParams = useMemo(() => ({
    page, limit,
    ...dateParams(range),
    departmentIds: departmentIds.length ? departmentIds.join(',') : undefined,
    clientIds: clientIds.length ? clientIds.join(',') : undefined,
    customerCategory,
    approvalStatus: approvalStatus || undefined,
    paymentStatus: arPaymentStatus,
    agingBucket,
    obrStatus,
    createdBy,
    approvedBy,
    minOutstanding,
    search: debouncedSearch || undefined,
    sortBy: arSort.field === 'invoiceDate' ? 'INVOICE_DATE' : arSort.field,
    sortOrder: arSort.order,
  }), [page, limit, range, departmentIds, clientIds, customerCategory, approvalStatus, arPaymentStatus, agingBucket, obrStatus, createdBy, approvedBy, minOutstanding, debouncedSearch, arSort]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      if (tab === 'payables') {
        const { data } = await api.get(AP_API, { params: apParams });
        setApRows(Array.isArray(data?.data) ? data.data : []);
        setApSummary(data?.summary ?? {});
        setApTotal(Number(data?.pagination?.total ?? 0));
      } else {
        const { data } = await api.get(AR_API, { params: { ...arParams, asOfDate: todayYmd() } });
        setArRows(Array.isArray(data?.data) ? data.data : []);
        setArSummary(data?.summary ?? {});
        setArTotal(Number(data?.pagination?.total ?? 0));
      }
    } catch (e: any) {
      message.error(e?.response?.data?.message || `Failed to load ${tab} report`);
    } finally { setLoading(false); }
  }, [tab, apParams, arParams]);

  useEffect(() => { void load(); }, [load]);

  const resetFilters = () => {
    setRange(dateRangeDefault()); setSearch('');
    setSupplierIds([]); setCategory(undefined); setCurrency(undefined);
    setPaymentStatus(undefined); setApprovalStatus(undefined); setPostingStatus(undefined);
    setQueueStatus(undefined); setSentToBank(undefined); setHoldStatus(undefined);
    setSendForApproval(undefined); setAgainstType(undefined); setPendingBy(''); setPartyType(undefined); setDepartmentKey(undefined); setWaitingCategory(undefined);
    setClientIds([]); setDepartmentIds([]); setCustomerCategory(undefined);
    setArPaymentStatus(undefined); setAgingBucket('ALL'); setObrStatus(undefined);
    setCreatedBy(undefined); setApprovedBy(undefined); setMinOutstanding(undefined);
    setPage(1);
  };

  const switchTab = (v: string | number) => {
    setTab(v as Tab); setPage(1); setDetail(null);
    setCurrency(undefined); setSearch('');
  };

  const openDetail = async (row: any) => {
    setDetail({ tab, row, payload: null });
    setDetailLoading(true);
    try {
      if (tab === 'payables') {
        const { data } = await api.get(row.partyType === 'AGENT' ? `/agent-invoices/${row.id}` : `/invoice/${row.id}/details`);
        setDetail({ tab, row, payload: data });
      } else {
        const { data } = await api.get(`${AR_API}/${row.invoiceId}/track`, { params: { asOfDate: todayYmd() } });
        setDetail({ tab, row, payload: data?.data ?? data });
      }
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Unable to load invoice details');
    } finally { setDetailLoading(false); }
  };

  const apCurrencyOptions = useMemo(() => {
    const codes = new Set<string>();
    (apFilters?.currencies ?? []).forEach((x: any) => x.code && codes.add(String(x.code)));
    (apSummary?.byCurrency ?? []).forEach((x: any) => x.currency && codes.add(String(x.currency)));
    apRows.forEach((x) => x.currency && codes.add(String(x.currency)));
    return [...codes].sort().map((v) => ({ value: v, label: v }));
  }, [apFilters, apSummary, apRows]);
  const arCurrencyOptions = useMemo(() => {
    const codes = new Set<string>();
    (arFilters?.currencies ?? []).forEach((x: any) => codes.add(typeof x === 'string' ? x : x.code || x.value));
    arRows.forEach((x) => x.currency && codes.add(String(x.currency)));
    return [...codes].filter(Boolean).sort().map((v) => ({ value: v, label: v }));
  }, [arFilters, arRows]);

  const supplierOptions = (apFilters?.suppliers ?? []).map((x: any) => ({ value: Number(x.id), label: `${x.name} (${x.count ?? 0})` }));
  const apDepartmentOptions = (apFilters?.departments ?? []).map((x: any) => ({ value: Number(x.id), label: x.name }));
  const clientOptions = (arFilters?.clients ?? []).map((x: any) => ({ value: Number(x.id), label: x.name }));
  const departmentOptions = (arFilters?.departments ?? []).map((x: any) => ({ value: Number(x.id), label: x.name }));
  const strOptions = (values: string[] = []) => values.map((v) => ({ value: v, label: v.replace(/_/g, ' ') }));
  const userOptions = (values: any[] = []) => values.map((x) => ({ value: Number(x.id), label: x.name }));

  const apColumns: ColumnsType<ApRow> = [
    { title: 'Waiting ID', dataIndex: 'id', width: 88, fixed: 'left', render: (v) => <Text code>{v}</Text> },
    { title: 'SPI / Invoice', width: 145, fixed: 'left', render: (_, r) => <div><Text strong>{r.proformaInvoiceNumber || r.invoiceNumber || '—'}</Text><div><Text type="secondary" style={{ fontSize: 10 }}>{r.invoiceNumber && r.proformaInvoiceNumber ? `CI: ${r.invoiceNumber}` : `Against: ${r.againstType || '—'}`}</Text></div></div> },
    { title: 'Invoice Date', dataIndex: 'invoiceDate', width: 98, render: dateText },
    { title: 'Supplier / Agent', dataIndex: 'supplierName', width: 175, ellipsis: true },
    { title: 'Party Type', dataIndex: 'partyType', width: 95, render: (v) => <Tag color={v === 'AGENT' ? 'orange' : 'blue'}>{clean(v)}</Tag> },
    { title: 'CCY', dataIndex: 'currency', width: 65, align: 'center', render: (v) => <Tag style={{ margin: 0 }}>{clean(v)}</Tag> },
    { title: 'Invoice Total', dataIndex: 'commercialInvoiceAmount', width: 125, align: 'right', render: (v, r) => money(v ?? r.totalAmount, r.currency) },
    { title: 'Paid', dataIndex: 'paidAmount', width: 115, align: 'right', render: (v, r) => <Text style={{ color: '#389e0d' }}>{money(v, r.currency)}</Text> },
    { title: 'Due / Request', width: 135, align: 'right', render: (_, r) => <Text strong>{money(r.currentRequestAmount ?? r.amountNeedToPay ?? r.payableAmount, r.currency)}</Text> },
    { title: 'Approval / Queue', dataIndex: 'approvalStatus', width: 125, render: tag },
    { title: 'Payment Status', dataIndex: 'paymentStatus', width: 140, render: tag },
    { title: 'Posting', dataIndex: 'postingStatus', width: 95, render: tag },
    { title: 'Hold', dataIndex: 'canHold', width: 70, render: (v) => v === true || v === 1 ? <Tag color="warning">Hold</Tag> : <Tag color="success">No</Tag> },
    { title: 'Approval Sent', dataIndex: 'sendForApproval', width: 105, render: (v) => v === true || v === 1 ? 'Yes' : 'No' },
    { title: 'Sent to Bank', dataIndex: 'sentToBank', width: 105, render: (v) => clean(v) },
    { title: 'Bank Ref.', dataIndex: 'bankReferenceNo', width: 130, render: clean },
    { title: 'Payment Date', dataIndex: 'paymentDate', width: 105, render: dateText },
    { title: 'Pending By', dataIndex: 'pendingBy', width: 120, render: clean },
    { title: 'Action', key: 'action', width: 65, fixed: 'right', render: (_, r) => <Tooltip title="View full invoice / payment-waiting details"><Button size="small" type="text" icon={<EyeOutlined />} onClick={() => void openDetail(r)} /></Tooltip> },
  ];

  const arColumns: ColumnsType<ArRow> = [
    { title: 'Invoice No.', dataIndex: 'invoiceNo', width: 145, fixed: 'left', render: (v) => <Text strong>{v}</Text> },
    { title: 'Date', dataIndex: 'invoiceDate', width: 95, render: dateText },
    { title: 'Due Date', dataIndex: 'dueDate', width: 95, render: dateText },
    { title: 'Customer', dataIndex: 'customerName', width: 175, ellipsis: true },
    { title: 'Code', dataIndex: 'customerCode', width: 90 },
    { title: 'Department', dataIndex: 'department', width: 115 },
    { title: 'CCY', dataIndex: 'currency', width: 65, align: 'center', render: (v) => <Tag style={{ margin: 0 }}>{clean(v)}</Tag> },
    { title: 'Invoice Total', dataIndex: 'totalAmount', width: 125, align: 'right', render: (v, r) => money(v, r.currency) },
    { title: 'Collected', dataIndex: 'collectedAmount', width: 115, align: 'right', render: (v, r) => <Text style={{ color: '#389e0d' }}>{money(v, r.currency)}</Text> },
    { title: 'Credit Note', dataIndex: 'creditNoteAmount', width: 115, align: 'right', render: (v, r) => money(v, r.currency) },
    { title: 'Outstanding', dataIndex: 'outstandingAmount', width: 130, align: 'right', render: (v, r) => <Text strong style={{ color: Number(v) > 0 ? '#cf1322' : '#389e0d' }}>{money(v, r.currency)}</Text> },
    { title: 'Age', dataIndex: 'agingCategory', width: 90, render: tag },
    { title: 'Days Overdue', dataIndex: 'daysOverdue', width: 95, align: 'right' },
    { title: 'Payment', dataIndex: 'paymentStatus', width: 105, render: tag },
    { title: 'Approval', dataIndex: 'approvalStatus', width: 105, render: tag },
    { title: 'OBR', dataIndex: 'obrStatus', width: 90, render: tag },
    { title: 'Action', key: 'action', width: 65, fixed: 'right', render: (_, r) => <Tooltip title="View invoice collection tracking"><Button size="small" type="text" icon={<EyeOutlined />} onClick={() => void openDetail(r)} /></Tooltip> },
  ];

  const onTableChange = (p: TablePaginationConfig, _f: unknown, sorter: SorterResult<any> | SorterResult<any>[]) => {
    const s = Array.isArray(sorter) ? sorter[0] : sorter;
    if (s?.field && s.order) {
      const next = { field: String(s.field), order: s.order === 'ascend' ? 'asc' as const : 'desc' as const };
      tab === 'payables' ? setApSort(next) : setArSort(next);
      setPage(1);
    } else {
      setPage(p.current || 1);
      if (p.pageSize && p.pageSize !== limit) { setLimit(p.pageSize); setPage(1); }
    }
  };

  const exportRows = async () => {
    setExporting(true);
    try {
      const exportLimit = 500;
      const base = tab === 'payables' ? { ...apParams, page: 1, limit: exportLimit } : { ...arParams, page: 1, limit: exportLimit };
      const endpoint = tab === 'payables' ? AP_API : AR_API;
      const first = await api.get(endpoint, { params: base });
      const total = Number(first.data?.pagination?.total ?? 0);
      const all: any[] = [...(first.data?.data ?? [])];
      for (let p = 2; p <= Math.ceil(Math.min(total, 10000) / exportLimit); p += 1) {
        const r = await api.get(endpoint, { params: { ...base, page: p } });
        all.push(...(r.data?.data ?? []));
      }
      const sheet = tab === 'payables' ? all.map((r) => ({
        WaitingListId: r.id, PartyType: r.partyType, Party: r.partyName || r.supplierName, InvoiceNumber: r.invoiceNumber, ProformaInvoiceNumber: r.proformaInvoiceNumber,
        InvoiceDate: r.invoiceDate, Supplier: r.supplierName, SupplierCategory: r.supplierCategory, Currency: r.currency,
        InvoiceTotal: r.commercialInvoiceAmount ?? r.totalAmount, Paid: r.paidAmount,
        CurrentRequest: r.currentRequestAmount ?? r.amountNeedToPay, Payable: r.payableAmount,
        ApprovalStatus: r.approvalStatus, QueueStatus: r.status, PaymentStatus: r.paymentStatus,
        PostingStatus: r.postingStatus, CanHold: r.canHold, SendForApproval: r.sendForApproval,
        SentToBank: r.sentToBank, SentToBankDate: r.sentToBankDate, PaymentDate: r.paymentDate,
        BankReference: r.bankReferenceNo, SwiftCopy: r.swiftCopyId, PendingBy: r.pendingBy,
        Reason: r.reason, Remark: r.remark,
      })) : all.map((r) => ({
        InvoiceNumber: r.invoiceNo, InvoiceDate: r.invoiceDate, DueDate: r.dueDate,
        Customer: r.customerName, CustomerCode: r.customerCode, Department: r.department, Currency: r.currency,
        Total: r.totalAmount, Collected: r.collectedAmount, CreditNote: r.creditNoteAmount,
        Outstanding: r.outstandingAmount, DaysOverdue: r.daysOverdue, Aging: r.agingCategory,
        PaymentStatus: r.paymentStatus, ApprovalStatus: r.approvalStatus, OBRStatus: r.obrStatus,
      }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheet), tab === 'payables' ? 'Payables Waiting List' : 'Receivables');
      XLSX.writeFile(wb, `${tab}-invoice-report-${todayYmd()}.xlsx`);
      if (total > all.length) message.warning(`Exported ${all.length} of ${total} matching records (10,000 row safety limit).`);
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Export failed');
    } finally { setExporting(false); }
  };

  const supplierStatusOptions = [
    { value: 'READY_FOR_PAYMENT', label: 'Ready for payment' },
    { value: 'PAYMENT_CREATED', label: 'Payment voucher created' },
    { value: 'BANK_SLIP_CREATED', label: 'Bank slip created' },
    { value: 'OVP_SENT', label: 'Sent to bank' },
    { value: 'IN_PROCESS', label: 'In process' },
    { value: 'PAID', label: 'Paid' },
    { value: 'REJECTED_FROM_BANK', label: 'Rejected by bank' },
  ];

  const apCurrencySummary = apSummary?.byCurrency ?? [];
  const arCurrencySummary = useMemo(() => {
    const map = new Map<string, { total: number; collected: number; outstanding: number }>();
    arRows.forEach((r) => {
      const c = r.currency || '—';
      const prev = map.get(c) || { total: 0, collected: 0, outstanding: 0 };
      prev.total += Number(r.totalAmount || 0); prev.collected += Number(r.collectedAmount || 0);
      prev.outstanding += Number(r.outstandingAmount || 0); map.set(c, prev);
    });
    return [...map.entries()].map(([currencyCode, v]) => ({ currency: currencyCode, ...v }));
  }, [arRows]);

  const activeCount = [
    !!search, (tab === 'payables' && !!currency), !!range, tab === 'payables' ? !!(supplierIds.length || category || paymentStatus || postingStatus || queueStatus || sentToBank || holdStatus || sendForApproval || againstType || pendingBy || partyType || departmentKey || waitingCategory)
      : !!(clientIds.length || departmentIds.length || customerCategory || arPaymentStatus || agingBucket !== 'ALL' || obrStatus || createdBy || approvedBy || minOutstanding),
  ].filter(Boolean).length;

  return (
    <div className="flex flex-col h-full min-h-0 bg-[#f7f8fa] overflow-hidden">
      <div className="flex-shrink-0 bg-white border-b px-3 py-2">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 min-w-0">
            <span className="flex items-center justify-center rounded-md bg-blue-50 text-blue-700 w-7 h-7"><FileSearchOutlined /></span>
            <div>
              <Text strong style={{ fontSize: 14, lineHeight: 1.2 }}>Payables & Receivables</Text>
              <div><Text type="secondary" style={{ fontSize: 10 }}>Invoice register · payment waiting list · collections · foreign currencies</Text></div>
            </div>
          </div>
          <div style={{ flex: 1 }} />
          <Badge count={activeCount} size="small" offset={[-2, 2]}>
            <Button size="small" icon={<FilterOutlined />} onClick={resetFilters}>Reset filters</Button>
          </Badge>
          <Button size="small" icon={<ReloadOutlined />} onClick={() => void load()} loading={loading}>Refresh</Button>
          <Button size="small" type="primary" icon={<DownloadOutlined />} onClick={() => void exportRows()} loading={exporting}>Export Excel</Button>
        </div>
      </div>

      <div className="flex-shrink-0 px-3 pt-2">
        <Segmented
          size="small"
          value={tab}
          onChange={switchTab}
          options={[
            { label: <span><WalletOutlined /> Payables <Text type="secondary" style={{ fontSize: 10 }}>· Payment Waiting List</Text></span>, value: 'payables' },
            { label: <span><BankOutlined /> Receivables</span>, value: 'receivables' },
          ]}
        />
      </div>

      <div className="flex-shrink-0 px-3 pt-2">
        <Card size="small" bodyStyle={{ padding: '8px 10px' }}>
          <div className="flex flex-wrap items-end gap-x-2 gap-y-2">
            <Field label="Invoice date range">
              <DateRangeFilter value={range} onChange={(v) => { setRange(v as Range); setPage(1); }} style={{ width: 235 }} />
            </Field>
            {tab === 'payables' ? (
              <Field label="Invoice currency">
                <Select allowClear showSearch optionFilterProp="label" size="small" style={{ width: 105 }} placeholder="All CCY"
                  value={currency} onChange={(v) => { setCurrency(v); setPage(1); }} options={apCurrencyOptions} />
              </Field>
            ) : (
              <Field label="Invoice currency">
                <Tag style={{ margin: 0 }}>{clean(arFilters?.currency || arRows[0]?.currency || 'Local currency')}</Tag>
              </Field>
            )}
            {tab === 'payables' ? <>
              <Field label="Party type">
                <Select allowClear size="small" style={{ width: 105 }} placeholder="All parties" value={partyType}
                  onChange={(v) => { setPartyType(v); setPage(1); }}
                  options={[{ value: 'SUPPLIER', label: 'Supplier' }, { value: 'AGENT', label: 'Agent' }]} />
              </Field>
              <Field label="Supplier">
                <Select mode="multiple" allowClear showSearch optionFilterProp="label" maxTagCount={1} size="small" style={{ width: 190 }}
                  placeholder="All suppliers" value={supplierIds} onChange={(v) => { setSupplierIds(v); setPage(1); }}
                  options={supplierOptions} />
              </Field>
              <Field label="Supplier type">
                <Select allowClear size="small" style={{ width: 125 }} placeholder="All types" value={category}
                  onChange={(v) => { setCategory(v); setPage(1); }}
                  options={[{ value: 'domestic', label: 'Domestic' }, { value: 'international', label: 'International' }]} />
              </Field>
              <Field label="Request category">
                <Select allowClear size="small" style={{ width: 130 }} placeholder="All categories" value={waitingCategory}
                  onChange={(v) => { setWaitingCategory(v); setPage(1); }} options={strOptions(apFilters?.categories ?? [])} />
              </Field>
              <Field label="Department">
                <Select allowClear showSearch optionFilterProp="label" size="small" style={{ width: 140 }} placeholder="All departments"
                  value={departmentKey} onChange={(v) => { setDepartmentKey(v); setPage(1); }} options={apDepartmentOptions} />
              </Field>
              <Field label="Payment status">
                <Select allowClear showSearch size="small" style={{ width: 155 }} placeholder="All payment states" value={paymentStatus}
                  onChange={(v) => { setPaymentStatus(v); setPage(1); }} options={supplierStatusOptions} />
              </Field>
              <Field label="Waiting-list status">
                <Select allowClear size="small" style={{ width: 145 }} placeholder="All statuses" value={queueStatus}
                  onChange={(v) => { setQueueStatus(v); setPage(1); }}
                  options={strOptions(['PENDING', 'PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'ON_HOLD', 'CANCELLED'])} />
              </Field>
              <Field label="Posting">
                <Select allowClear size="small" style={{ width: 105 }} placeholder="All" value={postingStatus}
                  onChange={(v) => { setPostingStatus(v); setPage(1); }}
                  options={[{ value: 'POSTED', label: 'Posted' }, { value: 'NOT_POSTED', label: 'Not posted' }]} />
              </Field>
              <Field label="Sent to bank">
                <Select allowClear size="small" style={{ width: 105 }} placeholder="All" value={sentToBank}
                  onChange={(v) => { setSentToBank(v); setPage(1); }}
                  options={[{ value: 'YES', label: 'Yes' }, { value: 'NO', label: 'No' }]} />
              </Field>
              <Field label="On hold">
                <Select allowClear size="small" style={{ width: 95 }} placeholder="All" value={holdStatus}
                  onChange={(v) => { setHoldStatus(v); setPage(1); }}
                  options={[{ value: '1', label: 'On hold' }, { value: '0', label: 'Not held' }]} />
              </Field>
              <Field label="Approval requested">
                <Select allowClear size="small" style={{ width: 125 }} placeholder="All" value={sendForApproval}
                  onChange={(v) => { setSendForApproval(v); setPage(1); }}
                  options={[{ value: '1', label: 'Requested' }, { value: '0', label: 'Not requested' }]} />
              </Field>
              <Field label="Against type">
                <Select allowClear size="small" style={{ width: 100 }} placeholder="All" value={againstType}
                  onChange={(v) => { setAgainstType(v); setPage(1); }}
                  options={strOptions(apFilters?.againstTypes ?? ['SPI', 'CI', 'AGENT_INVOICE'])} />
              </Field>
              <Field label="Pending with">
                <Input allowClear size="small" style={{ width: 125 }} placeholder="User / team" value={pendingBy}
                  onChange={(e) => { setPendingBy(e.target.value); setPage(1); }} />
              </Field>
            </> : <>
              <Field label="Customer">
                <Select mode="multiple" allowClear showSearch optionFilterProp="label" maxTagCount={1} size="small" style={{ width: 190 }}
                  placeholder="All customers" value={clientIds} onChange={(v) => { setClientIds(v); setPage(1); }}
                  options={clientOptions} />
              </Field>
              <Field label="Department">
                <Select mode="multiple" allowClear showSearch optionFilterProp="label" maxTagCount={1} size="small" style={{ width: 155 }}
                  placeholder="All departments" value={departmentIds} onChange={(v) => { setDepartmentIds(v); setPage(1); }}
                  options={departmentOptions} />
              </Field>
              <Field label="Customer type">
                <Select allowClear size="small" style={{ width: 120 }} placeholder="All" value={customerCategory}
                  onChange={(v) => { setCustomerCategory(v); setPage(1); }} options={strOptions(arFilters?.customerCategories ?? [])} />
              </Field>
              <Field label="Payment status">
                <Select allowClear size="small" style={{ width: 115 }} placeholder="All" value={arPaymentStatus}
                  onChange={(v) => { setArPaymentStatus(v); setPage(1); }}
                  options={strOptions(['PAID', 'PARTIAL', 'UNPAID', 'NOT_APPROVED'])} />
              </Field>
              <Field label="Aging">
                <Select size="small" style={{ width: 115 }} value={agingBucket}
                  onChange={(v) => { setAgingBucket(v); setPage(1); }}
                  options={strOptions(['ALL', 'OVERDUE', 'NOT_DUE', 'D1_30', 'D31_60', 'D61_90', 'D90_PLUS', 'SETTLED'])} />
              </Field>
              <Field label="Approval">
                <Select allowClear size="small" style={{ width: 110 }} placeholder="All" value={approvalStatus}
                  onChange={(v) => { setApprovalStatus(v); setPage(1); }}
                  options={strOptions(arFilters?.approvalStatuses ?? ['APPROVED', 'PENDING', 'REJECTED'])} />
              </Field>
              <Field label="OBR status">
                <Select allowClear size="small" style={{ width: 110 }} placeholder="All" value={obrStatus}
                  onChange={(v) => { setObrStatus(v); setPage(1); }} options={strOptions(arFilters?.obrStatuses ?? [])} />
              </Field>
              <Field label="Min outstanding">
                <InputNumber size="small" min={0} style={{ width: 125 }} placeholder="Amount" value={minOutstanding}
                  onChange={(v) => { setMinOutstanding(v ?? undefined); setPage(1); }} />
              </Field>
              <Field label="Created by">
                <Select allowClear showSearch optionFilterProp="label" size="small" style={{ width: 125 }} placeholder="Any user"
                  value={createdBy} onChange={(v) => { setCreatedBy(v); setPage(1); }} options={userOptions(arFilters?.createdBy)} />
              </Field>
              <Field label="Approved by">
                <Select allowClear showSearch optionFilterProp="label" size="small" style={{ width: 125 }} placeholder="Any user"
                  value={approvedBy} onChange={(v) => { setApprovedBy(v); setPage(1); }} options={userOptions(arFilters?.approvedBy)} />
              </Field>
            </>}
            <Field label="Invoice / party search">
              <Input allowClear size="small" style={{ width: 190 }} placeholder="Invoice no. or party"
                prefix={<SearchOutlined />} value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }}
                onPressEnter={() => void load()} />
            </Field>
            <Button size="small" icon={<ClearOutlined />} onClick={resetFilters}>Clear</Button>
          </div>
          {tab === 'payables' && <div className="mt-2"><Text type="secondary" style={{ fontSize: 10 }}><Badge status="processing" /> Payables are sourced from <Text code>payment_waiting_list</Text> via the purchase-invoices API. Currency amounts remain in their original invoice currency; no cross-currency sum is calculated.</Text></div>}
        </Card>
      </div>

      <div className="flex-shrink-0 px-3 pt-2">
        {tab === 'payables' ? (
          <div className="flex flex-wrap gap-2">
            <Kpi title="Invoices in queue" value={apSummary.totalCount ?? apTotal} accent="#1677ff" />
            <Kpi title="Unpaid / pending" value={apSummary.unpaidCount ?? '—'} accent="#fa8c16" />
            <Kpi title="Paid" value={apSummary.paidCount ?? '—'} accent="#52c41a" />
            <Kpi title="Not posted" value={apSummary.notPostedCount ?? '—'} accent="#722ed1" />
            <Kpi title="Currencies" value={apCurrencySummary.length} hint="Separate currency balances" accent="#13c2c2" />
          </div>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Kpi title="Invoices" value={arSummary.invoiceCount ?? arTotal} accent="#1677ff" />
            <Kpi title="Customers" value={arSummary.customerCount ?? '—'} accent="#13c2c2" />
            <Kpi title="Overdue invoices" value={arSummary.overdueCount ?? '—'} accent="#cf1322" />
            <Kpi title="Collection rate" value={arSummary.collectionRate != null ? `${Number(arSummary.collectionRate).toFixed(1)}%` : '—'} accent="#52c41a" />
            <Kpi title="Currencies" value={arCurrencyOptions.length} hint="Shown in original currency" accent="#fa8c16" />
          </div>
        )}
      </div>

      {tab === 'payables' && apCurrencySummary.length > 0 && (
        <div className="flex-shrink-0 px-3 pt-2">
          <Card size="small" bodyStyle={{ padding: '5px 9px' }}>
            <div className="flex items-center gap-2 flex-wrap">
              <Text strong style={{ fontSize: 11 }}>Payables by currency</Text>
              {apCurrencySummary.map((x: any) => (
                <Tag key={x.currency} style={{ margin: 0, padding: '2px 7px', fontVariantNumeric: 'tabular-nums' }}>
                  <b>{x.currency}</b> · Invoice {money(x.totalAmount, x.currency)} · Paid {money(x.paidAmount, x.currency)} · Outstanding {money(x.unpaidAmount, x.currency)}
                </Tag>
              ))}
            </div>
          </Card>
        </div>
      )}
      {tab === 'receivables' && arCurrencySummary.length > 0 && (
        <div className="flex-shrink-0 px-3 pt-2">
          <Card size="small" bodyStyle={{ padding: '5px 9px' }}>
            <div className="flex items-center gap-2 flex-wrap">
              <Text strong style={{ fontSize: 11 }}>Current page currency breakdown</Text>
              {arCurrencySummary.map((x) => (
                <Tag key={x.currency} style={{ margin: 0, padding: '2px 7px' }}>
                  <b>{x.currency}</b> · Invoice {money(x.total, x.currency)} · Collected {money(x.collected, x.currency)} · Due {money(x.outstanding, x.currency)}
                </Tag>
              ))}
            </div>
          </Card>
        </div>
      )}

      <div className="flex-1 min-h-0 px-3 py-2 overflow-hidden">
        <Card size="small" bodyStyle={{ padding: 0 }} className="h-full">
          <Table
            size="small" bordered sticky loading={loading}
            rowKey={tab === 'payables' ? 'id' : 'invoiceId'}
            columns={(tab === 'payables' ? apColumns : arColumns) as ColumnsType<any>}
            dataSource={tab === 'payables' ? apRows : arRows}
            onChange={onTableChange as any}
            scroll={{ x: tab === 'payables' ? 2200 : 1900, y: 'calc(100vh - 355px)' }}
            pagination={{
              current: page, pageSize: limit, total: tab === 'payables' ? apTotal : arTotal,
              size: 'small', showSizeChanger: true, pageSizeOptions: ['25', '50', '100', '200'],
              showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
            }}
            locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={loading ? 'Loading report…' : 'No invoices match the selected filters'} /> }}
          />
        </Card>
      </div>

      <Drawer
        title={detail?.tab === 'payables' ? 'Payment Waiting List · Invoice Details' : 'Receivable Invoice · Collection Tracking'}
        width={Math.min(760, window.innerWidth - 24)}
        open={!!detail} onClose={() => setDetail(null)} loading={detailLoading}
        extra={<Button size="small" icon={<ReloadOutlined />} onClick={() => detail?.row && void openDetail(detail.row)}>Reload</Button>}
      >
        {detail && <>
          <Descriptions size="small" bordered column={2}>
            {(detail.tab === 'payables' ? [
              ['Payment Waiting ID', detail.row.id], ['Invoice No.', detail.row.invoiceNumber],
              ['Proforma No.', detail.row.proformaInvoiceNumber], ['Invoice Date', dateText(detail.row.invoiceDate)],
              ['Party', detail.row.partyName || detail.row.supplierName], ['Party Type', detail.row.partyType], ['Supplier Category', detail.row.supplierCategory],
              ['Currency', detail.row.currency], ['Currency Key', detail.row.currencyKey],
              ['Against Type', detail.row.againstType], ['Category', detail.row.category],
              ['Invoice Total', money(detail.row.commercialInvoiceAmount ?? detail.row.totalAmount, detail.row.currency)],
              ['Amount to Pay', money(detail.row.amountNeedToPay ?? detail.row.currentRequestAmount, detail.row.currency)],
              ['Partial Paid', money(detail.row.partialPaidAmount, detail.row.currency)],
              ['Credit Amount', money(detail.row.creditAmount, detail.row.currency)],
              ['Tax Amount', money(detail.row.taxAmount, detail.row.currency)],
              ['Payment Terms', detail.row.paymentTerms], ['Order For', detail.row.orderFor],
              ['License Number', detail.row.licenseNumber], ['Payment Status', detail.row.paymentStatus],
              ['Queue Status', detail.row.status], ['Approval Requested', detail.row.sendForApproval ? 'Yes' : 'No'],
              ['Can Hold', detail.row.canHold ? 'Yes' : 'No'], ['Sent to Bank', detail.row.sentToBank],
              ['Sent to Bank Date', dateText(detail.row.sentToBankDate)], ['Payment Date', dateText(detail.row.paymentDate)],
              ['Bank Reference', detail.row.bankReferenceNo], ['SWIFT Copy ID', detail.row.swiftCopyId],
              ['SWIFT Updated', dateText(detail.row.swiftCopyUpdatedDate)], ['Pending By', detail.row.pendingBy],
              ['Department Key', detail.row.departmentKey], ['Forwarding Agent Key', detail.row.forwardingAgentKey],
              ['Company Key', detail.row.companyKey], ['Created At', dateText(detail.row.createdAt)],
              ['Updated At', dateText(detail.row.updatedAt)], ['Merged', detail.row.merged ? 'Yes' : 'No'],
              ['Merged Parent ID', detail.row.mergedParentId], ['User ID', detail.row.userId],
              ['Field', detail.row.field], ['Email Heading', detail.row.emailHeading],
              ['Reason', detail.row.reason], ['Remark', detail.row.remark],
            ] : [
              ['Invoice No.', detail.row.invoiceNo], ['Invoice Date', dateText(detail.row.invoiceDate)],
              ['Due Date', dateText(detail.row.dueDate)], ['Customer', detail.row.customerName],
              ['Customer Code', detail.row.customerCode], ['Department', detail.row.department],
              ['Currency', detail.row.currency], ['Invoice Total', money(detail.row.totalAmount, detail.row.currency)],
              ['Collected', money(detail.row.collectedAmount, detail.row.currency)],
              ['Credit Note', money(detail.row.creditNoteAmount, detail.row.currency)],
              ['Outstanding', money(detail.row.outstandingAmount, detail.row.currency)],
              ['Payment Status', detail.row.paymentStatus], ['Approval', detail.row.approvalStatus],
              ['OBR Status', detail.row.obrStatus], ['Aging', detail.row.agingCategory],
            ]).map(([label, value]) => <Descriptions.Item key={String(label)} label={String(label)}>{clean(value)}</Descriptions.Item>)}
          </Descriptions>
          {detail.payload && <><Divider orientation="left">Source detail / workflow payload</Divider><pre style={{ maxHeight: 360, overflow: 'auto', background: '#f6f8fa', padding: 10, borderRadius: 6, fontSize: 11 }}>{JSON.stringify(detail.payload, null, 2)}</pre></>}
        </>}
      </Drawer>
    </div>
  );
};

export default PayablesReceivablesReport;
