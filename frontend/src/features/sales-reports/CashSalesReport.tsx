// frontend/src/features/sales-reports/CashSalesReport.tsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import api from '@/lib/api';
import {
  Button, DatePicker, Descriptions, Drawer, Input, Select, Space,
  Table, Tag, Timeline, Tooltip, Typography, message,
} from 'antd';
import { DownloadOutlined, ReloadOutlined, ClearOutlined, SearchOutlined, FilePdfOutlined } from '@ant-design/icons';
import { useSalesDocumentPrint } from '@/components/common/pdf/useSalesDocumentPrint';
import type { ColumnsType } from 'antd/es/table';
import dayjs, { Dayjs } from 'dayjs';
import * as XLSX from 'xlsx';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;
const API = '/sales-reports/cash';

type Status = 'RECEIVED' | 'PENDING_RECEIPT' | 'NOT_APPROVED';

interface Row {
  invoiceId: number; invoiceNo: string; invoiceDate: string; department: string;
  customerCode: string; customerName: string; customerType: string; currency: string;
  grossAmount: number; discountAmount: number; netSales: number; taxAmount: number;
  invoiceTotal: number; receivedAmount: number; outstandingAmount: number; variance: number;
  approvalStatus: string; approvedBy: string; approvedDate: string; createdBy: string;
  collectionStatus: Status; receiptVoucherNo: string; receiptDate: string; receivedFrom: string;
  receivedByCashier: string; cashAccount: string; daysToCollect: number | null;
  glPosted: boolean; journalEntryId: number | null; obrStatus: string; obrInvoiceNo: string;
}

interface Summary {
  invoiceCount: number; grossAmount: number; discountAmount: number; netSales: number;
  taxAmount: number; invoiceTotal: number; receivedCount: number; receivedAmount: number;
  pendingCount: number; pendingAmount: number; notApprovedCount: number; notApprovedAmount: number;
}

interface Opt { id: number; name: string }

interface Filters {
  departments: Opt[]; clients: Opt[];
  createdBy: Opt[]; receivedBy: Opt[];
}

interface Q {
  departmentIds: number[]; clientIds: number[];
  collectionStatus?: string;
  createdBy?: number; receivedBy?: number; search: string;
  invoiceDateRange: [string, string] | null;
}

const createDefaultQ = (): Q => {
  const today = dayjs().format('YYYY-MM-DD');
  return {
    departmentIds: [],
    clientIds: [],
    search: '',
    invoiceDateRange: [today, today],
  };
};

const fmt = (v: number, currencyCode?: string) =>
  formatCurrency(v, { currencyCode });
const money = (v: number, currencyCode?: string) =>
  Math.abs(v) < 0.005 ? <span style={{ color: '#d9d9d9' }}>—</span> : fmt(v, currencyCode);
const formatDate = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format('DD MM YYYY') : v || '—';

const STATUS_TAG: Record<Status, { color: string; label: string }> = {
  RECEIVED: { color: 'success', label: 'Received' },
  PENDING_RECEIPT: { color: 'warning', label: 'Pending Receipt' },
  NOT_APPROVED: { color: 'default', label: 'Not Approved' },
};

function toParams(q: Q) {
  const p: Record<string, any> = {};
  if (q.departmentIds.length) p.departmentIds = q.departmentIds.join(',');
  if (q.clientIds.length) p.clientIds = q.clientIds.join(',');
  (['collectionStatus', 'createdBy', 'receivedBy'] as const).forEach((k) => {
    if (q[k] !== undefined && q[k] !== null && q[k] !== '') p[k] = q[k];
  });
  if (q.invoiceDateRange) {
    p.fromDate = q.invoiceDateRange[0];
    p.toDate = q.invoiceDateRange[1];
  }
  if (q.search.trim()) p.search = q.search.trim();
  return p;
}

