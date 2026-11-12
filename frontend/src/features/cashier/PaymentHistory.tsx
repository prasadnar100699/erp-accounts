// src/features/cashier/PaymentHistory.tsx
import React, { useMemo, useState } from 'react';
import { Table, Input, Select, DatePicker, Button, Space, Typography, Card, Tag } from 'antd';
import { SearchOutlined, ReloadOutlined, DownloadOutlined, EyeOutlined, PrinterOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { usePaymentHistory, cashierLookups } from './api/cashierApi';
import PaymentReceiptPrint from './components/PaymentReceiptPrint';
import type { PaymentHistoryRecord, SIExpense } from './types/cashier.types';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

const currency = (v: number) =>
  v.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Adapts a payment history row into the shape PaymentReceiptPrint expects.
function toReceiptExpense(record: PaymentHistoryRecord): SIExpense {
  return {
    id: record.id,
    expenseNo: record.expenseNo,
    salesInvoice: record.salesInvoice,
    client: record.client,
    contactPerson: record.contactPerson,
    expenseAmount: record.amount,
    expenseType: record.expenseType,
    status: 'Paid',
    createdDate: record.paidDate,
    paymentDate: record.paidDate,
    remarks: record.remarks,
    cashierName: record.cashier,
    receiptNo: record.receiptNo,
  };
}

const PaymentHistory: React.FC = () => {
  const [search, setSearch] = useState('');
  const [client, setClient] = useState<string | null>(null);
  const [cashier, setCashier] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);
  const [receiptRecord, setReceiptRecord] = useState<PaymentHistoryRecord | null>(null);

  const filters = useMemo(
    () => ({
      search,
      client,
      cashier,
      dateRange: dateRange
        ? ([dateRange[0].format('YYYY-MM-DD'), dateRange[1].format('YYYY-MM-DD')] as [string, string])
        : null,
    }),
    [search, client, cashier, dateRange],
  );

  const { data: history = [], isLoading, refetch, isFetching } = usePaymentHistory(filters);

  const columns: ColumnsType<PaymentHistoryRecord> = [
    { title: 'Receipt No', dataIndex: 'receiptNo', key: 'receiptNo', width: 130, fixed: 'left' },
    {
      title: 'Type',
      dataIndex: 'expenseType',
      width: 140,
      render: (t: string) => {
        const label =
          t === 'PURCHASE_EXPENSE' ? 'Purchase Expense' :
          t === 'SI_EXPENSE' ? 'SI Expense' :
          t === 'PAYROLL' ? 'Payroll' : t || '—';
        return <Tag>{label}</Tag>;
      },
    },
    {
      title: 'Direction',
      dataIndex: 'direction',
      key: 'direction',
      width: 100,
      render: (direction: 'IN' | 'OUT') => (
        <Tag color={direction === 'IN' ? 'green' : 'volcano'}>{direction}</Tag>
      ),
    },
    { title: 'Expense No', dataIndex: 'expenseNo', key: 'expenseNo', width: 120 },
    { title: 'Sales Invoice', dataIndex: 'salesInvoice', key: 'salesInvoice', width: 120 },
    { title: 'Client', dataIndex: 'client', key: 'client', width: 180, ellipsis: true },
    {
      title: 'Amount',
      dataIndex: 'amount',
      key: 'amount',
      width: 130,
      align: 'right',
      render: (v: number) => ` ${currency(v)}`,
    },
    {
      title: 'Paid Date',
      dataIndex: 'paidDate',
      key: 'paidDate',
      width: 120,
      render: (d: string) => dayjs(d).format('DD-MMM-YYYY'),
    },
    { title: 'Cashier', dataIndex: 'cashier', key: 'cashier', width: 150 },
    {
      title: 'Actions',
      key: 'actions',
      width: 110,
      align: 'center',
      fixed: 'right',
      render: (_, record) => (
        <Space size="small">
          <Button type="text" size="small" icon={<EyeOutlined />} />
          <Button
            type="text"
            size="small"
            icon={<PrinterOutlined />}
            onClick={() => setReceiptRecord(record)}
          />
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: 16, background: '#f5f6f8', minHeight: '100%' }}>
      <div style={{ marginBottom: 12 }}>
        <Title level={5} style={{ margin: 0 }}>
          Payment History
        </Title>
        <Text type="secondary" style={{ fontSize: 13 }}>
          Record of all completed SI expense payments.
        </Text>
      </div>

      <Card size="small" style={{ marginBottom: 12, borderRadius: 8 }}>
        <Space wrap size={12}>
          <Input
            placeholder="Search receipt no, expense no, invoice..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 260 }}
          />
          <RangePicker
            value={dateRange}
            onChange={(vals) => setDateRange(vals && vals[0] && vals[1] ? [vals[0], vals[1]] : null)}
            format="DD-MMM-YYYY"
            style={{ width: 240 }}
          />
          <Select
            placeholder="Client"
            allowClear
            value={client}
            onChange={setClient}
            style={{ width: 200 }}
            options={cashierLookups.clients.map((c) => ({ value: c, label: c }))}
          />
          <Select
            placeholder="Cashier"
            allowClear
            value={cashier}
            onChange={setCashier}
            style={{ width: 180 }}
            options={cashierLookups.cashiers.map((c) => ({ value: c, label: c }))}
          />
          <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching}>
            Refresh
          </Button>
          <Button icon={<DownloadOutlined />} disabled={!history.length}>
            Export
          </Button>
        </Space>
      </Card>

      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Table
          columns={columns}
          dataSource={history}
          rowKey="id"
          loading={isLoading}
          size="small"
          sticky
          scroll={{ x: 1100, y: 'calc(100vh - 360px)' }}
          pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (t, r) => `${r[0]}-${r[1]} of ${t} items` }}
        />
      </Card>

      <PaymentReceiptPrint
        open={!!receiptRecord}
        expense={receiptRecord ? toReceiptExpense(receiptRecord) : null}
        onClose={() => setReceiptRecord(null)}
      />
    </div>
  );
};

export default PaymentHistory;
