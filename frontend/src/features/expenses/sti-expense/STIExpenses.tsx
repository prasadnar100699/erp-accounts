// src/features/expenses/sti-expense/STIExpenses.tsx
import React, { useMemo, useState } from 'react';
import { Table, Button, Space, Typography, Card, Tooltip, Tag, Tabs, ConfigProvider } from 'antd';
import { EyeOutlined, FileTextOutlined, PrinterOutlined } from '@ant-design/icons';
import type { ColumnsType } from 'antd/es/table';
import dayjs from 'dayjs';
import { useSTIExpenses, useMergedStiGroups, useRefreshExpenses } from './api/expenseApi';
import { useExpenseFilters } from './hooks/useExpenseFilters';
import ExpenseToolbar from './components/ExpenseToolbar';
import ExpenseStatusBadge from './components/ExpenseStatusBadge';
import ExpenseDetailsDrawer from './components/ExpenseDetailsDrawer';
import ExpenseJournalEntryModal from './components/ExpenseJournalEntryModal';
import PaymentReceiptPrint from '../../cashier/components/PaymentReceiptPrint';
import MergedStiTab from './components/MergedStiTab';
import type { SIExpense } from './types/expense.types';
import type { ExpenseJournalSourceExpense } from './types/expenseJournal.types';
import type { SIExpense as CashierSIExpense } from '../../cashier/types/cashier.types';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

const { Text } = Typography;

const currency = (v: number) => formatCurrencyFromMaster(v);
const fmtDate = (d?: string | null) => (d && dayjs(d).isValid() ? dayjs(d).format('DD MMM YYYY') : '—');
const TAG_STYLE: React.CSSProperties = { margin: 0, fontSize: 11, lineHeight: '18px', padding: '0 6px', fontWeight: 500 };
const ACTION_BTN_STYLE: React.CSSProperties = { height: 22, padding: '0 6px', fontSize: 12 };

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

function toJournalExpense(record: SIExpense): ExpenseJournalSourceExpense {
  return {
    id: record.id,
    expenseNo: record.expenseNo,
    expenseDate: record.createdAt,
    client: record.clientName,
    amount: record.remainingAmount,
    status: String(record.paymentStatus),
    narration: record.r2 ?? '',
  };
}

