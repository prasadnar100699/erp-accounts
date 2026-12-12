// frontend/src/features/ar/ARAgingPage.tsx
import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Button,
  Select,
  Table,
  Tag,
  Typography,
  Input,
  DatePicker,
  Skeleton,
  Empty,
  Modal,
  Divider,
} from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  DownloadOutlined,
  ReloadOutlined,
  SearchOutlined,
  InboxOutlined,
  WarningOutlined,
} from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import { getARAgingCustomers, getARAgingCustomerInvoices } from '../../lib/api';
import { formatCurrency } from '@/lib/ar-utils';
import { todayYmd } from '@/lib/dateFormat';

const { Text } = Typography;

// ─── Types ────────────────────────────────────────────────────────────────────

interface ARAgingPageProps {
  onCustomerClick?: (customerId: string) => void;
}

type AgingBucket = 'all' | 'not_due' | '0-30' | '31-60' | '61-90' | '90+';

interface AgingRow {
  client_id: string | number;
  customerName?: string;
  amount_not_due?: number;
  amount_0_30?: number;
  amount_31_60?: number;
  amount_61_90?: number;
  amount_90plus?: number;
  total_outstanding?: number;
  oldest_bucket?: string;
}

interface Invoice {
  invoice_state_id: string | number;
  invoice_no?: string;
  invoice_date?: string;
  due_date?: string;
  outstanding_amount?: number;
  days_overdue?: number;
  aging_bucket?: string; // 'not_due' | '0-30' | '31-60' | '61-90' | '90+'
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const fmtMoney = (n: number): string => formatCurrency(n);

const fmtDate = (iso: string): string => {
  const date = dayjs(iso);
  return iso && date.isValid() ? date.format('DD/MM/YYYY') : '—';
};

const getOldestLabel = (bucket?: string): string => {
  switch (bucket) {
    case '90+':    return '90+';
    case '61-90':  return '61–90';
    case '31-60':  return '31–60';
    case '0-30':   return '0–30';
    default:       return 'Not Due';
  }
};

const getOldestTag = (bucket?: string) => {
  if (bucket === '90+')   return <Tag color="error"   style={{ fontSize: 11 }}>Over 90 Days</Tag>;
  if (bucket === '61-90') return <Tag color="orange"  style={{ fontSize: 11 }}>61–90 Days</Tag>;
  if (bucket === '31-60') return <Tag color="warning" style={{ fontSize: 11 }}>31–60 Days</Tag>;
  if (bucket === '0-30')  return <Tag color="gold"     style={{ fontSize: 11 }}>0–30 Days</Tag>;
  return                         <Tag color="success" style={{ fontSize: 11 }}>Not Due</Tag>;
};

const getDaysOverdueBadge = (days: number) => {
  if (days <= 0)  return <Tag color="success">Not due</Tag>;
  if (days <= 30) return <Tag color="gold">{days}d overdue</Tag>;
  if (days <= 60) return <Tag color="warning">{days}d overdue</Tag>;
  if (days <= 90) return <Tag color="orange">{days}d overdue</Tag>;
  return                 <Tag color="error">{days}d overdue</Tag>;
};

const BUCKET_META: Record<string, { label: string; bg: string; tagColor: string }> = {
  not_due: { label: 'Not Due',       bg: '#f0f9ff', tagColor: 'success' },
  '0-30':  { label: '0–30 Days',     bg: '#fefce8', tagColor: 'gold'    },
  '31-60': { label: '31–60 Days',    bg: '#fffbeb', tagColor: 'warning' },
  '61-90': { label: '61–90 Days',    bg: '#fff7ed', tagColor: 'orange'  },
  '90+':   { label: 'Over 90 Days',  bg: '#fef2f2', tagColor: 'error'   },
};

const BUCKET_ORDER = ['not_due', '0-30', '31-60', '61-90', '90+'] as const;

// ─── Component ────────────────────────────────────────────────────────────────

export const ARAgingPage: React.FC<ARAgingPageProps> = ({ onCustomerClick: _onCustomerClick }) => {
  const [search, setSearch]           = useState('');
  const [agingFilter, setAgingFilter] = useState<AgingBucket>('all');
  const [sortBy, setSortBy]           = useState<'outstanding' | 'name' | 'oldest'>('outstanding');
  const [sortOrder, setSortOrder]     = useState<'desc' | 'asc'>('desc');
  const [asOfDate, setAsOfDate]       = useState<Dayjs | null>(() => dayjs(todayYmd()));
  const [minOutstanding, setMinOutstanding] = useState<number | undefined>(undefined);

  const [loading, setLoading] = useState(false);
  const [data, setData]       = useState<AgingRow[]>([]);
  const [error, setError]     = useState<string | null>(null);

  const [selectedCustomer, setSelectedCustomer] = useState<AgingRow | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invoiceList, setInvoiceList]           = useState<Invoice[]>([]);
  const [invoiceLoading, setInvoiceLoading]     = useState(false);
  const [invoiceError, setInvoiceError]         = useState<string | null>(null);