const KpiItem: React.FC<{ label: string; value: string; sub?: string; color?: string }> = ({ label, value, sub, color }) => (
  <div className="flex flex-col px-2.5 py-1 bg-white border rounded" style={{ minWidth: 115, flex: '1 1 auto' }}>
    <Text type="secondary" style={{ fontSize: 10, textTransform: 'uppercase', lineHeight: 1.2 }}>{label}</Text>
    <div className="tabular-nums" style={{ fontSize: 14, fontWeight: 600, color, lineHeight: 1.3 }}>{value}</div>
    {sub && <Text type="secondary" style={{ fontSize: 10, lineHeight: 1.1 }}>{sub}</Text>}
  </div>
);

export const CashSalesReport: React.FC = () => {
  const { print: printSalesInvoice, printingId } = useSalesDocumentPrint();
  const [q, setQ] = useState<Q>(createDefaultQ);
  const [applied, setApplied] = useState<Q>(createDefaultQ);
  const [searchRaw, setSearchRaw] = useState('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [filters, setFilters] = useState<Filters | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [summary, setSummary] = useState<Summary | null>(null);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(50);
  const [total, setTotal] = useState(0);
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
      const r = await api.get(API, { params: { ...toParams(applied), page, limit } });
      setRows(r.data.data); setSummary(r.data.summary); setTotal(r.data.pagination.total);
    } catch (e: any) {
      message.error(e?.response?.data?.message || 'Failed to load cash sales report');
    } finally { setLoading(false); }
  }, [applied, page, limit]);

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

  const rangeVal = (range: [string, string] | null): [Dayjs, Dayjs] | null =>
    range ? [dayjs(range[0]), dayjs(range[1])] : null;
  const setInvoiceDateRange = (dates: null | (Dayjs | null)[]) =>
    set('invoiceDateRange', dates && dates[0] && dates[1]
      ? [dates[0].format('YYYY-MM-DD'), dates[1].format('YYYY-MM-DD')]
      : null);

  const clear = () => {
    const defaultQ = createDefaultQ();
    setQ(defaultQ);
    setApplied(defaultQ);
    setSearchRaw('');
    setPage(1);
  };
  const activeCount = useMemo(() => {
    const today = dayjs().format('YYYY-MM-DD');
    return (Object.entries(q) as [keyof Q, any][]).filter(([key, value]) => {
      if (key === 'invoiceDateRange') {
        return !Array.isArray(value) || value[0] !== today || value[1] !== today;
      }
      return Array.isArray(value) ? value.length > 0 : !!value;
    }).length;
  }, [q]);

  const doExport = async () => {
    setExporting(true);
    try {
      const exportPageSize = 500;
      const firstPage = await api.get(API, {
        params: { ...toParams(applied), page: 1, limit: exportPageSize },
      });
      const total = Number(firstPage.data.pagination?.total ?? firstPage.data.data?.length ?? 0);
      const exportCount = Math.min(total, 10000);
      const data: Row[] = (firstPage.data.data ?? []).slice(0, exportCount);

      for (let pageNumber = 2; pageNumber <= Math.ceil(exportCount / exportPageSize); pageNumber += 1) {
        const pageResult = await api.get(API, {
          params: { ...toParams(applied), page: pageNumber, limit: exportPageSize },
        });
        data.push(...(pageResult.data.data ?? []));
      }

      const sheetData = data.map((row, idx) => ({
        '#': idx + 1,
        'Date': formatDate(row.invoiceDate),
        'Invoice No': row.invoiceNo,
        'Customer Code': row.customerCode,
        'Customer Name': row.customerName,
        'Type': row.customerType,
        'Department': row.department,
        'Currency': row.currency,
        'Gross': row.grossAmount,
        'Discount': row.discountAmount,
        'Tax': row.taxAmount,
        'Net Sales': row.netSales,
        'Invoice Total': row.invoiceTotal,
        'Received': row.receivedAmount,
        'Outstanding': row.outstandingAmount,
        'Variance': row.variance,
        'Collection Status': STATUS_TAG[row.collectionStatus]?.label || row.collectionStatus,
        'Approval Status': row.approvalStatus,
        'Receipt Voucher': row.receiptVoucherNo || '',
        'Receipt Date': formatDate(row.receiptDate),
        'Days to Collect': row.daysToCollect ?? '',
        'Received From': row.receivedFrom || '',
        'Cashier': row.receivedByCashier || '',
        'Cash Account': row.cashAccount || '',
        'OBR Status': row.obrStatus || '',
        'Created By': row.createdBy || '',
        'Approved By': row.approvedBy || '',
      }));

      const worksheet = XLSX.utils.json_to_sheet(sheetData);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, 'Cash Sales');
      XLSX.writeFile(workbook, `cash-sales-report_${dayjs().format('YYYY-MM-DD')}.xlsx`);
    } catch {
      message.error('Export failed');
    } finally {
      setExporting(false);
    }
  };

  const openTrack = async (id: number) => {
    setTrack({ loading: true }); setTrackLoading(true);
    try { setTrack((await api.get(`${API}/${id}/track`)).data.data); }
    catch { message.error('Failed to load invoice tracking'); setTrack(null); }
    finally { setTrackLoading(false); }
  };

  const opts = (l: Opt[] = []) => l.map((o) => ({ value: o.id, label: o.name }));
  const columns: ColumnsType<Row> = [
    { title: '#', width: 45, fixed: 'left', render: (_: unknown, __: Row, i: number) => (page - 1) * limit + i + 1 },
    { title: 'Date', dataIndex: 'invoiceDate', width: 95, fixed: 'left', render: formatDate },
    {
      title: 'Invoice No', dataIndex: 'invoiceNo', width: 140, fixed: 'left',
      render: (v: string, r) => <a onClick={() => openTrack(r.invoiceId)}>{v}</a>,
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
    // { title: 'Cust. Code', dataIndex: 'customerCode', width: 85 },
    { title: 'Customer', dataIndex: 'customerName', width: 185, ellipsis: true },
    { title: 'Type', dataIndex: 'customerType', width: 85 },
    { title: 'Department', dataIndex: 'department', width: 115, ellipsis: true },
    { title: 'Cur.', dataIndex: 'currency', width: 55 },
    { title: 'Gross', dataIndex: 'grossAmount', width: 110, align: 'right', render: (v, r) => money(v, r.currency) },
    { title: 'Discount', dataIndex: 'discountAmount', width: 100, align: 'right', render: (v, r) => money(v, r.currency) },
    { title: 'Tax', dataIndex: 'taxAmount', width: 100, align: 'right', render: (v, r) => money(v, r.currency) },
    { title: 'Net Sales', dataIndex: 'netSales', width: 110, align: 'right', render: (v, r) => money(v, r.currency) },
    { title: 'Invoice Total', dataIndex: 'invoiceTotal', width: 120, align: 'right', render: (v: number, r) => <b>{fmt(v, r.currency)}</b> },
    {
      title: 'Received', dataIndex: 'receivedAmount', width: 110, align: 'right',
      render: (v: number, r) => <span style={{ color: v ? '#237804' : undefined }}>{money(v, r.currency)}</span>,
    },
    {
      title: 'Outstanding', dataIndex: 'outstandingAmount', width: 110, align: 'right',
      render: (v: number, r) => <span style={{ color: v ? '#cf1322' : undefined }}>{money(v, r.currency)}</span>,
    },
    {
      title: 'Variance', dataIndex: 'variance', width: 95, align: 'right',
      render: (v: number, r) => (Math.abs(v) < 0.005 ? <span style={{ color: '#d9d9d9' }}>—</span> : <Text type="danger">{fmt(v, r.currency)}</Text>),
    },
    {
      title: 'Collection', dataIndex: 'collectionStatus', width: 125,
      render: (s: Status) => <Tag style={{ margin: 0 }} color={STATUS_TAG[s].color}>{STATUS_TAG[s].label}</Tag>,
    },
    { title: 'Approval', dataIndex: 'approvalStatus', width: 95 },
    { title: 'Receipt Voucher', dataIndex: 'receiptVoucherNo', width: 140 },
    { title: 'Receipt Date', dataIndex: 'receiptDate', width: 105, render: formatDate },
    { title: 'Days', dataIndex: 'daysToCollect', width: 55, align: 'right', render: (v: number | null) => v ?? '—' },
    { title: 'Received From', dataIndex: 'receivedFrom', width: 150, ellipsis: true },
    { title: 'Cashier', dataIndex: 'receivedByCashier', width: 130, ellipsis: true },
    { title: 'Cash Account', dataIndex: 'cashAccount', width: 165, ellipsis: true },
    { title: 'OBR', dataIndex: 'obrStatus', width: 85 },
    { title: 'Created By', dataIndex: 'createdBy', width: 130, ellipsis: true },
    { title: 'Approved By', dataIndex: 'approvedBy', width: 130, ellipsis: true },
  ];

  const s = summary;
  return (
    <div className="flex flex-col h-full bg-white overflow-hidden">
      {/* Compact Header & Filter Bar */}
      <div className="flex-shrink-0 border-b" style={{ padding: '6px 10px' }}>
        <div className="flex items-center gap-2 mb-1.5">
          <Text strong style={{ fontSize: 14 }}>Cash Sales Report</Text>
          <div style={{ flex: 1 }} />
          <Button size="small" icon={<ReloadOutlined />} onClick={load} loading={loading}>Refresh</Button>
          <Button
            size="small"
            type="primary"
            icon={<DownloadOutlined />}
            onClick={doExport}
            loading={exporting}
            disabled={!rows.length}
          >
            Export XLSX
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <DatePicker.RangePicker size="small" style={{ width: 215 }} format="DD-MM-YYYY"
            placeholder={['Invoice from', 'Invoice to']}
            value={rangeVal(q.invoiceDateRange)} onChange={setInvoiceDateRange} />
          <Select size="small" mode="multiple" maxTagCount={1} allowClear placeholder="Department" style={{ width: 155 }}
            value={q.departmentIds} onChange={(v) => set('departmentIds', v)} options={opts(filters?.departments)} optionFilterProp="label" />
          <Select size="small" mode="multiple" maxTagCount={1} allowClear showSearch placeholder="Customer" style={{ width: 175 }}
            value={q.clientIds} onChange={(v) => set('clientIds', v)} options={opts(filters?.clients)} optionFilterProp="label" />
          <Select size="small" allowClear placeholder="Collection" style={{ width: 130 }}
            value={q.collectionStatus} onChange={(v) => set('collectionStatus', v)}
            options={[{ value: 'RECEIVED', label: 'Received' }, { value: 'PENDING_RECEIPT', label: 'Pending Receipt' }]} />
          <Select size="small" allowClear showSearch placeholder="Created by" style={{ width: 135 }}
            value={q.createdBy} onChange={(v) => set('createdBy', v)} options={opts(filters?.createdBy)} optionFilterProp="label" />
          <Select size="small" allowClear showSearch placeholder="Cashier" style={{ width: 130 }}
            value={q.receivedBy} onChange={(v) => set('receivedBy', v)} options={opts(filters?.receivedBy)} optionFilterProp="label" />
          <Input size="small" allowClear placeholder="Invoice / voucher / OBR" style={{ width: 185 }}
            prefix={<SearchOutlined />} value={searchRaw}
            onChange={onSearch} onClear={() => { setSearchRaw(''); set('search', ''); }} />
          {activeCount > 0 && (
            <Button size="small" type="link" style={{ padding: '0 4px' }} icon={<ClearOutlined />} onClick={clear}>
              Clear ({activeCount})
            </Button>
          )}
        </div>
      </div>

      {/* Compact Single-Strip KPI Bar */}
      {s && (
        <div className="flex-shrink-0 border-b flex flex-wrap gap-1.5" style={{ padding: '6px 10px', background: '#fafafa' }}>
          <KpiItem label="Invoices" value={String(s.invoiceCount)} />
          <KpiItem label="Gross" value={fmt(s.grossAmount)} />
          <KpiItem label="Discount" value={fmt(s.discountAmount)} />
          <KpiItem label="Net Sales" value={fmt(s.netSales)} />
          <KpiItem label="Tax" value={fmt(s.taxAmount)} />
          <KpiItem label="Cash Received" value={fmt(s.receivedAmount)} sub={`${s.receivedCount} inv.`} color="#237804" />
          <KpiItem label="Pending Receipt" value={fmt(s.pendingAmount)} sub={`${s.pendingCount} approved`} color="#d46b08" />
          <KpiItem label="Not Approved" value={fmt(s.notApprovedAmount)} sub={`${s.notApprovedCount} inv.`} />
        </div>
      )}

      {/* Main Table */}
      <div className="flex-1 min-h-0 overflow-hidden">
        <Table<Row>
          size="small" bordered sticky loading={loading} rowKey="invoiceId"
          columns={columns} dataSource={rows}
          scroll={{ x: 3055, y: 'calc(100vh - 285px)' }}
          pagination={{
            current: page, pageSize: limit, total, size: 'small', showSizeChanger: true,
            pageSizeOptions: ['25', '50', '100', '200'],
            showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
            onChange: (p, l) => { setPage(p); setLimit(l); },
          }}
          summary={() => s ? (
            <Table.Summary fixed>
              <Table.Summary.Row style={{ background: '#fafafa', fontWeight: 600 }}>
                <Table.Summary.Cell index={0} colSpan={9}>Total (all filtered invoices)</Table.Summary.Cell>
                <Table.Summary.Cell index={9} align="right">{fmt(s.grossAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={10} align="right">{fmt(s.discountAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={11} align="right">{fmt(s.taxAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={12} align="right">{fmt(s.netSales)}</Table.Summary.Cell>
                <Table.Summary.Cell index={13} align="right">{fmt(s.invoiceTotal)}</Table.Summary.Cell>
                <Table.Summary.Cell index={14} align="right">{fmt(s.receivedAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={15} align="right">{fmt(s.pendingAmount)}</Table.Summary.Cell>
                <Table.Summary.Cell index={16} colSpan={12} />
              </Table.Summary.Row>
            </Table.Summary>
          ) : null}
        />
      </div>

      {/* Audit / Tracking Drawer */}
      <Drawer open={!!track} onClose={() => setTrack(null)} width={520} loading={trackLoading}
        title={track?.invoice ? `Track — ${track.invoice.invoiceNo}` : 'Track'}>
        {track?.invoice && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions size="small" column={2} bordered>
              <Descriptions.Item label="Customer" span={2}>{track.invoice.customerName}</Descriptions.Item>
              <Descriptions.Item label="Invoice Total">{fmt(track.invoice.invoiceTotal, track.invoice.currency)}</Descriptions.Item>
              <Descriptions.Item label="Received">{fmt(track.invoice.receivedAmount, track.invoice.currency)}</Descriptions.Item>
              <Descriptions.Item label="Collection">
                <Tag color={STATUS_TAG[track.invoice.collectionStatus as Status].color}>
                  {STATUS_TAG[track.invoice.collectionStatus as Status].label}
                </Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Variance">{fmt(track.invoice.variance, track.invoice.currency)}</Descriptions.Item>
              <Descriptions.Item label="Cash Account" span={2}>{track.invoice.cashAccount || '—'}</Descriptions.Item>
            </Descriptions>

            <Timeline items={track.timeline.map((e: any) => ({
              color: e.step === 'GL_POSTED' || e.step === 'CASH_RECEIVED' ? 'green' : 'blue',
              children: (
                <>
                  <b>{e.step.replace('_', ' ')}</b> <Text type="secondary">{e.at}</Text>
                  <div>{e.detail}</div>
                  {e.by && <Text type="secondary">by {e.by}</Text>}
                </>
              ),
            }))} />

            {track.journalLines.length > 0 && (
              <Table size="small" bordered pagination={false} rowKey={(_, i) => String(i)}
                dataSource={track.journalLines}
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

export default CashSalesReport;