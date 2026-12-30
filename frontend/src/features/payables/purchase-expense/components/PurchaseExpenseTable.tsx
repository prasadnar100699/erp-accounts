// src/features/payables/purchase-expense/components/PurchaseExpenseTable.tsx
import { Table, Typography, Space, Tooltip, Button, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, PlusOutlined, FileTextOutlined, FileDoneOutlined } from '@ant-design/icons';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import { PurchaseExpenseStatusBadge } from './PurchaseExpenseStatusBadge';
import { PurchaseExpenseProgress } from './PurchaseExpenseProgress';
import { PurchaseExpenseEmptyState } from './PurchaseExpenseEmptyState';
import { bankState } from './listUi';
import { formatAmount, formatDate } from '../utils/formatters';
import { getReimbursementLabel, getReimbursementTagColor, isForeignCurrency } from '../utils/purchaseExpense.utils';

const { Text } = Typography;
const dash = <span className="text-slate-400" style={{ fontSize: 12 }}>—</span>;
const small = (v: React.ReactNode) => <span style={{ fontSize: 12 }} className="text-slate-600">{v}</span>;
const money = (v: React.ReactNode) => <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>{v}</span>;
const isExo = (r: PurchaseExpense) => r.type === 'Exoneration';
const isPaid = (r: PurchaseExpense) =>
  !!r.paymentPosted || String(r.paymentStatus || '').toUpperCase() === 'PAID';

const action = (title: string, icon: React.ReactNode, color: string, onClick: () => void, disabled = false) => (
  <Tooltip title={title}>
    <Button type="text" shape="circle" size="small" aria-label={title} icon={icon}
      disabled={disabled} style={{ color: disabled ? '#bfbfbf' : color }} onClick={onClick} />
  </Tooltip>
);

interface Props {
  data: PurchaseExpense[];
  loading: boolean;
  scrollY?: number | string;
  hasFilters: boolean;
  onResetFilters: () => void;
  onCreate: () => void;
  onView: (record: PurchaseExpense) => void;
  onBookExpense: (record: PurchaseExpense) => void;
  onCreatePayment: (record: PurchaseExpense) => void;
  onDownloadVoucher: (record: PurchaseExpense) => void;
}

export function PurchaseExpenseTable(p: Props) {
  const columns: ColumnsType<PurchaseExpense> = [
    {
      title: 'Invoice / Voucher', key: 'invoice', width: 150, ellipsis: true, fixed: 'left',
      sorter: (a, b) => (a.invoiceNumber || a.invoiceOrVoucherNumber || '')
        .localeCompare(b.invoiceNumber || b.invoiceOrVoucherNumber || ''),
      render: (_, r) => (
        <div>
          <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
            {r.invoiceNumber || r.invoiceOrVoucherNumber || '—'}
          </Text>
          {r.containerNo && <div className="text-[11px] text-slate-500">Container: {r.containerNo}</div>}
        </div>
      ),
    },
    {
      title: 'Date', dataIndex: 'date', width: 110,
      sorter: (a, b) => new Date(a.date ?? 0).getTime() - new Date(b.date ?? 0).getTime(),
      render: (v) => small(formatDate(v)),
    },
    {
      title: 'Status', key: 'status', width: 240,
      render: (_, r) => (
        <div>
          <PurchaseExpenseStatusBadge status={isPaid(r) ? 'PAID' : r.accountingStatus || r.status} />
          <PurchaseExpenseProgress mode="bank"
            expenseBooked={r.expenseBooked === true}
            expenseJournalPosted={r.expenseJournalPosted === true}
            paymentCreated={r.paymentId != null}
            paymentPosted={isPaid(r)}
            cancelled={r.active != null && Number(r.active) === 0} />
        </div>
      ),
    },
    {
      title: 'Supporting Account', dataIndex: 'supportingAccountName', width: 180, ellipsis: true,
      render: (v, r) => isExo(r) ? dash : <Tooltip title={v || ''}>{small(v || '—')}</Tooltip>,
    },
    {
      title: 'Amount', dataIndex: 'amount', align: 'right', width: 140,
      sorter: (a, b) => Number(a.amount ?? 0) - Number(b.amount ?? 0),
      render: (v, r) => money(formatAmount(v, r.currencyCode)),
    },
    {
      title: 'Exchange Rate', key: 'fxRate', width: 160,
      render: (_, r) => {
        if (isExo(r) || !isForeignCurrency(r)) return dash;
        if (r.fxRateMissing || r.fxRate == null) return <Tag color="error" style={{ margin: 0 }}>MISSING</Tag>;
        const rate = Number(r.fxRate).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
        return money(`1 ${r.currencyCode} = ${rate} ${r.localCurrency}`);
      },
    },
    {
      title: 'Local Value', key: 'amountLocal', width: 140, align: 'right',
      render: (_, r) => {
        const local = r.amountLocal ?? r.outstandingAmountLocal;
        return isExo(r) || !isForeignCurrency(r) || local == null
          ? dash : money(formatAmount(local, r.localCurrency));
      },
    },
    {
      title: 'Method', dataIndex: 'paymentMethod', width: 110,
      render: (v, r) => isExo(r) ? dash : small(v || '—'),
    },
    {
      title: 'Reimbursement', key: 'reimbursement', width: 130, align: 'center',
      render: (_, r) => {
        if (isExo(r)) return dash;
        const value = getReimbursementLabel(r);
        return <Tag color={getReimbursementTagColor(value)} style={{ fontSize: 11, margin: 0 }}>{value}</Tag>;
      },
    },
    {
      title: 'Transport', dataIndex: 'transportMode', width: 100,
      render: (v, r) => isExo(r) ? dash : small(v || (r.isLocal === false ? 'International' : 'Local')),
    },
    {
      title: 'Actions', key: 'actions', width: 160, align: 'center', fixed: 'right',
      render: (_, r) => {
        const booked = r.expenseBooked === true;
        const paid = r.paymentId != null || r.paymentPosted === true;
        const bookLabel = isExo(r) ? 'Book Exoneration' : 'Book Expense';
        return (
          <Space size={2}>
            {action('View Details', <EyeOutlined />, '#64748B', () => p.onView(r))}
            {action(booked ? 'Already booked' : bookLabel, <FileTextOutlined />, '#722ED1',
              () => p.onBookExpense(r), booked)}
            {action(paid ? 'Payment already created' : 'Create Payment', <PlusOutlined />, '#1677FF',
              () => p.onCreatePayment(r), paid)}
            {action('Voucher Print Preview', <FileDoneOutlined />, '#13C2C2', () => p.onDownloadVoucher(r))}
          </Space>
        );
      },
    },
  ];

  if (p.data.length === 0 && !p.loading) {
    return <PurchaseExpenseEmptyState hasFilters={p.hasFilters} onReset={p.onResetFilters} onCreate={p.onCreate} />;
  }

  return (
    <Table<PurchaseExpense>
      columns={columns}
      dataSource={p.data}
      rowKey={(r) => `PE-${r.expenseId}`}
      loading={p.loading}
      size="small"
      tableLayout="fixed"
      scroll={{ y: p.scrollY, x: 1760 }}
      pagination={{
        pageSize: 50, showSizeChanger: true, pageSizeOptions: ['20', '50', '100'], size: 'small',
        showTotal: (t, range) => `${range[0]}-${range[1]} of ${t}`, style: { margin: '4px 12px' },
      }}
      rowClassName={(r) => `li-row-${bankState(r)}`}
      className="purchase-expense-table"
    />
  );
}