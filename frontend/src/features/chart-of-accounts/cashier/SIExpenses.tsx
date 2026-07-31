// src/features/cashier/SIExpenses.tsx
import React, { useMemo, useState } from 'react';
import {
  Table,
  Input,
  Select,
  DatePicker,
  Button,
  Tag,
  Space,
  Typography,
  Row,
  Col,
  Card,
  Statistic,
} from 'antd';
import {
  SearchOutlined,
  ReloadOutlined,
  DownloadOutlined,
  EyeOutlined,
  CheckCircleOutlined,
  PrinterOutlined,
  ClockCircleOutlined,
  DollarOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { useSIExpenses, useCashierSummary, useMarkExpensePaid, cashierLookups } from './api/cashierApi';
import ExpenseDetailsDrawer from './components/ExpenseDetailsDrawer';
import MarkPaidModal from './components/MarkPaidModal';
import PaymentReceiptPrint from './components/PaymentReceiptPrint';
import type { ExpenseStatus, SIExpense } from './types/cashier.types';

const { Title, Text } = Typography;
const { RangePicker } = DatePicker;

const STATUS_COLOR: Record<ExpenseStatus, string> = {
  Pending: 'orange',
  Paid: 'green',
  Cancelled: 'red',
};

const currency = (v: number) =>
  v.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const SIExpenses: React.FC = () => {
  // Filters
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<ExpenseStatus | 'All'>('All');
  const [client, setClient] = useState<string | null>(null);
  const [dateRange, setDateRange] = useState<[dayjs.Dayjs, dayjs.Dayjs] | null>(null);

  // Drawer / modal state
  const [selectedExpense, setSelectedExpense] = useState<SIExpense | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmModal, setConfirmModal] = useState<{
    open: boolean;
    paymentDate: dayjs.Dayjs;
    remarks: string;
  }>({ open: false, paymentDate: dayjs(), remarks: '' });
  const [receiptExpense, setReceiptExpense] = useState<SIExpense | null>(null);

  const filters = useMemo(
    () => ({
      search,
      status,
      client,
      dateRange: dateRange
        ? ([dateRange[0].format('YYYY-MM-DD'), dateRange[1].format('YYYY-MM-DD')] as [string, string])
        : null,
    }),
    [search, status, client, dateRange],
  );

  const { data: expenses = [], isLoading, refetch, isFetching } = useSIExpenses(filters);
  const { data: summary } = useCashierSummary();
  const markPaidMutation = useMarkExpensePaid();

  const handleView = (record: SIExpense) => {
    setSelectedExpense(record);
    setDrawerOpen(true);
  };

  const handleDrawerMarkPaid = (paymentDate: dayjs.Dayjs, remarks: string) => {
    setConfirmModal({ open: true, paymentDate, remarks });
  };

  const handleConfirmPayment = () => {
    if (!selectedExpense) return;
    markPaidMutation.mutate(
      {
        expenseId: selectedExpense.id,
        paymentDate: confirmModal.paymentDate.format('YYYY-MM-DD'),
        remarks: confirmModal.remarks,
      },
      {
        onSuccess: () => {
          setConfirmModal((s) => ({ ...s, open: false }));
          setDrawerOpen(false);
        },
      },
    );
  };

  const columns: ColumnsType<SIExpense> = [
    { title: 'Expense No', dataIndex: 'expenseNo', key: 'expenseNo', width: 120, fixed: 'left' },
    { title: 'Sales Invoice', dataIndex: 'salesInvoice', key: 'salesInvoice', width: 120 },
    { title: 'Client', dataIndex: 'client', key: 'client', width: 180, ellipsis: true },
    { title: 'Contact Person', dataIndex: 'contactPerson', key: 'contactPerson', width: 160, ellipsis: true },
    {
      title: 'Expense Amount',
      dataIndex: 'expenseAmount',
      key: 'expenseAmount',
      width: 140,
      align: 'right',
      render: (v: number) => `AED ${currency(v)}`,
    },
    { title: 'Expense Type', dataIndex: 'expenseType', key: 'expenseType', width: 150 },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 100,
      render: (s: ExpenseStatus) => <Tag color={STATUS_COLOR[s]}>{s}</Tag>,
    },
    {
      title: 'Created Date',
      dataIndex: 'createdDate',
      key: 'createdDate',
      width: 120,
      render: (d: string) => dayjs(d).format('DD-MMM-YYYY'),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 130,
      align: 'center',
      fixed: 'right',
      render: (_, record) => (
        <Space size="small">
          <Button type="text" size="small" icon={<EyeOutlined />} onClick={() => handleView(record)} />
          {record.status === 'Pending' && (
            <Button
              type="text"
              size="small"
              icon={<CheckCircleOutlined />}
              onClick={() => {
                setSelectedExpense(record);
                setConfirmModal({ open: true, paymentDate: dayjs(), remarks: '' });
              }}
            />
          )}
          {record.status === 'Paid' && (
            <Button
              type="text"
              size="small"
              icon={<PrinterOutlined />}
              onClick={() => setReceiptExpense(record)}
            />
          )}
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: 16, background: '#f5f6f8', minHeight: '100%' }}>
      {/* Header */}
      <div style={{ marginBottom: 12 }}>
        <Title level={5} style={{ margin: 0 }}>
          SI Expenses
        </Title>
        <Text type="secondary" style={{ fontSize: 13 }}>
          Pending cash expenses awaiting payment.
        </Text>
      </div>

      {/* KPI cards */}
      <Row gutter={12} style={{ marginBottom: 12 }}>
        <Col span={6}>
          <Card size="small" style={{ borderRadius: 8 }}>
            <Statistic
              title="Pending Expenses"
              value={summary?.pendingExpenses ?? 0}
              prefix={<ClockCircleOutlined style={{ color: '#fa8c16' }} />}
              valueStyle={{ fontSize: 20 }}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card size="small" style={{ borderRadius: 8 }}>
            <Statistic
              title="Today's Payments"
              value={summary?.todaysPayments ?? 0}
              prefix={<CheckCircleOutlined style={{ color: '#52c41a' }} />}
              valueStyle={{ fontSize: 20 }}
            />
          </Card>
        </Col>
        <Col span={6}>
          <Card size="small" style={{ borderRadius: 8 }}>
            <Statistic
              title="Today's Payment Amount"
              value={summary?.todaysPaymentAmount ?? 0}
              precision={2}
              prefix={<DollarOutlined style={{ color: '#1677ff' }} />}
              valueStyle={{ fontSize: 20 }}
              suffix="AED"
            />
          </Card>
        </Col>
      </Row>

      {/* Filters */}
      <Card size="small" style={{ marginBottom: 12, borderRadius: 8 }}>
        <Space wrap size={12}>
          <Input
            placeholder="Search expense no, invoice, client..."
            prefix={<SearchOutlined />}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            allowClear
            style={{ width: 260 }}
          />
          <Select
            value={status}
            onChange={setStatus}
            style={{ width: 140 }}
            options={[
              { value: 'All', label: 'All Status' },
              { value: 'Pending', label: 'Pending' },
              { value: 'Paid', label: 'Paid' },
              { value: 'Cancelled', label: 'Cancelled' },
            ]}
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
          <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching}>
            Refresh
          </Button>
          <Button icon={<DownloadOutlined />} disabled={!expenses.length}>
            Export
          </Button>
        </Space>
      </Card>

      {/* Table */}
      <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Table
          columns={columns}
          dataSource={expenses}
          rowKey="id"
          loading={isLoading}
          size="small"
          sticky
          scroll={{ x: 1200, y: 'calc(100vh - 400px)' }}
          pagination={{ pageSize: 20, showSizeChanger: true, showTotal: (t, r) => `${r[0]}-${r[1]} of ${t} items` }}
        />
      </Card>

      {/* Details Drawer */}
      <ExpenseDetailsDrawer
        open={drawerOpen}
        expense={selectedExpense}
        onClose={() => setDrawerOpen(false)}
        onMarkPaid={handleDrawerMarkPaid}
      />

      {/* Confirm Payment Modal */}
      <MarkPaidModal
        open={confirmModal.open}
        expense={selectedExpense}
        paymentDate={confirmModal.paymentDate}
        remarks={confirmModal.remarks}
        loading={markPaidMutation.isPending}
        onCancel={() => setConfirmModal((s) => ({ ...s, open: false }))}
        onConfirm={handleConfirmPayment}
      />

      {/* Print Receipt */}
      <PaymentReceiptPrint
        open={!!receiptExpense}
        expense={receiptExpense}
        onClose={() => setReceiptExpense(null)}
      />
    </div>
  );
};

export default SIExpenses;
