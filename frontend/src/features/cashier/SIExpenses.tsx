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
  Pagination,
  message,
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
  // Pagination state
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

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

  // ✅ Declare expenses BEFORE anything that uses it
  const { data: expenses = [], isLoading, refetch, isFetching } = useSIExpenses(filters);
  const { data: summary } = useCashierSummary();
  const markPaidMutation = useMarkExpensePaid();

  // ✅ Now safe to use expenses
  const pagedExpenses = useMemo(() => {
    const start = (page - 1) * pageSize;
    return expenses.slice(start, start + pageSize);
  }, [expenses, page, pageSize]);

  // Client options derived from live data (optional)
  const clientOptions = useMemo(
    () =>
      Array.from(new Set(expenses.map((e) => e.client).filter(Boolean))).map((c) => ({
        value: c,
        label: c,
      })),
    [expenses],
  );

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
          message.success('Payment confirmed successfully.');
          setConfirmModal((s) => ({ ...s, open: false }));
          setDrawerOpen(false);
        },
        onError: (error) => {
          message.error(error instanceof Error ? error.message : 'Failed to confirm payment.');
        },
      },
    );
  };

  const columns: ColumnsType<SIExpense> = [
    { title: 'Expense No', dataIndex: 'expenseNo', key: 'expenseNo', width: 120, fixed: 'left' },
    { title: 'Sales Invoice', dataIndex: 'salesInvoice', key: 'salesInvoice', width: 160 },
    { title: 'Client', dataIndex: 'client', key: 'client', width: 160, ellipsis: true },
    { title: 'Contact Person', dataIndex: 'contactPerson', key: 'contactPerson', width: 140, ellipsis: true },
    {
      title: 'Expense Amount',
      dataIndex: 'expenseAmount',
      key: 'expenseAmount',
      width: 130,
      align: 'right',
      render: (v: number) => currency(v),
    },
    {
      title: 'Remark 1',
      dataIndex: 'r1',
      key: 'r1',
      width: 160,
      ellipsis: true,
      render: (v: string | null | undefined) => v || '—',
    },
    {
      title: 'Remark 2',
      dataIndex: 'r2',
      key: 'r2',
      width: 160,
      ellipsis: true,
      render: (v: string | null | undefined) => v || '—',
    },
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
      width: 110,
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
    <div style={{ padding: 12, background: '#f5f6f8', minHeight: '100%' }}>
      {/* Header */}
      <Title level={5} style={{ margin: '0 0 8px' }}>
        SI Expenses
      </Title>

      {/* KPI cards */}
      <div style={{ marginBottom: 8 }}>
        <Row gutter={8}>
          <Col span={8}>
            <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
              <Space size={8} align="center">
                <ClockCircleOutlined style={{ color: '#fa8c16', fontSize: 16 }} />
                <div>
                  <Text type="secondary" style={{ fontSize: 12 }}>Pending Expenses</Text>
                  <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>
                    {summary?.pendingExpenses ?? 0}
                  </div>
                </div>
              </Space>
            </Card>
          </Col>
          <Col span={8}>
            <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
              <Space size={8} align="center">
                <CheckCircleOutlined style={{ color: '#52c41a', fontSize: 16 }} />
                <div>
                  <Text type="secondary" style={{ fontSize: 12 }}>Today's Payments</Text>
                  <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>
                    {summary?.todaysPayments ?? 0}
                  </div>
                </div>
              </Space>
            </Card>
          </Col>
          <Col span={8}>
            <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
              <Space size={8} align="center">
                <DollarOutlined style={{ color: '#1677ff', fontSize: 16 }} />
                <div>
                  <Text type="secondary" style={{ fontSize: 12 }}>Today's Payment Amount</Text>
                  <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>
                    {(summary?.todaysPaymentAmount ?? 0).toFixed(2)}
                  </div>
                </div>
              </Space>
            </Card>
          </Col>
        </Row>
      </div>

      {/* Filters */}
      <Card size="small" style={{ marginBottom: 8, borderRadius: 8 }}>
        <Space wrap size={8}>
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
            options={clientOptions}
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
      <Card
        size="small"
        style={{ borderRadius: 8 }}
        styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column', height: 'calc(100vh - 320px)' } }}
      >
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <Table
            columns={columns}
            dataSource={pagedExpenses}
            rowKey="id"
            loading={isLoading}
            size="small"
            sticky
            scroll={{ x: 1100, y: 'calc(100vh - 380px)' }}
            pagination={false}
          />
        </div>
        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            padding: '8px 16px',
            borderTop: '1px solid #f0f0f0',
            background: '#fff',
          }}
        >
          <Pagination
            current={page}
            pageSize={pageSize}
            total={expenses.length}
            showSizeChanger
            showTotal={(t, r) => `${r[0]}-${r[1]} of ${t} items`}
            onChange={(p, ps) => {
              setPage(p);
              setPageSize(ps);
            }}
          />
        </div>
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