  // ── Fetch — every filter is resolved server-side, debounced so typing
  //    in the search box doesn't fire a request per keystroke ──
  useEffect(() => {
    setLoading(true);
    setError(null);

    const handle = setTimeout(() => {
      getARAgingCustomers({
        search: search || undefined,
        bucket: agingFilter,
        sort_by: sortBy,
        sort_order: sortOrder,
        min_outstanding: minOutstanding,
        as_of_date: asOfDate ? asOfDate.format('YYYY-MM-DD') : undefined,
      })
        .then(setData)
        .catch((e: Error) => setError(e?.message || 'Failed to load aging data'))
        .finally(() => setLoading(false));
    }, 300);

    return () => clearTimeout(handle);
  }, [search, agingFilter, sortBy, sortOrder, minOutstanding, asOfDate]);

  // ── KPI totals — pure aggregation of what the backend already filtered ──
  const totals = useMemo(() => {
    const res = { not_due: 0, '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    data.forEach((d) => {
      res.not_due  += d.amount_not_due || 0;
      res['0-30']  += d.amount_0_30    || 0;
      res['31-60'] += d.amount_31_60   || 0;
      res['61-90'] += d.amount_61_90   || 0;
      res['90+']   += d.amount_90plus  || 0;
    });
    return res;
  }, [data]);

  const totalOverdue = totals['0-30'] + totals['31-60'] + totals['61-90'] + totals['90+'];
  const totalAR       = totals.not_due + totalOverdue;
  const pastDue90     = totals['61-90'] + totals['90+'];
  const overduePct    = totalAR > 0 ? Math.round((pastDue90 / totalAR) * 100) : 0;
  const atRisk         = data.filter((d) => (d.amount_61_90 || 0) > 0 || (d.amount_90plus || 0) > 0).length;

  // ── Invoice modal ──
  const openInvoiceModal = useCallback((customer: AgingRow) => {
    setSelectedCustomer(customer);
    setInvoiceModalOpen(true);
    setInvoiceLoading(true);
    setInvoiceError(null);
    setInvoiceList([]);
    getARAgingCustomerInvoices(customer.client_id, asOfDate ? asOfDate.format('YYYY-MM-DD') : undefined)
      .then((inv: Invoice[]) => setInvoiceList(inv || []))
      .catch((e: Error) => setInvoiceError(e?.message || 'Failed to load invoices'))
      .finally(() => setInvoiceLoading(false));
  }, [asOfDate]);

  const closeInvoiceModal = () => {
    setInvoiceModalOpen(false);
    setSelectedCustomer(null);
    setInvoiceList([]);
    setInvoiceError(null);
  };

  // ── CSV export ──
  const exportCSV = () => {
    const headers = ['Customer', 'Not Due', '0-30', '31-60', '61-90', '90+', 'Total', 'Oldest'];
    const rows = data.map((d) => {
      const tot = (d.amount_not_due || 0) + (d.amount_0_30 || 0) + (d.amount_31_60 || 0) + (d.amount_61_90 || 0) + (d.amount_90plus || 0);
      return [
        d.customerName || `Client ${d.client_id}`,
        (d.amount_not_due || 0).toFixed(2),
        (d.amount_0_30    || 0).toFixed(2),
        (d.amount_31_60   || 0).toFixed(2),
        (d.amount_61_90   || 0).toFixed(2),
        (d.amount_90plus  || 0).toFixed(2),
        tot.toFixed(2),
        getOldestLabel(d.oldest_bucket),
      ];
    });
    const totalRow = [
      'TOTAL',
      totals.not_due.toFixed(2),
      totals['0-30'].toFixed(2),
      totals['31-60'].toFixed(2),
      totals['61-90'].toFixed(2),
      totals['90+'].toFixed(2),
      totalAR.toFixed(2),
      '',
    ];
    const csv = [headers, ...rows, [], totalRow].map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `ar-aging-${todayYmd()}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  // ─── Main table columns ────────────────────────────────────────────────

  const columns: ColumnsType<AgingRow> = [
    {
      title: 'DEBTOR',
      dataIndex: 'customerName',
      key: 'debtor',
      render: (_: string, r: AgingRow) => (
        <div>
          <div style={{ fontWeight: 500, color: '#1e293b', fontSize: 13 }}>
            {r.customerName || `Client ${r.client_id}`}
          </div>
          <div style={{ marginTop: 2 }}>{getOldestTag(r.oldest_bucket)}</div>
        </div>
      ),
    },
    {
      title: 'NOT DUE',
      dataIndex: 'amount_not_due',
      key: 'not_due',
      align: 'right',
      render: (v: number) => (
        <span style={{ color: '#0369a1', fontFamily: 'monospace', fontSize: 13 }}>
          {fmtMoney(v || 0)}
        </span>
      ),
    },
    {
      title: '0–30',
      dataIndex: 'amount_0_30',
      key: '0_30',
      align: 'right',
      render: (v: number) => (
        <span style={{ color: '#15803d', fontFamily: 'monospace', fontSize: 13 }}>
          {fmtMoney(v || 0)}
        </span>
      ),
    },
    {
      title: '31–60',
      dataIndex: 'amount_31_60',
      key: '31_60',
      align: 'right',
      render: (v: number) => (
        <span style={{ color: '#b45309', fontFamily: 'monospace', fontSize: 13 }}>
          {fmtMoney(v || 0)}
        </span>
      ),
    },
    {
      title: '61–90',
      dataIndex: 'amount_61_90',
      key: '61_90',
      align: 'right',
      render: (v: number) => (
        <span style={{ color: '#c2410c', fontFamily: 'monospace', fontSize: 13 }}>
          {fmtMoney(v || 0)}
        </span>
      ),
    },
    {
      title: '>90',
      dataIndex: 'amount_90plus',
      key: '90plus',
      align: 'right',
      render: (v: number, r: AgingRow) => (
        <span style={{
          color: (r.amount_90plus || 0) > 0 ? '#b91c1c' : '#94a3b8',
          fontFamily: 'monospace',
          fontWeight: (r.amount_90plus || 0) > 0 ? 700 : 400,
          fontSize: 13,
        }}>
          {fmtMoney(v || 0)}
        </span>
      ),
    },
    {
      title: 'TOTAL O/S',
      key: 'total',
      align: 'right',
      render: (_: unknown, r: AgingRow) => {
        const tot = (r.amount_not_due || 0) + (r.amount_0_30 || 0) + (r.amount_31_60 || 0) + (r.amount_61_90 || 0) + (r.amount_90plus || 0);
        return (
          <span style={{ fontFamily: 'monospace', fontWeight: 700, color: '#0f172a', fontSize: 13 }}>
            {fmtMoney(tot)}
          </span>
        );
      },
    },
  ];

  // ─── Invoice modal columns ────────────────────────────────────────────────

  const invoiceColumns: ColumnsType<Invoice> = [
    {
      title: 'INVOICE NO',
      dataIndex: 'invoice_no',
      key: 'inv_no',
      render: (v: string) => <span style={{ color: '#1d4ed8', fontWeight: 500 }}>{v || 'N/A'}</span>,
    },
    {
      title: 'INV DATE',
      dataIndex: 'invoice_date',
      key: 'inv_date',
      render: (v: string) => <span style={{ color: '#475569' }}>{v ? fmtDate(v) : 'N/A'}</span>,
    },
    {
      title: 'DUE DATE',
      dataIndex: 'due_date',
      key: 'due_date',
      render: (v: string) => <span style={{ color: '#475569' }}>{v ? fmtDate(v) : '—'}</span>,
    },
    {
      title: 'OUTSTANDING',
      dataIndex: 'outstanding_amount',
      key: 'outstanding',
      align: 'right',
      render: (v: number) => (
        <span style={{ fontFamily: 'monospace', fontWeight: 600, color: '#0f172a' }}>
          {fmtMoney(v || 0)}
        </span>
      ),
    },
    {
      title: 'STATUS',
      dataIndex: 'days_overdue',
      key: 'days_overdue',
      align: 'center',
      render: (v: number) => getDaysOverdueBadge(v || 0),
    },
  ];

  // ─── Loading skeleton ─────────────────────────────────────────────────────

  if (loading && data.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
        <div style={{ borderBottom: '1px solid #e2e8f0', background: '#f8fafc', padding: '8px 16px' }}>
          <Skeleton.Input active style={{ width: 480 }} />
        </div>
        <div style={{ padding: '8px 16px', borderBottom: '1px solid #e2e8f0' }}>
          <Skeleton.Input active style={{ width: 320 }} />
        </div>
        <div style={{ padding: '16px' }}>
          <Skeleton active paragraph={{ rows: 8 }} />
        </div>
      </div>
    );
  }

  const grandInvoiceTotal = invoiceList.reduce((s, inv) => s + (inv.outstanding_amount || 0), 0);

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff', overflow: 'hidden' }}>

      {/* ── Filter bar ── */}
      <div style={{
        flexShrink: 0,
        borderBottom: '1px solid #e2e8f0',
        background: '#f8fafc',
        padding: '8px 16px',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 8,
      }}>
        <Input
          prefix={<SearchOutlined style={{ color: '#94a3b8' }} />}
          placeholder="Search customer..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
          size="small"
          style={{ width: 200 }}
        />

        <Select
          value={agingFilter}
          onChange={(val) => setAgingFilter(val as AgingBucket)}
          size="small"
          style={{ width: 150 }}
          options={[
            { value: 'all',     label: 'All Buckets' },
            { value: 'not_due', label: 'Not Due' },
            { value: '0-30',    label: '0–30 Days' },
            { value: '31-60',   label: '31–60 Days' },
            { value: '61-90',   label: '61–90 Days' },
            { value: '90+',     label: 'Over 90 Days' },
          ]}
        />

        <Select
          value={sortBy}
          onChange={(val) => setSortBy(val as 'outstanding' | 'name' | 'oldest')}
          size="small"
          style={{ width: 150 }}
          options={[
            { value: 'outstanding', label: 'Sort: Outstanding' },
            { value: 'name',        label: 'Sort: Name' },
            { value: 'oldest',      label: 'Sort: Oldest Bucket' },
          ]}
        />

        <Select
          value={sortOrder}
          onChange={(val) => setSortOrder(val as 'asc' | 'desc')}
          size="small"
          style={{ width: 110 }}
          options={[
            { value: 'desc', label: 'Descending' },
            { value: 'asc',  label: 'Ascending' },
          ]}
        />

        <DatePicker
          size="small"
          format="DD/MM/YYYY"
          placeholder="As of date"
          value={asOfDate}
          onChange={setAsOfDate}
          style={{ width: 130 }}
          allowClear
        />

        <Input
          type="number"
          size="small"
          placeholder="Min outstanding"
          value={minOutstanding ?? ''}
          onChange={(e) => setMinOutstanding(e.target.value ? Number(e.target.value) : undefined)}
          style={{ width: 130 }}
          allowClear
        />

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => {
              setSearch('');
              setAgingFilter('all');
              setSortBy('outstanding');
              setSortOrder('desc');
              setAsOfDate(null);
              setMinOutstanding(undefined);
            }}
          >
            Reset
          </Button>
          <Button size="small" icon={<DownloadOutlined />} onClick={exportCSV}>
            Export CSV
          </Button>
        </div>
      </div>

      {/* ── Summary bar ── */}
      <div style={{
        flexShrink: 0,
        padding: '5px 16px',
        borderBottom: '1px solid #e2e8f0',
        background: '#fff',
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: '0 16px',
        fontSize: 12,
        minHeight: 32,
      }}>
        <Text style={{ fontSize: 12 }}>
          Not Due:{' '}
          <Text strong style={{ color: '#0369a1', fontFamily: 'monospace', fontSize: 12 }}>{fmtMoney(totals.not_due)}</Text>
          <Text type="secondary" style={{ fontSize: 11, marginLeft: 3 }}>
            ({totalAR > 0 ? Math.round((totals.not_due / totalAR) * 100) : 0}%)
          </Text>
        </Text>

        <Text style={{ fontSize: 12 }}>
          0–30:{' '}
          <Text strong style={{ color: '#15803d', fontFamily: 'monospace', fontSize: 12 }}>{fmtMoney(totals['0-30'])}</Text>
          <Text type="secondary" style={{ fontSize: 11, marginLeft: 3 }}>
            ({totalAR > 0 ? Math.round((totals['0-30'] / totalAR) * 100) : 0}%)
          </Text>
        </Text>

        <Text style={{ fontSize: 12 }}>
          31–60:{' '}
          <Text strong style={{ color: '#b45309', fontFamily: 'monospace', fontSize: 12 }}>{fmtMoney(totals['31-60'])}</Text>
          <Text type="secondary" style={{ fontSize: 11, marginLeft: 3 }}>
            ({totalAR > 0 ? Math.round((totals['31-60'] / totalAR) * 100) : 0}%)
          </Text>
        </Text>

        <Text style={{ fontSize: 12 }}>
          61–90:{' '}
          <Text strong style={{ color: '#c2410c', fontFamily: 'monospace', fontSize: 12 }}>{fmtMoney(totals['61-90'])}</Text>
          <Text type="secondary" style={{ fontSize: 11, marginLeft: 3 }}>
            ({totalAR > 0 ? Math.round((totals['61-90'] / totalAR) * 100) : 0}%)
          </Text>
        </Text>

        <Text style={{ fontSize: 12 }}>
          &gt;90:{' '}
          <Text strong style={{ color: '#b91c1c', fontFamily: 'monospace', fontSize: 12 }}>{fmtMoney(totals['90+'])}</Text>
          <Text type="secondary" style={{ fontSize: 11, marginLeft: 3 }}>
            ({totalAR > 0 ? Math.round((totals['90+'] / totalAR) * 100) : 0}%)
          </Text>
        </Text>

        <Divider type="vertical" style={{ margin: '0 2px' }} />

        <Text strong style={{ fontSize: 12 }}>
          Total AR:{' '}
          <span style={{ fontFamily: 'monospace', color: '#0f172a' }}>{fmtMoney(totalAR)}</span>
        </Text>

        <Divider type="vertical" style={{ margin: '0 2px' }} />

        <Text style={{ fontSize: 12 }}>
          Past 60d:{' '}
          <Text strong style={{ color: '#b91c1c', fontFamily: 'monospace', fontSize: 12 }}>{fmtMoney(pastDue90)}</Text>
          <Text type="secondary" style={{ fontSize: 11, marginLeft: 3 }}>({overduePct}%)</Text>
        </Text>

        {atRisk > 0 && (
          <>
            <Divider type="vertical" style={{ margin: '0 2px' }} />
            <Text style={{ fontSize: 12 }}>
              At-Risk: <Text strong style={{ color: '#c2410c', fontSize: 12 }}>{atRisk} debtors</Text>
            </Text>
          </>
        )}

        {asOfDate && (
          <>
            <Divider type="vertical" style={{ margin: '0 2px' }} />
            <Text type="secondary" style={{ fontSize: 12 }}>
              As of {asOfDate.format('DD/MM/YYYY')}
            </Text>
          </>
        )}

        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
          {loading ? 'Refreshing…' : `Showing ${data.length} debtor${data.length !== 1 ? 's' : ''}`}
        </Text>
      </div>

      {/* ── Table ── */}
      <div style={{ flex: 1, overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
        {error ? (
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
            <WarningOutlined style={{ fontSize: 40, color: '#ef4444', marginBottom: 10 }} />
            <Text type="danger">{error}</Text>
          </div>
        ) : (
          <div style={{ flex: 1, overflow: 'hidden' }}>
            <Table<AgingRow>
              columns={columns}
              dataSource={data}
              rowKey="client_id"
              loading={loading}
              pagination={false}
              size="small"
              scroll={{ x: 'max-content', y: 'calc(100vh - 280px)' }}
              onRow={(record) => ({
                onClick: () => openInvoiceModal(record),
                style: {
                  cursor: 'pointer',
                  background: (record.amount_90plus || 0) > 0 ? 'rgba(254,242,242,0.4)' : undefined,
                },
              })}
              locale={{
                emptyText: (
                  <Empty
                    image={<InboxOutlined style={{ fontSize: 40, color: '#cbd5e1' }} />}
                    description={<Text type="secondary">No records match the current filters</Text>}
                  />
                ),
              }}
              rowClassName="hover:bg-slate-50"
            />
          </div>
        )}

        {/* ── Fixed Footer ── */}
        <div style={{
          position: 'sticky',
          bottom: 0,
          background: '#f1f5f9',
          borderTop: '2px solid #334155',
          padding: '12px 16px',
          display: 'flex',
          zIndex: 10,
        }}>
          <div style={{ flex: '0 0 150px', fontWeight: 700, fontSize: 13, color: '#0f172a' }}>
            TOTAL
          </div>
          <div style={{ flex: '0 0 200px', textAlign: 'right', color: '#0369a1', fontFamily: 'monospace', fontWeight: 700, fontSize: 13 }}>
            {fmtMoney(totals.not_due)}
          </div>
          <div style={{ flex: '0 0 200px', textAlign: 'right', color: '#15803d', fontFamily: 'monospace', fontWeight: 700, fontSize: 13 }}>
            {fmtMoney(totals['0-30'])}
          </div>
          <div style={{ flex: '0 0 157px', textAlign: 'right', color: '#b45309', fontFamily: 'monospace', fontWeight: 700, fontSize: 13 }}>
            {fmtMoney(totals['31-60'])}
          </div>
          <div style={{ flex: '0 0 157px', textAlign: 'right', color: '#c2410c', fontFamily: 'monospace', fontWeight: 700, fontSize: 13 }}>
            {fmtMoney(totals['61-90'])}
          </div>
          <div style={{ flex: '0 0 157px', textAlign: 'right', color: '#b91c1c', fontFamily: 'monospace', fontWeight: 700, fontSize: 13 }}>
            {fmtMoney(totals['90+'])}
          </div>
          <div style={{ flex: '0 0 280px', textAlign: 'right', fontFamily: 'monospace', fontWeight: 700, color: '#0f172a', fontSize: 13 }}>
            {fmtMoney(totalAR)}
          </div>
        </div>
      </div>

      {/* ── Invoice Detail Modal ── */}
      <Modal
        open={invoiceModalOpen}
        onCancel={closeInvoiceModal}
        footer={
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
            <Text type="secondary">
              {invoiceList.length} open invoice{invoiceList.length !== 1 ? 's' : ''}
            </Text>
            <Text strong style={{ fontFamily: 'monospace' }}>
              Grand Total: {fmtMoney(grandInvoiceTotal)}
            </Text>
          </div>
        }
        title={
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: '#1e293b' }}>
              Open Invoices — {selectedCustomer?.customerName || `Client ${selectedCustomer?.client_id}`}
            </div>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
              Total Outstanding:{' '}
              <span style={{ fontWeight: 600, fontFamily: 'monospace' }}>
                {fmtMoney(grandInvoiceTotal)}
              </span>
              {asOfDate && (
                <span style={{ marginLeft: 8, color: '#94a3b8' }}>
                  (as of {asOfDate.format('DD/MM/YYYY')})
                </span>
              )}
            </div>
          </div>
        }
        width={860}
        styles={{
          header: { background: 'linear-gradient(to right,#eff6ff,#eef2ff)', padding: '12px 20px' },
          body:   { padding: '14px 20px', background: '#f8fafc', maxHeight: '60vh', overflowY: 'auto' },
        }}
      >
        {invoiceLoading ? (
          <Skeleton active paragraph={{ rows: 5 }} />
        ) : invoiceError ? (
          <div style={{ textAlign: 'center', padding: '32px 0' }}>
            <WarningOutlined style={{ fontSize: 40, color: '#ef4444', marginBottom: 10 }} />
            <br />
            <Text type="danger">{invoiceError}</Text>
          </div>
        ) : invoiceList.length === 0 ? (
          <Empty
            image={<InboxOutlined style={{ fontSize: 48, color: '#cbd5e1' }} />}
            description={<Text type="secondary">No open invoices — all paid up.</Text>}
            style={{ padding: '32px 0' }}
          />
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
            {BUCKET_ORDER.map((bucket) => {
              const bucketInvoices = invoiceList.filter((inv) => inv.aging_bucket === bucket);
              if (bucketInvoices.length === 0) return null;
              const meta        = BUCKET_META[bucket];
              const bucketTotal = bucketInvoices.reduce((s, inv) => s + (inv.outstanding_amount || 0), 0);
              return (
                <div
                  key={bucket}
                  style={{ border: '1px solid #e2e8f0', borderRadius: 6, overflow: 'hidden', background: '#fff' }}
                >
                  <div style={{
                    background: meta.bg,
                    padding: '7px 14px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    borderBottom: '1px solid #e2e8f0',
                  }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Text strong style={{ fontSize: 13 }}>{meta.label}</Text>
                      <Tag color={meta.tagColor} style={{ fontSize: 11 }}>
                        {bucketInvoices.length} inv{bucketInvoices.length !== 1 ? 's' : ''}
                      </Tag>
                    </div>
                    <Text strong style={{ fontFamily: 'monospace', fontSize: 13 }}>
                      {fmtMoney(bucketTotal)}
                    </Text>
                  </div>
                  <Table<Invoice>
                    columns={invoiceColumns}
                    dataSource={bucketInvoices}
                    rowKey="invoice_state_id"
                    pagination={false}
                    size="small"
                  />
                </div>
              );
            })}
          </div>
        )}
      </Modal>
    </div>
  );
};

export default ARAgingPage;