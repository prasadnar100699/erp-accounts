// src/features/cashier/SIExpenses.tsx
import React, { useMemo, useState, type CSSProperties } from 'react';
import {
  Table,
  Input,
  Select,
  DatePicker,
  Button,
  Tag,
  Space,
  Typography,
  Tooltip,
  message,
} from 'antd';
import {
  SearchOutlined,
  ReloadOutlined,
  DownloadOutlined,
  EyeOutlined,
  CheckCircleOutlined,
  PrinterOutlined,
} from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { useSIExpenses, useCashierSummary, useMarkExpensePaid } from './api/cashierApi';
import ExpenseDetailsDrawer from './components/ExpenseDetailsDrawer';
import MarkPaidModal from './components/MarkPaidModal';
import PaymentReceiptPrint from './components/PaymentReceiptPrint';
import type { ExpenseStatus, SIExpense } from './types/cashier.types';

const { Text } = Typography;
const { RangePicker } = DatePicker;

const STATUS_COLOR: Record<ExpenseStatus, string> = {
  Pending: 'orange',
  Paid: 'green',
  Cancelled: 'red',
};

const actionBtnStyle = (color: string): CSSProperties => ({ color });

const formatDate = (val?: string | null) =>
  val && dayjs(val).isValid() ? dayjs(val).format('DD MMM YYYY') : '—';

