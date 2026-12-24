// Credit Client Payment: list page
import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Col, ConfigProvider, Input, message, Row, Select, Space, Table, Tag, Tooltip, Typography } from 'antd';
import { EyeOutlined, PlusOutlined, PrinterOutlined, ReloadOutlined, SearchOutlined, SwapOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useReceiptModes } from '../api/cashierReceiptApi';
import { printCashSalesReceiveVoucherPdf } from '../api/cashierApi';
import { CashierDateRangeFilter, todayDateRange } from '../components/CashierDateRangeFilter';
import CreditClientPaymentFormPage from './CreditClientPaymentFormPage';
import ManageReceiptInvoiceAllocationModal from './ManageReceiptInvoiceAllocationModal';
import ClientBalanceAllocationModal from './ClientBalanceAllocationModal';
import {
  CREDIT_PAYMENT_BASE,
  modeLabel,
  paymentTypeLabel,
  statusColor,
  statusLabel,
  useCreditClientPayments,
  type CreditClientPaymentRow,
} from './creditClientPaymentApi';

const { Title, Text } = Typography;

const fmtDate = (v?: string | null) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');
const mono: React.CSSProperties = { fontFamily: 'monospace', fontSize: 12 };
const TAG: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px' };

const STATUS_OPTIONS = [
  { value: 'RECEIPT_CREATED', label: 'Pending approval' },
  { value: 'RECEIPT_CONFIRMED', label: 'Confirmed' },
  { value: 'RECEIPT_REVERSED', label: 'Reversed' },
];

