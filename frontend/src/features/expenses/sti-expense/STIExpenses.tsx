// src/features/expense/STIExpenses.tsx
import React, { useMemo, useState } from 'react';
import { Table, Button, Space, Typography, Card, Pagination, Tooltip } from 'antd';
import { EyeOutlined, FileTextOutlined, PrinterOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { useSTIExpenses, useExpenseStatistics, useRefreshExpenses } from './api/expenseApi';
import { useExpenseFilters } from './hooks/useExpenseFilters';
import ExpenseToolbar from './components/ExpenseToolbar';
import ExpenseStatistics from './components/ExpenseStatistics';
import ExpenseStatusBadge from './components/ExpenseStatusBadge';
import ExpenseDetailsDrawer from './components/ExpenseDetailsDrawer';
import ExpenseAccountingDrawer from './components/ExpenseAccountingDrawer';
import PaymentReceiptPrint from '../../cashier/components/PaymentReceiptPrint';
import type { SIExpense } from './types/expense.types';
import type { SIExpense as CashierSIExpense } from '../../cashier/types/cashier.types';

const { Title, Text } = Typography;

const currency = (v: number) =>
  v.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// PaymentReceiptPrint (reused from cashier) expects the cashier SIExpense
// shape -- adapt this module's row into that shape for display only.
function toReceiptExpense(record: SIExpense): CashierSIExpense {
  return {
    id: record.id,
    expenseNo: record.expenseNo,
    salesInvoice: record.salesInvoiceNo,
    client: record.clientName,
    contactPerson: record.contactPerson,
    expenseAmount: record.expenseAmount,
    expenseType: record.expenseType,
    status: 'Paid',
    createdDate: record.createdAt,
    paymentDate: record.paymentDate,
    remarks: record.remarks,
    cashierName: record.paidByName,
    receiptNo: record.receiptNo,
  };
}

const STIExpenses: React.FC = () => {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const {
    search, setSearch,
    status, setStatus,
    client, setClient,
    dateRange, setDateRange,
    filters,
  } = useExpenseFilters();

  const [selectedExpense, setSelectedExpense] = useState<SIExpense | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [accountingExpense, setAccountingExpense] = useState<SIExpense | null>(null);
  const [accountingOpen, setAccountingOpen] = useState(false);
  const [receiptExpense, setReceiptExpense] = useState<SIExpense | null>(null);

  const { data: expenses = [], isLoading, isFetching } = useSTIExpenses(filters);
  const { data: statistics } = useExpenseStatistics();
  const refresh = useRefreshExpenses();

  const pagedExpenses = useMemo(() => {
    const start = (page - 1) * pageSize;
    return expenses.slice(start, start + pageSize);
  }, [expenses, page, pageSize]);

  const clientOptions = useMemo(
    () =>
      Array.from(new Set(expenses.map((e) => e.clientName).filter(Boolean))).map((c) => ({
        value: c,
        label: c,
      })),
    [expenses],
  );

  const handleView = (record: SIExpense) => {
    setSelectedExpense(record);
    setDrawerOpen(true);
  };

  const columns: ColumnsType<SIExpense> = [
    { title: 'Expense No', dataIndex: 'expenseNo', key: 'expenseNo', width: 120, fixed: 'left' },
    { title: 'Sales Invoice', dataIndex: 'salesInvoiceNo', key: 'salesInvoiceNo', width: 160 },
    { title: 'Client', dataIndex: 'clientName', key: 'clientName', width: 160, ellipsis: true },
    { title: 'Contact Person', dataIndex: 'contactPerson', key: 'contactPerson', width: 140, ellipsis: true },
    {
      title: 'Expense Amount',
      dataIndex: 'expenseAmount',
      key: 'expenseAmount',
      width: 130,
      align: 'right',
      render: (v: number) => `AED ${currency(v)}`,
    },
    {
      title: 'Payment Date',
      dataIndex: 'paymentDate',
      key: 'paymentDate',
      width: 120,
      render: (d: string | null) => (d ? dayjs(d).format('DD-MMM-YYYY') : '—'),
    },
    { title: 'Confirmed By', dataIndex: 'paidByName', key: 'paidByName', width: 140, ellipsis: true },
    {
      title: 'Payment Status',
      dataIndex: 'paymentStatus',
      key: 'paymentStatus',
      width: 120,
      render: (s: SIExpense['paymentStatus']) => <ExpenseStatusBadge status={s} />,
    },
    {
      title: 'Created Date',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 120,
      render: (d: string) => (d ? dayjs(d).format('DD-MMM-YYYY') : '—'),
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
          <Tooltip title="Available in next release">
            <Button
              type="text"
              size="small"
              icon={<FileTextOutlined />}
              disabled
              onClick={() => {
                setAccountingExpense(record);
                setAccountingOpen(true);
              }}
            />
          </Tooltip>
          <Button
            type="text"
            size="small"
            icon={<PrinterOutlined />}
            onClick={() => setReceiptExpense(record)}
          />
        </Space>
      ),
    },
  ];

  return (
    <div style={{ padding: 12, background: '#f5f6f8', minHeight: '100%' }}>
      <Title level={5} style={{ margin: '0 0 4px' }}>
        SI Expenses
      </Title>
      <Text type="secondary" style={{ fontSize: 13, display: 'block', marginBottom: 8 }}>
        Manage confirmed SI expenses received from Cashier.
      </Text>

      <ExpenseStatistics data={statistics} />

      <ExpenseToolbar
        search={search}
        onSearchChange={setSearch}
        status={status}
        onStatusChange={setStatus}
        client={client}
        onClientChange={setClient}
        clientOptions={clientOptions}
        dateRange={dateRange}
        onDateRangeChange={setDateRange}
        onRefresh={refresh}
        refreshing={isFetching}
        exportDisabled={!expenses.length}
      />

      <Card
        size="small"
        style={{ borderRadius: 8 }}
        styles={{ body: { padding: 0, display: 'flex', flexDirection: 'column', height: 'calc(100vh - 360px)' } }}
      >
        <div style={{ flex: 1, overflow: 'hidden' }}>
          <Table
            columns={columns}
            dataSource={pagedExpenses}
            rowKey="id"
            loading={isLoading}
            size="small"
            sticky
            scroll={{ x: 1200, y: 'calc(100vh - 420px)' }}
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

      <ExpenseDetailsDrawer
        open={drawerOpen}
        expense={selectedExpense}
        onClose={() => setDrawerOpen(false)}
      />

      <ExpenseAccountingDrawer
        open={accountingOpen}
        expense={accountingExpense}
        onClose={() => setAccountingOpen(false)}
      />

      <PaymentReceiptPrint
        open={!!receiptExpense}
        expense={receiptExpense ? toReceiptExpense(receiptExpense) : null}
        onClose={() => setReceiptExpense(null)}
      />
    </div>
  );
};

export default STIExpenses;