const STIExpenses: React.FC = () => {
  const [activeTab, setActiveTab] = useState<'single' | 'merged'>('single');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const {
    search, setSearch,
    status, setStatus,
    client, setClient,
    dateRange, setDateRange,
    filters,
  } = useExpenseFilters();

  const { data: expenses = [], isLoading, isFetching } = useSTIExpenses(filters);
  const { data: mergedGroups = [] } = useMergedStiGroups({ search: '' });

  const [selectedExpense, setSelectedExpense] = useState<SIExpense | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [journalExpense, setJournalExpense] = useState<SIExpense | null>(null);
  const [journalModalOpen, setJournalModalOpen] = useState(false);
  const [receiptExpense, setReceiptExpense] = useState<SIExpense | null>(null);
  const [selectedRowKeys, setSelectedRowKeys] = useState<React.Key[]>([]);
  const refresh = useRefreshExpenses();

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
    if (record.accountingStatus === 'POSTED') return;
    setJournalExpense(record);
    setJournalModalOpen(true);
  };

  const handleToolbarBookExpense = () => {
    if (selectedRow) handleBookExpense(selectedRow);
  };

  const handleJournalSuccess = () => {
    refresh();
    setSelectedRowKeys([]);
  };

  const columns: ColumnsType<SIExpense> = [
    {
      title: 'Expense No',
      dataIndex: 'expenseNo',
      key: 'expenseNo',
      width: 110,
      fixed: 'left',
      render: (v: string) => <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>{v}</Text>,
    },
    {
      title: 'Sales Invoice',
      dataIndex: 'salesInvoiceNo',
      key: 'salesInvoiceNo',
      width: 150,
      render: (v: string) => <Text style={{ fontFamily: 'monospace', fontSize: 12 }}>{v || '—'}</Text>,
    },
    {
      title: 'Client',
      dataIndex: 'clientName',
      key: 'clientName',
      width: 190,
      ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Contact Person',
      dataIndex: 'contactPerson',
      key: 'contactPerson',
      width: 150,
      ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Expense Amount',
      dataIndex: 'expenseAmount',
      key: 'expenseAmount',
      width: 135,
      align: 'right',
      sorter: (a, b) => a.expenseAmount - b.expenseAmount,
      render: (v: number) => (
        <Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {currency(v)}
        </Text>
      ),
    },
    {
      title: 'Posted',
      dataIndex: 'postedAmount',
      key: 'postedAmount',
      width: 130,
      align: 'right',
      sorter: (a, b) => a.postedAmount - b.postedAmount,
      render: (v: number) => (
        <Text style={{ fontFamily: 'monospace', fontSize: 12, color: v > 0 ? '#389e0d' : undefined }}>
          {currency(v)}
        </Text>
      ),
    },
    {
      title: 'Remaining',
      dataIndex: 'remainingAmount',
      key: 'remainingAmount',
      width: 130,
      align: 'right',
      sorter: (a, b) => a.remainingAmount - b.remainingAmount,
      render: (v: number) => (
        <Text
          strong={v > 0}
          style={{ fontFamily: 'monospace', fontSize: 12, color: v > 0 ? '#cf1322' : undefined }}
        >
          {currency(v)}
        </Text>
      ),
    },
    {
      title: 'R2',
      dataIndex: 'r2',
      key: 'r2',
      width: 120,
      ellipsis: { showTitle: false },
      render: (v: string | null) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Payment Date',
      dataIndex: 'paymentDate',
      key: 'paymentDate',
      width: 110,
      align: 'center',
      render: (d: string | null) => fmtDate(d),
    },
    {
      title: 'Confirmed By',
      dataIndex: 'paidByName',
      key: 'paidByName',
      width: 140,
      ellipsis: { showTitle: false },
      render: (v: string) => <Tooltip title={v}>{v || '—'}</Tooltip>,
    },
    {
      title: 'Payment Status',
      dataIndex: 'paymentStatus',
      key: 'paymentStatus',
      width: 110,
      align: 'center',
      render: (s: SIExpense['paymentStatus']) => <ExpenseStatusBadge status={s} />,
    },
    {
      title: 'Accounting',
      dataIndex: 'accountingStatus',
      key: 'accountingStatus',
      width: 105,
      align: 'center',
      render: (st: SIExpense['accountingStatus']) => (
        <Tag
          color={st === 'POSTED' ? 'green' : st === 'PARTIAL' ? 'blue' : 'orange'}
          style={TAG_STYLE}
        >
          {st ?? 'PENDING'}
        </Tag>
      ),
    },
    {
      title: 'Created Date',
      dataIndex: 'createdAt',
      key: 'createdAt',
      width: 110,
      align: 'center',
      render: (d: string) => fmtDate(d),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 115,
      align: 'center',
      fixed: 'right',
      render: (_, record) => (
        <Space size={2}>
          <Tooltip title="View details">
            <Button
              type="text"
              size="small"
              style={ACTION_BTN_STYLE}
              icon={<EyeOutlined />}
              onClick={() => handleView(record)}
            />
          </Tooltip>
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
              style={ACTION_BTN_STYLE}
              icon={<FileTextOutlined />}
              disabled={record.accountingStatus === 'POSTED'}
              onClick={() => handleBookExpense(record)}
            />
          </Tooltip>
          <Tooltip title="Print receipt">
            <Button
              type="text"
              size="small"
              style={ACTION_BTN_STYLE}
              icon={<PrinterOutlined />}
              onClick={() => setReceiptExpense(record)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ background: '#f5f6f8', minHeight: '100%' }}>
      <Card size="small" style={{ marginBottom: 4, borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
        <Tabs
          size="small"
          tabBarGutter={16}
          tabBarStyle={{ margin: 0 }}
          style={{ padding: '0 10px' }}
          activeKey={activeTab}
          onChange={(k) => setActiveTab(k as 'single' | 'merged')}
          items={[
            { key: 'single', label: `Single STI (${expenses.length})` },
            { key: 'merged', label: `Merged Cash Payments (${mergedGroups.length})` },
          ]}
        />
      </Card>

      {activeTab === 'single' ? (
        <>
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
            bookExpenseDisabled={!selectedRow || selectedRow.accountingStatus === 'POSTED'}
            onRefresh={refresh}
            refreshing={isFetching}
            exportDisabled={!expenses.length}
          />

          <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: 0 } }}>
            <ConfigProvider
              theme={{
                components: {
                  Table: {
                    cellPaddingBlockSM: 3,
                    cellPaddingInlineSM: 8,
                    cellFontSizeSM: 12,
                    headerBg: '#fafafa',
                  },
                },
              }}
            >
              <Table<SIExpense>
                columns={columns}
                dataSource={expenses}
                rowKey="id"
                loading={isLoading}
                size="small"
                scroll={{ x: 1450 }}
                rowSelection={{
                  type: 'radio',
                  selectedRowKeys,
                  onChange: (keys) => setSelectedRowKeys(keys),
                }}
                pagination={{
                  current: page,
                  pageSize,
                  total: expenses.length,
                  size: 'small',
                  showSizeChanger: true,
                  showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
                  onChange: (p, ps) => {
                    setPage(p);
                    if (ps !== pageSize) setPageSize(ps);
                  },
                }}
                locale={{ emptyText: 'No confirmed SI expenses found' }}
              />
            </ConfigProvider>
          </Card>
        </>
      ) : (
        <MergedStiTab />
      )}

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