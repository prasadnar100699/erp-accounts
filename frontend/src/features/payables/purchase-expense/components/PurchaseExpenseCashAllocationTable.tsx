// src/features/payables/purchase-expense/components/PurchaseExpenseCashAllocationTable.tsx
import { Table, Typography, Tooltip, Button, Space, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, PlusOutlined, FileDoneOutlined, FileTextOutlined } from '@ant-design/icons';
import type { PendingAllocation, CashEntryStatus } from '../types/cashAllocation.types';
import { formatAmount, formatDate } from '../utils/formatters';
import { PurchaseExpenseProgress } from './PurchaseExpenseProgress';
import { cashState } from './listUi';

const { Text } = Typography;
const small = (v: React.ReactNode) => <span style={{ fontSize: 12 }} className="text-slate-600">{v}</span>;
const money = (v: React.ReactNode) => <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>{v}</span>;
const time = (v?: string | null) => new Date(v ?? 0).getTime();

const STATUS_META: Record<CashEntryStatus, { label: string; color: string }> = {
  NOT_PAID: { label: 'Cash not paid', color: 'default' },
  CASH_PAID: { label: 'Cash paid · allocation pending', color: 'processing' },
  PAID: { label: 'Allocated', color: 'success' },
};

const action = (title: string, icon: React.ReactNode, color: string, onClick: () => void, disabled = false) => (
  <Tooltip title={title}>
    <Button type="text" shape="circle" size="small" aria-label={title} icon={icon}
      disabled={disabled} style={{ color: disabled ? '#bfbfbf' : color }} onClick={onClick} />
  </Tooltip>
);

interface Props {
  data: PendingAllocation[];
  loading: boolean;
  scrollY?: number | string;
  onAddEntries: (record: PendingAllocation) => void;
  onBookExpense: (record: PendingAllocation) => void;
  onView?: (record: PendingAllocation) => void;
  onDownloadVoucher?: (record: PendingAllocation) => void;
}

export function PurchaseExpenseCashAllocationTable(p: Props) {
  const columns: ColumnsType<PendingAllocation> = [
    {
      title: 'Invoice', key: 'invoice', width: 150, fixed: 'left',
      sorter: (a, b) => (a.invoiceNumber || '').localeCompare(b.invoiceNumber || ''),
      render: (_, r) => (
        <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
          {r.invoiceNumber || `PE-${r.expenseId}`}
        </Text>
      ),
    },
    {
      title: 'Invoice date', dataIndex: 'invoiceDate', width: 115,
      sorter: (a, b) => time(a.invoiceDate) - time(b.invoiceDate),
      render: (v) => small(v ? formatDate(v) : '—'),
    },
    {
      title: 'Status', key: 'status', width: 270,
      render: (_, r) => {
        const meta = STATUS_META[r.status ?? 'NOT_PAID'];
        return (
          <Space direction="vertical" size={2}>
            <Tag color={meta.color} style={{ margin: 0 }}>{meta.label}</Tag>
            <PurchaseExpenseProgress mode="cash"
              expenseBooked={!!r.expenseBooked} expenseJournalPosted={!!r.expenseJournalPosted}
              cashPaid={!!r.cashPaid} cashAllocated={!!r.cashAllocated} />
            {r.paymentVoucherNumber && (
              <Text type="secondary" style={{ fontSize: 11 }}>{r.paymentVoucherNumber}</Text>
            )}
          </Space>
        );
      },
    },
    {
      title: 'Account Name', dataIndex: 'accountName', width: 200, ellipsis: true,
      render: (v, r) => small(v || r.payeeName || '—'),
    },
    { title: 'Parameter', dataIndex: 'parameterNames', width: 180, ellipsis: true, render: (v) => small(v || '—') },
    { title: 'Container', dataIndex: 'containerNo', width: 140, ellipsis: true, render: (v) => small(v || '—') },
    {
      title: 'Payment Method', dataIndex: 'paymentMethod', width: 130,
      render: (v) => <Tag style={{ margin: 0, fontSize: 11 }}>{(v || 'CASH').toUpperCase()}</Tag>,
    },
    {
      title: 'Payment Date', dataIndex: 'paymentDate', width: 125,
      sorter: (a, b) => time(a.paymentDate) - time(b.paymentDate),
      render: (v) => small(v ? formatDate(v) : '—'),
    },
    { title: 'Approved By', dataIndex: 'approvedBy', width: 150, ellipsis: true, render: (v) => small(v || '—') },
    {
      title: 'Foreign', key: 'foreign', align: 'right', width: 150,
      sorter: (a, b) => Number(a.amount ?? 0) - Number(b.amount ?? 0),
      render: (_, r) => money(formatAmount(r.amount, r.currencyCode)),
    },
    {
      title: 'Local Value', key: 'localValue', align: 'right', width: 160,
      sorter: (a, b) => Number(a.localAmount ?? 0) - Number(b.localAmount ?? 0),
      render: (_, r) => money(r.localAmount != null ? formatAmount(r.localAmount, r.localCurrency) : '—'),
    },
    {
      title: 'Actions', key: 'actions', width: 160, align: 'center', fixed: 'right',
      render: (_, r) => (
        <Space size={2}>
          {action('View Details', <EyeOutlined />, '#64748B', () => p.onView?.(r))}
          {action(r.expenseBooked ? 'Expense already booked' : 'Book Expense', <FileTextOutlined />, '#722ED1',
            () => p.onBookExpense(r), r.expenseBooked)}
          {action(
            r.status === 'CASH_PAID' ? 'Add Entries (Dr Payee / Cr Cash)'
              : r.status === 'PAID' ? 'Already allocated' : 'Record cash payment first',
            <PlusOutlined />, '#1677FF', () => p.onAddEntries(r), r.status !== 'CASH_PAID')}
          {action('Voucher Print Preview', <FileDoneOutlined />, '#13C2C2',
            () => p.onDownloadVoucher?.(r), r.status !== 'PAID')}
        </Space>
      ),
    },
  ];

  return (
    <Table<PendingAllocation>
      columns={columns}
      dataSource={p.data}
      rowKey="expenseId"
      loading={p.loading}
      locale={{ emptyText: 'No cashier-confirmed cash expenses are waiting for Accounts' }}
      size="small"
      tableLayout="fixed"
      scroll={{ y: p.scrollY, x: 1930 }}
      pagination={{
        pageSize: 50, showSizeChanger: true, pageSizeOptions: ['20', '50', '100'], size: 'small',
        showTotal: (t, range) => `${range[0]}-${range[1]} of ${t}`, style: { margin: '4px 12px' },
      }}
      rowClassName={(r) => `li-row-${cashState(r)}`}
      className="purchase-expense-table"
    />
  );
}

export default PurchaseExpenseCashAllocationTable;