const formatAmount = (val: string | number | null | undefined) => {
  const n = Number(val ?? 0);
  return isNaN(n)
    ? '—'
    : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const LEGEND = [
  { icon: <EyeOutlined />, label: 'View Details', color: '#64748B' },
  { icon: <CheckCircleOutlined />, label: 'Confirm Payment', color: '#52C41A' },
  { icon: <PrinterOutlined />, label: 'Payment Receipt Print', color: '#13C2C2' },
];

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

  const clientOptions = useMemo(
    () =>
      Array.from(new Set(expenses.map((e) => e.client).filter(Boolean))).map((c) => ({
        value: c,
        label: c,
      })),
    [expenses],
  );

  const totals = useMemo(
    () => ({
      amount: expenses.reduce((s, e) => s + Number(e.expenseAmount ?? 0), 0),
      pending: expenses.filter((e) => e.status === 'Pending').length,
      paid: expenses.filter((e) => e.status === 'Paid').length,
    }),
    [expenses],
  );

  const handleView = (record: SIExpense) => {
    setSelectedExpense(record);
    setDrawerOpen(true);
  };

  const openConfirm = (record: SIExpense) => {
    setSelectedExpense(record);
    setConfirmModal({ open: true, paymentDate: dayjs(), remarks: '' });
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

  const exportCSV = () => {
    const headers = [
      'Expense No', 'Sales Invoice', 'Client', 'Contact Person', 'Amount',
      'Remark 1', 'Remark 2', 'Status', 'Created Date', 'Payment Date',
    ];
    const rows = expenses.map((e) => [
      e.expenseNo,
      e.salesInvoice,
      e.client,
      e.contactPerson,
      Number(e.expenseAmount ?? 0).toFixed(2),
      e.r1 ?? '',
      e.r2 ?? '',
      e.status,
      formatDate(e.createdDate),
      formatDate(e.paymentDate),
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `si-expenses-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const columns: ColumnsType<SIExpense> = [
    {
      title: 'Expense No',
      dataIndex: 'expenseNo',
      key: 'expenseNo',
      width: 130,
      fixed: 'left',
      sorter: (a, b) => (a.expenseNo || '').localeCompare(b.expenseNo || ''),
      render: (v: string) => (
        <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
          {v}
        </Text>
      ),
    },
    {
      title: 'Sales Invoice',
      dataIndex: 'salesInvoice',
      key: 'salesInvoice',
      width: 150,
      ellipsis: true,
      render: (v: string) => (
        <span className="font-mono text-slate-600" style={{ fontSize: 12 }}>
          {v || '—'}
        </span>
      ),
    },
    {
      title: 'Status',
      dataIndex: 'status',
      key: 'status',
      width: 130,
      align: 'center',
      filters: [
        { text: 'Pending', value: 'Pending' },
        { text: 'Paid', value: 'Paid' },
        { text: 'Cancelled', value: 'Cancelled' },
      ],
      onFilter: (value, record) => record.status === value,
      render: (s: ExpenseStatus, r) => (
        <Space direction="vertical" size={0} style={{ alignItems: 'center' }}>
          <Tag color={STATUS_COLOR[s]} style={{ margin: 0, fontSize: 11, fontWeight: 500 }}>
            {s === 'Paid' ? 'Cash Paid' : s}
          </Tag>
          {s === 'Paid' && r.paymentDate && (
            <Text type="secondary" style={{ fontSize: 11 }}>
              {formatDate(r.paymentDate)}
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: 'Client',
      dataIndex: 'client',
      key: 'client',
      width: 180,
      ellipsis: true,
      sorter: (a, b) => (a.client || '').localeCompare(b.client || ''),
      render: (v: string) => (
        <Tooltip title={v || ''}>
          <span className="font-medium text-slate-800" style={{ fontSize: 13 }}>
            {v || '—'}
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'Contact Person',
      dataIndex: 'contactPerson',
      key: 'contactPerson',
      width: 150,
      ellipsis: true,
      render: (v: string) => (
        <span className="text-slate-600" style={{ fontSize: 12 }}>
          {v || '—'}
        </span>
      ),
    },
    {
      title: 'Expense Amount',
      dataIndex: 'expenseAmount',
      key: 'expenseAmount',
      width: 140,
      align: 'right',
      sorter: (a, b) => Number(a.expenseAmount ?? 0) - Number(b.expenseAmount ?? 0),
      render: (v: number) => (
        <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
          {formatAmount(v)}
        </span>
      ),
    },
    {
      title: 'Remark',
      dataIndex: 'r2',
      key: 'r2',
      width: 150,
      ellipsis: true,
      render: (v: string | null | undefined) => (
        <span className="text-slate-600" style={{ fontSize: 12 }}>{v || '—'}</span>
      ),
    },
    {
      title: 'Created Date',
      dataIndex: 'createdDate',
      key: 'createdDate',
      width: 120,
      sorter: (a, b) =>
        new Date(a.createdDate || 0).getTime() - new Date(b.createdDate || 0).getTime(),
      render: (d: string) => (
        <span className="text-slate-600" style={{ fontSize: 12 }}>{formatDate(d)}</span>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 130,
      align: 'center',
      fixed: 'right',
      render: (_, record) => {
        const isPending = record.status === 'Pending';
        const isPaid = record.status === 'Paid';

        return (
          <Space size={2}>
            <Tooltip title="View Details">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<EyeOutlined />}
                style={actionBtnStyle('#64748B')}
                onClick={() => handleView(record)}
              />
            </Tooltip>

            <Tooltip title={isPending ? 'Confirm Payment' : 'Payment already confirmed'}>
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<CheckCircleOutlined />}
                disabled={!isPending}
                style={actionBtnStyle(isPending ? '#52C41A' : '#bfbfbf')}
                onClick={() => openConfirm(record)}
              />
            </Tooltip>

            <Tooltip title={isPaid ? 'Payment Receipt Print' : 'Available after payment'}>
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<PrinterOutlined />}
                disabled={!isPaid}
                style={actionBtnStyle(isPaid ? '#13C2C2' : '#bfbfbf')}
                onClick={() => setReceiptExpense(record)}
              />
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', background: '#fff' }}>
      {/* Toolbar */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 flex items-center gap-3 flex-shrink-0 flex-wrap">
        <Input
          placeholder="Search expense no, invoice, client…"
          prefix={<SearchOutlined className="text-slate-400" />}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          allowClear
          style={{ maxWidth: 320 }}
        />
        <Select
          value={status}
          onChange={setStatus}
          style={{ width: 140 }}
          options={[
            { value: 'All', label: 'All Status' },
            { value: 'Pending', label: 'Pending' },
            { value: 'Paid', label: 'Cash Paid' },
            { value: 'Cancelled', label: 'Cancelled' },
          ]}
        />
        <RangePicker
          value={dateRange}
          onChange={(vals) =>
            setDateRange(vals && vals[0] && vals[1] ? [vals[0], vals[1]] : null)
          }
          format="DD-MMM-YYYY"
          style={{ width: 250 }}
        />
        <Select
          placeholder="Client"
          allowClear
          showSearch
          optionFilterProp="label"
          value={client}
          onChange={setClient}
          style={{ width: 200 }}
          options={clientOptions}
        />
        <Button icon={<ReloadOutlined />} onClick={() => refetch()} loading={isFetching}>
          Refresh
        </Button>
        <Button
          icon={<DownloadOutlined />}
          onClick={exportCSV}
          disabled={expenses.length === 0}
          style={{ marginLeft: 'auto', color: '#059669', borderColor: '#a7f3d0', background: '#ecfdf5' }}
        >
          Export CSV
        </Button>
      </div>

      {/* Totals strip */}
      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-8 text-sm flex-shrink-0 flex-wrap">
        <Space size="large" wrap>
          <span>
            <Text type="secondary">Total Amount: </Text>
            <Text strong>{formatAmount(totals.amount)}</Text>
          </span>
          <span>
            <Text type="secondary">Pending: </Text>
            <Text strong style={{ color: '#fa8c16' }}>{totals.pending}</Text>
          </span>
          <span>
            <Text type="secondary">Cash Paid: </Text>
            <Text strong style={{ color: '#52c41a' }}>{totals.paid}</Text>
          </span>
          <span>
            <Text type="secondary">Today&apos;s Payments: </Text>
            <Text strong>{summary?.todaysPayments ?? 0}</Text>
            <Text type="secondary"> ({formatAmount(summary?.todaysPaymentAmount ?? 0)})</Text>
          </span>
        </Space>
        <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
          Showing {expenses.length} entries
        </Text>
      </div>

      {/* Action legend */}
      <div className="bg-white border-b border-slate-200 px-5 py-1.5 flex items-center flex-wrap gap-x-5 gap-y-1 flex-shrink-0">
        {LEGEND.map((item) => (
          <span
            key={item.label}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
          >
            <span style={{ color: item.color, fontSize: 13, display: 'inline-flex' }}>
              {item.icon}
            </span>
            <Text type="secondary" style={{ fontSize: 11 }}>{item.label}</Text>
          </span>
        ))}
      </div>

      {/* Table */}
      <div style={{ flex: 1, overflow: 'hidden' }}>
        <Table<SIExpense>
          columns={columns}
          dataSource={expenses}
          rowKey="id"
          loading={isLoading}
          size="small"
          tableLayout="fixed"
          scroll={{ x: 1500, y: 'calc(100vh - 300px)' }}
          pagination={{
            pageSize: 50,
            showSizeChanger: true,
            pageSizeOptions: ['20', '50', '100'],
            showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`,
            size: 'small',
            style: { margin: '4px 12px' },
          }}
          rowClassName={() => 'hover:bg-slate-50 transition'}
          bordered={false}
          style={{ width: '100%' }}
          className="si-expenses-table"
          locale={{ emptyText: 'No SI expenses found' }}
        />
      </div>

      <style>{`
        .si-expenses-table .ant-table-thead > tr > th {
          background: #f1f5f9;
          font-size: 11px;
          font-weight: 600;
          text-transform: uppercase;
          letter-spacing: 0.04em;
          color: #475569;
          padding: 10px 12px;
          white-space: nowrap;
        }
        .si-expenses-table .ant-table-tbody > tr > td {
          padding: 8px 12px;
          border-bottom: 1px solid #f1f5f9;
        }
        .si-expenses-table .ant-table-tbody > tr:hover > td {
          background: rgba(248, 250, 252, 0.7) !important;
        }
        .si-expenses-table .ant-table-cell-fix-left,
        .si-expenses-table .ant-table-cell-fix-right {
          background: #fff;
        }
      `}</style>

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