// src/features/expenses/sti-expense/STIExpenses.tsx
import React, { useMemo, useState } from 'react';
import { Table, Button, Space, Typography, Card, Pagination, Tooltip, Tag } from 'antd';
import { EyeOutlined, FileTextOutlined, PrinterOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';

import { useSTIExpenses, useExpenseStatistics, useRefreshExpenses } from './api/expenseApi';
import { useExpenseFilters } from './hooks/useExpenseFilters';
import ExpenseToolbar from './components/ExpenseToolbar';
import ExpenseStatistics from './components/ExpenseStatistics';
import ExpenseStatusBadge from './components/ExpenseStatusBadge';
import ExpenseDetailsDrawer from './components/ExpenseDetailsDrawer';
import ExpenseJournalEntryModal from './components/ExpenseJournalEntryModal';
import PaymentReceiptPrint from '../../cashier/components/PaymentReceiptPrint';
import type { SIExpense } from './types/expense.types';
import type { ExpenseJournalSourceExpense } from './types/expenseJournal.types';
import type { SIExpense as CashierSIExpense } from '../../cashier/types/cashier.types';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

const { Title, Text } = Typography;

const currency = (v: number) =>
  formatCurrencyFromMaster(v);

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

// ExpenseJournalEntryModal (Journal Entry / "Book Expense") only needs a
// small read-only projection of the row -- adapt this module's SIExpense
// into that shape here.
// NOTE: this module's SIExpense doesn't expose a dedicated "expense date"
// field, so createdAt is used as the closest equivalent. Swap this for the
// real field (e.g. invoiceDate) if/when expense.types.ts adds one.
// Narration is seeded from the expense's R2 remark -- still editable in
// the modal, this just saves the accountant retyping it.
function toJournalExpense(record: SIExpense): ExpenseJournalSourceExpense {
  return {
    id: record.id,
    expenseNo: record.expenseNo,
    expenseDate: record.createdAt,
    client: record.clientName,
    amount: record.expenseAmount,
    status: String(record.paymentStatus),
    narration: record.r2 ?? '',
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
  const [journalExpense, setJournalExpense] = useState<SIExpense | null>(null);
  const [journalModalOpen, setJournalModalOpen] = useState(false);
  const [receiptExpense, setReceiptExpense] = useState<SIExpense | null>(null);

  // Drives the toolbar's "Book Expense" button — that button has no row
  // context of its own, so a single row must be picked from the table
  // first via the row-selection checkbox.
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);

  const { data: expenses = [], isLoading, isFetching } = useSTIExpenses(filters);
  const { data: statistics } = useExpenseStatistics();
  const refresh = useRefreshExpenses();

  const pagedExpenses = useMemo(() => {
    const start = (page - 1) * pageSize;
    return expenses.slice(start, start + pageSize);
  }, [expenses, page, pageSize]);

  const selectedRow = useMemo(
    () => expenses.find((e) => e.id === selectedRowKeys[0]) ?? null,
    [expenses, selectedRowKeys],
  );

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

  const handleBookExpense = (record: SIExpense) => {
    // Guard: already posted expenses cannot be booked again
    if (record.accountingStatus === 'POSTED') return;
    setJournalExpense(record);
    setJournalModalOpen(true);
  };

  const handleToolbarBookExpense = () => {
    if (selectedRow) handleBookExpense(selectedRow);
  };

  const handleJournalSuccess = (_result?: 'draft' | 'posted') => {
    // Refresh the list so accountingStatus / voucher fields update after post
    refresh();
    setSelectedRowKeys([]);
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
      render: (v: number) => ` ${currency(v)}`,
    },
    {
      title: 'R2',
      dataIndex: 'r2',
      key: 'r2',
      width: 120,
      ellipsis: true,
      render: (v: string | null) => v || '—',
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
      title: 'Accounting',
      dataIndex: 'accountingStatus',
      key: 'accountingStatus',
      width: 110,
      render: (status: SIExpense['accountingStatus']) => (
        <Tag color={status === 'POSTED' ? 'green' : 'orange'}>
          {status ?? 'PENDING'}
        </Tag>
      ),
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
          <Tooltip
            title={
              record.accountingStatus === 'POSTED'
                ? 'Already posted to GL'
                : 'Book Expense'
            }
          >
            <Button
              type="text"
              size="small"
              icon={<FileTextOutlined />}
              disabled={record.accountingStatus === 'POSTED'}
              onClick={() => handleBookExpense(record)}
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
        onBookExpense={handleToolbarBookExpense}
        bookExpenseDisabled={
          !selectedRow || selectedRow.accountingStatus === 'POSTED'
        }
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
            scroll={{ x: 1350, y: 'calc(100vh - 420px)' }}
            pagination={false}
            rowSelection={{
              type: 'radio',
              selectedRowKeys,
              onChange: (keys) => setSelectedRowKeys(keys),
            }}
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

      <ExpenseJournalEntryModal
        open={journalModalOpen}
        expense={journalExpense ? toJournalExpense(journalExpense) : null}
        onClose={() => setJournalModalOpen(false)}
        onSuccess={handleJournalSuccess}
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