const CreditClientPaymentListPage: React.FC = () => {
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [status, setStatus] = useState<string | null>(null);
  const [mode, setMode] = useState<string | null>(null);
  const [range, setRange] = useState<[string, string]>(todayDateRange);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const [addPaymentOpen, setAddPaymentOpen] = useState(false);
  const [clientAllocationOpen, setClientAllocationOpen] = useState(false);
  const [managingReceipt, setManagingReceipt] = useState<CreditClientPaymentRow | null>(null);

  const modesQ = useReceiptModes('CREDIT');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(search.trim()), 400);
    return () => clearTimeout(t);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debounced, status, mode, range, limit]);

  const q = useCreditClientPayments({ search: debounced, status, mode, dateRange: range, page, limit });
  const s = q.data?.summary;

  const printReceipt = async (r: CreditClientPaymentRow) => {
    try {
      const { data } = await api.get(`${CREDIT_PAYMENT_BASE}/${r.receipt_id}`);
      const txId = data?.data?.cash_transaction_id;
      if (!txId) {
        message.warning('No cash transaction for this receipt');
        return;
      }
      await printCashSalesReceiveVoucherPdf(txId);
    } catch (e: any) {
      message.error(e?.response?.data?.message || e?.message || 'Failed to print receipt');
    }
  };

  const columns: ColumnsType<CreditClientPaymentRow> = [
    {
      title: 'Payment No.',
      dataIndex: 'receipt_no',
      width: 150,
      fixed: 'left',
      render: (v: string, r) => (
        <Button type="link" style={{ padding: 0, ...mono }} onClick={() => navigate(`${CREDIT_PAYMENT_BASE}/${r.receipt_id}`)}>
          {v}
        </Button>
      ),
    },
    { title: 'Date', dataIndex: 'receipt_date', width: 110, align: 'center', render: fmtDate },
    {
      title: 'Client',
      dataIndex: 'client_name',
      width: 240,
      ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    { title: 'Payment Mode', dataIndex: 'receipt_mode', width: 140, render: (v: string) => <Tag style={TAG}>{modeLabel(v)}</Tag> },
    { title: 'Type', dataIndex: 'payment_type', width: 125, render: paymentTypeLabel },
    {
      title: 'Amount Received',
      dataIndex: 'receipt_amount',
      width: 150,
      align: 'right',
      render: (v: number) => <Text strong style={mono}>{formatCurrency(v)}</Text>,
    },
    {
      title: 'Allocated',
      dataIndex: 'allocated_amount',
      width: 140,
      align: 'right',
      render: (v: number) => <Text style={mono}>{formatCurrency(v)}</Text>,
    },
    {
      title: 'On Account / Advance',
      dataIndex: 'unallocated_amount',
      width: 160,
      align: 'right',
      render: (v: number) => <Text style={{ ...mono, color: v > 0 ? '#b54708' : undefined }}>{formatCurrency(v)}</Text>,
    },
    {
      title: 'Status',
      dataIndex: 'receipt_status',
      width: 140,
      align: 'center',
      render: (v: string) => <Tag color={statusColor(v)} style={{ ...TAG, fontWeight: 500 }}>{statusLabel(v)}</Tag>,
    },
    {
      title: 'Action',
      key: 'action',
      width: 110,
      align: 'center',
      fixed: 'right',
      render: (_, r) => (
        <Space size={2}>
          {r.receipt_status === 'RECEIPT_CONFIRMED' &&
            Number(r.unallocated_amount) > 0.01 &&
            ['ON_ACCOUNT', 'ADVANCE'].includes(String(r.payment_type).toUpperCase()) && (
              <Tooltip title="Manage invoices using this On-Account / Advance balance">
                <Button
                  type="text"
                  size="small"
                  icon={<SwapOutlined />}
                  aria-label="Manage invoice allocation"
                  onClick={() => setManagingReceipt(r)}
                />
              </Tooltip>
            )}
          <Tooltip title="View payment">
            <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => navigate(`${CREDIT_PAYMENT_BASE}/${r.receipt_id}`)} />
          </Tooltip>
          {r.receipt_status !== 'RECEIPT_REVERSED' && (
            <Tooltip title="Print payment receipt">
              <Button type="text" size="small" icon={<PrinterOutlined />} onClick={() => printReceipt(r)} />
            </Tooltip>
          )}
        </Space>
      ),
    },
  ];

  const kpi = (label: string, value: React.ReactNode, color: string) => (
    <Col xs={12} md={6}>
      <Card size="small" style={{ borderRadius: 8, borderLeft: `3px solid ${color}` }} styles={{ body: { padding: '8px 12px' } }}>
        <Text type="secondary" style={{ fontSize: 12 }}>{label}</Text>
        <div style={{ fontSize: 16, fontWeight: 600 }}>{value}</div>
      </Card>
    </Col>
  );

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <Title level={5} style={{ margin: 0 }}>Customer Receipts</Title>
          <Space size={6}>
            <Button size="small" icon={<SwapOutlined />} onClick={() => setClientAllocationOpen(true)}>
              Allocate Advance / On-Account
            </Button>
            <Button type="primary" size="small" icon={<PlusOutlined />} onClick={() => setAddPaymentOpen(true)}>
              Add Receipt
            </Button>
          </Space>
        </div>
      </Card>

      <Row gutter={8} style={{ marginBottom: 4 }}>
        {kpi('Payments', s?.count ?? 0, '#722ed1')}
        {kpi('Total Received', formatCurrency(s?.receiptTotal ?? 0), '#1677ff')}
        {kpi('Allocated to Invoices', formatCurrency(s?.allocatedTotal ?? 0), '#52c41a')}
        {kpi('On Account / Advance', formatCurrency(s?.unallocatedTotal ?? 0), '#fa8c16')}
      </Row>

      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: '8px 10px' } }}>
        <Space wrap size={6}>
          <Select
            size="small"
            allowClear
            placeholder="Payment mode"
            style={{ width: 160 }}
            value={mode}
            loading={modesQ.isLoading}
            onChange={(v) => setMode(v ?? null)}
            options={(modesQ.data ?? []).map((m) => ({ value: m.code, label: m.name }))}
          />
          <Select
            size="small"
            allowClear
            placeholder="Status"
            style={{ width: 160 }}
            value={status}
            onChange={(v) => setStatus(v ?? null)}
            options={STATUS_OPTIONS}
          />
          <CashierDateRangeFilter value={range} onChange={setRange} />
          <Input
            size="small"
            allowClear
            prefix={<SearchOutlined />}
            placeholder="Payment no, client, reference…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            style={{ width: 240 }}
          />
          <Button size="small" icon={<ReloadOutlined />} onClick={() => q.refetch()} loading={q.isFetching}>
            Refresh
          </Button>
        </Space>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <ConfigProvider theme={{ components: { Table: { cellPaddingBlockSM: 3, cellPaddingInlineSM: 8, cellFontSizeSM: 12, headerBg: '#fafafa' } } }}>
          <Table<CreditClientPaymentRow>
            columns={columns}
            dataSource={q.data?.rows ?? []}
            rowKey="receipt_id"
            size="small"
            loading={q.isLoading}
            scroll={{ x: 1400 }}
            pagination={{
              current: page,
              pageSize: limit,
              total: q.data?.total ?? 0,
              size: 'small',
              showSizeChanger: true,
              showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
              onChange: (p, ps) => {
                setPage(p);
                if (ps !== limit) setLimit(ps);
              },
            }}
            locale={{ emptyText: q.error ? 'Failed to load payments. Try Refresh.' : 'No credit client payments found' }}
          />
        </ConfigProvider>
      </Card>

      {/* Mount the form only while open so its hooks/effects don't run (and can't loop) on the list page. */}
      <ClientBalanceAllocationModal
        open={clientAllocationOpen}
        onClose={() => setClientAllocationOpen(false)}
        onSuccess={() => { void q.refetch(); }}
      />

      {addPaymentOpen && (
        <CreditClientPaymentFormPage
          open={addPaymentOpen}
          onClose={() => setAddPaymentOpen(false)}
          onSuccess={() => { q.refetch(); }}
        />
      )}

      <ManageReceiptInvoiceAllocationModal
        open={!!managingReceipt}
        receipt={managingReceipt}
        onClose={() => setManagingReceipt(null)}
        onSuccess={() => {
          setManagingReceipt(null);
          void q.refetch();
        }}
      />
    </div>
  );
};

export default CreditClientPaymentListPage;