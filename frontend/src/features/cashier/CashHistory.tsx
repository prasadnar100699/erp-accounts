// src/features/cashier/CashHistory.tsx
//
// Page 2 of the Cashier module: read-only history of every settled cash
// transaction (received + paid), from the cash book (cash_transactions).

import React, { useMemo, useState } from 'react';
import { Button, Card, Col, DatePicker, Input, message, Row, Select, Space, Table, Tabs, Tag, Tooltip, Typography } from 'antd';
import { DownloadOutlined, PrinterOutlined, ReloadOutlined, SearchOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import {
  printCashPaymentVoucherPdf,
  printCashSalesReceiveVoucherPdf,
  usePaymentHistory,
} from './api/cashierApi';
import { ALL_DEPARTMENTS, DEPARTMENT_BY_SOURCE } from './api/cashVoucherAdapters';
import PaymentReceiptPrint from '../chart-of-accounts/cashier/components/PaymentReceiptPrint';
import { SOURCE_LABEL, type CashSourceType } from './types/cashVoucher.types';
import type { PaymentHistoryRecord, SIExpense } from './types/cashier.types';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

const fmtDateTime = (v?: string | null) =>
  v && dayjs(v).isValid() ? dayjs(v).format('DD MMM YYYY HH:mm') : '—';
const fmtAmount = (n: number) =>
  Number(n ?? 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const departmentOf = (r: PaymentHistoryRecord) =>
  DEPARTMENT_BY_SOURCE[r.expenseType as CashSourceType] ?? '—';
const typeLabel = (r: PaymentHistoryRecord) => SOURCE_LABEL[r.expenseType as CashSourceType] ?? (r.expenseType || '—');

function toReceipt(r: PaymentHistoryRecord): SIExpense {
  return {
    id: r.id,
    expenseNo: r.expenseNo,
    salesInvoice: r.salesInvoice,
    client: r.client,
    contactPerson: r.contactPerson,
    expenseAmount: r.amount,
    expenseType: r.expenseType,
    status: 'Paid',
    createdDate: r.paidDate,
    paymentDate: r.paidDate,
    remarks: r.remarks,
    cashierName: r.cashier,
    receiptNo: r.receiptNo,
  };
}

type Tab = 'ALL' | 'IN' | 'OUT';

const CashHistory: React.FC = () => {
  const [tab, setTab] = useState<Tab>('ALL');
  const [departments, setDepartments] = useState<string[]>([]);
  const [types, setTypes] = useState<string[]>([]);
  const [cashier, setCashier] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [range, setRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [receipt, setReceipt] = useState<SIExpense | null>(null);

  // Only search + dates go to the server. Department / type / cashier / direction
  // are filtered here (the API's `cashier` param expects a user id, not a name).
  const filters = useMemo(
    () => ({
      search,
      dateRange: range
        ? ([range[0].format('YYYY-MM-DD'), range[1].format('YYYY-MM-DD')] as [string, string])
        : null,
    }),
    [search, range],
  );
  const { data: history = [], isLoading, isFetching, refetch } = usePaymentHistory(filters);

  const printVoucher = async (record: PaymentHistoryRecord) => {
    try {
      if (record.direction === 'IN') {
        await printCashSalesReceiveVoucherPdf(record.id);
      } else {
        await printCashPaymentVoucherPdf(record.id);
      }
    } catch (error) {
      message.error(
        error instanceof Error
          ? error.message
          : `Failed to print cash ${record.direction === 'IN' ? 'receipt' : 'payment'} voucher`,
      );
    }
  };

  const cashierOptions = useMemo(
    () => Array.from(new Set(history.map((h) => h.cashier).filter(Boolean))).map((c) => ({ value: c, label: c })),
    [history],
  );

  const filtered = useMemo(
    () =>
      history.filter((h) => {
        if (tab !== 'ALL' && h.direction !== tab) return false;
        if (departments.length && !departments.includes(departmentOf(h))) return false;
        if (types.length && !types.includes(h.expenseType)) return false;
        if (cashier && h.cashier !== cashier) return false;
        return true;
      }),
    [history, tab, departments, types, cashier],
  );

  const totals = useMemo(() => {
    const sum = (d: 'IN' | 'OUT') => filtered.filter((h) => h.direction === d).reduce((s, h) => s + h.amount, 0);
    const received = sum('IN');
    const paid = sum('OUT');
    return { received, paid, net: received - paid };
  }, [filtered]);

  const exportCsv = () => {
    const head = ['Receipt No', 'Date', 'Type', 'Department', 'Direction', 'Reference', 'Client / Supplier / Ledger', 'Amount', 'Cashier', 'Remarks'];
    const body = filtered.map((h) => [
      h.receiptNo, fmtDateTime(h.paidDate), typeLabel(h), departmentOf(h),
      h.direction === 'IN' ? 'Received' : 'Paid', h.expenseNo, h.client,
      h.amount.toFixed(2), h.cashier, h.remarks ?? '',
    ]);
    const csv = [head, ...body].map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `cash-history-${dayjs().format('YYYY-MM-DD')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnsType<PaymentHistoryRecord> = [
    {
      title: 'Receipt No', dataIndex: 'receiptNo', width: 130, fixed: 'left',
      render: (v: string) => <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Date', dataIndex: 'paidDate', width: 165,
      sorter: (a, b) => new Date(a.paidDate || 0).getTime() - new Date(b.paidDate || 0).getTime(),
      render: (v: string) => fmtDateTime(v),
    },
    { title: 'Type', key: 'type', width: 150, render: (_, r) => <Tag>{typeLabel(r)}</Tag> },
    { title: 'Department', key: 'dept', width: 120, render: (_, r) => departmentOf(r) },
    {
      title: 'Direction', dataIndex: 'direction', width: 110, align: 'center',
      render: (d: 'IN' | 'OUT') => (
        <Tag color={d === 'IN' ? 'green' : 'volcano'} style={{ margin: 0 }}>{d === 'IN' ? 'Received' : 'Paid'}</Tag>
      ),
    },
    { title: 'Reference', dataIndex: 'expenseNo', width: 140, ellipsis: true },
    {
      title: 'Client / Supplier / Ledger', dataIndex: 'client', width: 220, ellipsis: true,
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Amount', dataIndex: 'amount', width: 140, align: 'right',
      sorter: (a, b) => a.amount - b.amount,
      render: (v: number, r) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12, color: r.direction === 'IN' ? '#389e0d' : '#cf1322' }}>
          {r.direction === 'IN' ? '+' : '−'} {fmtAmount(v)}
        </Text>
      ),
    },
    { title: 'Cashier', dataIndex: 'cashier', width: 150, render: (v: string) => v || '—' },
    { title: 'Remarks', dataIndex: 'remarks', width: 200, ellipsis: true, render: (v: string | null) => v || '—' },
    {
      title: 'Action', key: 'action', width: 100, align: 'center', fixed: 'right',
      render: (_, r) => (
        <Tooltip
          title={
            r.direction === 'OUT'
              ? 'Print cash payment voucher'
              : 'Print cash receipt voucher'
          }
        >
          <Button
            type="text"
            size="small"
            icon={<PrinterOutlined />}
            onClick={() => printVoucher(r)}
          />
        </Tooltip>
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
    <div style={{ padding: 12, background: '#f5f6f8', minHeight: '100%' }}>
      {/* <Title level={5} style={{ margin: '0 0 2px' }}>Cash Transaction History</Title>
      <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 12 }}>
        Every cash received and cash paid, from the cash book.
      </Text> */}

      <Row gutter={8} style={{ marginBottom: 8 }}>
        {kpi('Entries', filtered.length, '#722ed1')}
        {kpi('Total Received', fmtAmount(totals.received), '#52c41a')}
        {kpi('Total Paid', fmtAmount(totals.paid), '#f5222d')}
        {kpi('Net Casah', fmtAmount(totals.net), '#1677ff')}
      </Row>

      <Card size="small" style={{ marginBottom: 12, borderRadius: 8 }}>
        <Space wrap size={8}>
          <Select
            mode="multiple" allowClear maxTagCount="responsive" placeholder="Department (all)"
            value={departments} onChange={setDepartments} style={{ minWidth: 200 }}
            options={ALL_DEPARTMENTS.map((d) => ({ value: d, label: d }))}
          />
          <Select
            mode="multiple" allowClear maxTagCount="responsive" placeholder="Type (all)"
            value={types} onChange={setTypes} style={{ minWidth: 200 }}
            options={(Object.keys(SOURCE_LABEL) as CashSourceType[]).map((k) => ({ value: k, label: SOURCE_LABEL[k] }))}
          />
          <Select
            allowClear showSearch placeholder="Cashier" value={cashier}
            onChange={(v) => setCashier(v ?? null)} style={{ width: 170 }} options={cashierOptions}
          />
          <RangePicker
            value={range}
            onChange={(v) => setRange(v && v[0] && v[1] ? [v[0], v[1]] : null)}
            format="DD-MMM-YYYY" style={{ width: 250 }}
          />
          <Input
            placeholder="Receipt, reference, party…" prefix={<SearchOutlined />}
            value={search} onChange={(e) => setSearch(e.target.value)} allowClear style={{ width: 230 }}
          />
          <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching}>Refresh</Button>
          <Button icon={<DownloadOutlined />} onClick={exportCsv} disabled={!filtered.length}>Export CSV</Button>
        </Space>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          activeKey={tab}
          onChange={(k) => setTab(k as Tab)}
          style={{ padding: '0 12px' }}
          items={[
            { key: 'ALL', label: 'All' },
            { key: 'IN', label: 'Cash Received' },
            { key: 'OUT', label: 'Cash Paid' },
          ]}
        />
        <Table<PaymentHistoryRecord>
          columns={columns}
          dataSource={filtered}
          rowKey="id"
          loading={isLoading}
          size="small"
          scroll={{ x: 1450 }}
          pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}` }}
          locale={{ emptyText: 'No cash transactions found' }}
        />
      </Card>

      <PaymentReceiptPrint open={!!receipt} expense={receipt} onClose={() => setReceipt(null)} />
    </div>
  );
};

export default CashHistory;
