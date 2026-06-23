// frontend/src/features/ar/ARAgingPage.tsx
import { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Button,
  Select,
  Table,
  Tag,
  Typography,
  Input,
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
import { getARAgingCustomers, getARAgingCustomerInvoices } from '../../lib/api';

const { Text } = Typography;

// ─── Types ────────────────────────────────────────────────────────────────────

interface ARAgingPageProps {
  onCustomerClick?: (customerId: string) => void;
}

type AgingBucket = 'all' | '0-30' | '31-60' | '61-90' | '90+';

interface AgingRow {
  client_id: string | number;
  customerName?: string;
  amount_0_30?: number;
  amount_31_60?: number;
  amount_61_90?: number;
  amount_90plus?: number;
}

interface Invoice {
  invoice_state_id: string | number;
  invoice_no?: string;
  invoice_date?: string;
  due_date?: string;
  outstanding_amount?: number;
  days_overdue?: number;
  aging_bucket?: string;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

// Single source of truth for currency display — no prefix in formatCurrency assumed
const fmtMoney = (n: number): string =>
  `FBu ${(n || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtDate = (iso: string): string =>
  iso
    ? new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    : '—';

const getOldestBucket = (d: AgingRow): string => {
  if ((d.amount_90plus || 0) > 0) return '90+';
  if ((d.amount_61_90  || 0) > 0) return '61–90';
  if ((d.amount_31_60  || 0) > 0) return '31–60';
  return 'Current';
};

const getOldestTag = (bucket: string) => {
  if (bucket === '90+')   return <Tag color="error"   style={{ fontSize: 11 }}>Over 90 Days</Tag>;
  if (bucket === '61–90') return <Tag color="orange"  style={{ fontSize: 11 }}>61–90 Days</Tag>;
  if (bucket === '31–60') return <Tag color="warning" style={{ fontSize: 11 }}>31–60 Days</Tag>;
  return                         <Tag color="success" style={{ fontSize: 11 }}>Current</Tag>;
};

const getDaysOverdueBadge = (days: number) => {
  if (days <= 0)  return <Tag color="success">Not due</Tag>;
  if (days <= 30) return <Tag color="warning">{days}d overdue</Tag>;
  if (days <= 60) return <Tag color="orange">{days}d overdue</Tag>;
  return                 <Tag color="error">{days}d overdue</Tag>;
};

const BUCKET_META: Record<string, { label: string; bg: string; tagColor: string }> = {
  current: { label: 'Current (Not Due)', bg: '#f0fdf4', tagColor: 'success' },
  '0-30':  { label: '0–30 Days',         bg: '#f0fdf4', tagColor: 'success' },
  '31-60': { label: '31–60 Days',        bg: '#fffbeb', tagColor: 'warning' },
  '61-90': { label: '61–90 Days',        bg: '#fff7ed', tagColor: 'orange'  },
  '90+':   { label: 'Over 90 Days',      bg: '#fef2f2', tagColor: 'error'   },
};

// ─── Component ────────────────────────────────────────────────────────────────

export const ARAgingPage: React.FC<ARAgingPageProps> = ({ onCustomerClick: _onCustomerClick }) => {
  const [search, setSearch]           = useState('');
  const [agingFilter, setAgingFilter] = useState<AgingBucket>('all');
  const [sortBy, setSortBy]           = useState<'outstanding' | 'name' | 'oldest'>('outstanding');
  const [sortOrder, setSortOrder]     = useState<'desc' | 'asc'>('desc');

  const [loading, setLoading] = useState(false);
  const [data, setData]       = useState<AgingRow[]>([]);
  const [error, setError]     = useState<string | null>(null);

  const [selectedCustomer, setSelectedCustomer] = useState<AgingRow | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);
  const [invoiceList, setInvoiceList]           = useState<Invoice[]>([]);
  const [invoiceLoading, setInvoiceLoading]     = useState(false);
  const [invoiceError, setInvoiceError]         = useState<string | null>(null);

  // ── Fetch ──
  useEffect(() => {
    setLoading(true);
    setError(null);
    getARAgingCustomers({
      search: search || undefined,
      sort:
        sortBy === 'outstanding' ? `total_outstanding:${sortOrder}` :
        sortBy === 'name'        ? `customerName:${sortOrder}` :
        undefined,
    })
      .then(setData)
      .catch((e: Error) => setError(e?.message || 'Failed to load aging data'))
      .finally(() => setLoading(false));
  }, [search, sortBy, sortOrder]);

  // ── KPI totals ──
  const totals = useMemo(() => {
    const res = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    data.forEach((d) => {
      res['0-30']  += d.amount_0_30   || 0;
      res['31-60'] += d.amount_31_60  || 0;
      res['61-90'] += d.amount_61_90  || 0;
      res['90+']   += d.amount_90plus || 0;
    });
    return res;
  }, [data]);

  const totalAR    = totals['0-30'] + totals['31-60'] + totals['61-90'] + totals['90+'];
  const overdue    = totals['61-90'] + totals['90+'];
  const overduePct = totalAR > 0 ? Math.round((overdue / totalAR) * 100) : 0;
  const atRisk     = data.filter((d) => (d.amount_61_90 || 0) > 0 || (d.amount_90plus || 0) > 0).length;

  // ── Bucket filter ──
  const filteredData = useMemo(() => {
    if (agingFilter === 'all') return data;
    return data.filter((d) => {
      if (agingFilter === '90+')   return (d.amount_90plus || 0) > 0;
      if (agingFilter === '61-90') return (d.amount_61_90 || 0) > 0 || (d.amount_90plus || 0) > 0;
      if (agingFilter === '31-60') return (d.amount_31_60 || 0) > 0 || (d.amount_61_90 || 0) > 0 || (d.amount_90plus || 0) > 0;
      return true;
    });
  }, [data, agingFilter]);

  // ── Invoice modal ──
  const openInvoiceModal = useCallback((customer: AgingRow) => {
    setSelectedCustomer(customer);
    setInvoiceModalOpen(true);
    setInvoiceLoading(true);
    setInvoiceError(null);
    setInvoiceList([]);
    getARAgingCustomerInvoices(customer.client_id)
      .then((inv: Invoice[]) => setInvoiceList(inv || []))
      .catch((e: Error) => setInvoiceError(e?.message || 'Failed to load invoices'))
      .finally(() => setInvoiceLoading(false));
  }, []);

  const closeInvoiceModal = () => {
    setInvoiceModalOpen(false);
    setSelectedCustomer(null);
    setInvoiceList([]);
    setInvoiceError(null);
  };

  // ── CSV export ──
  const exportCSV = () => {
    const headers = ['Customer', '0-30', '31-60', '61-90', '90+', 'Total', 'Oldest'];
    const rows = filteredData.map((d) => {
      const tot = (d.amount_0_30 || 0) + (d.amount_31_60 || 0) + (d.amount_61_90 || 0) + (d.amount_90plus || 0);
      return [
        d.customerName || `Client ${d.client_id}`,
        (d.amount_0_30  || 0).toFixed(2),
        (d.amount_31_60 || 0).toFixed(2),
        (d.amount_61_90 || 0).toFixed(2),
        (d.amount_90plus || 0).toFixed(2),
        tot.toFixed(2),
        getOldestBucket(d),
      ];
    });
    const totalRow = ['TOTAL', totals['0-30'].toFixed(2), totals['31-60'].toFixed(2), totals['61-90'].toFixed(2), totals['90+'].toFixed(2), totalAR.toFixed(2), ''];
    const csv = [headers, ...rows, [], totalRow].map((r) => r.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url  = URL.createObjectURL(blob);
    const a    = document.createElement('a');
    a.href = url; a.download = `ar-aging-${new Date().toISOString().split('T')[0]}.csv`; a.click();
    URL.revokeObjectURL(url);
  };

  // ─── Main table columns (no Actions column) ───────────────────────────────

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
          <div style={{ marginTop: 2 }}>{getOldestTag(getOldestBucket(r))}</div>
        </div>
      ),
    },
    {
      title: 'CURRENT',
      dataIndex: 'amount_0_30',
      key: 'current',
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
        const tot = (r.amount_0_30 || 0) + (r.amount_31_60 || 0) + (r.amount_61_90 || 0) + (r.amount_90plus || 0);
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
          style={{ width: 210 }}
        />

        <Select
          value={agingFilter}
          onChange={(val) => setAgingFilter(val as AgingBucket)}
          size="small"
          style={{ width: 150 }}
          options={[
            { value: 'all',   label: 'All Buckets' },
            { value: '0-30',  label: 'Current (0–30)' },
            { value: '31-60', label: '31–60 Days' },
            { value: '61-90', label: '61–90 Days' },
            { value: '90+',   label: 'Over 90 Days' },
          ]}
        />

        <Select
          value={sortBy}
          onChange={(val) => setSortBy(val as 'outstanding' | 'name' | 'oldest')}
          size="small"
          style={{ width: 155 }}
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
          style={{ width: 115 }}
          options={[
            { value: 'desc', label: 'Descending' },
            { value: 'asc',  label: 'Ascending' },
          ]}
        />

        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
          <Button
            size="small"
            icon={<ReloadOutlined />}
            loading={loading}
            onClick={() => { setSearch(''); setAgingFilter('all'); }}
          >
            Refresh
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
          Current:{' '}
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
          Overdue:{' '}
          <Text strong style={{ color: '#b91c1c', fontFamily: 'monospace', fontSize: 12 }}>{fmtMoney(overdue)}</Text>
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

        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
          {loading ? 'Refreshing…' : `Showing ${filteredData.length} of ${data.length} debtors`}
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
              dataSource={filteredData}
              rowKey="client_id"
              loading={loading}
              pagination={false}
              size="small"
              scroll={{ x: 'max-content' }}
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
          <div style={{ flex: '0 0 280px', textAlign: 'right', color: '#15803d', fontFamily: 'monospace', fontWeight: 700, fontSize: 13 }}>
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
            {(['current', '0-30', '31-60', '61-90', '90+'] as const).map((bucket) => {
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