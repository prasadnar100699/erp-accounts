import { Table, Typography, Tooltip, Button, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { AdvanceExpense } from '../types/employeeExpense.types';
import { formatDate } from '@/features/payables/purchase-expense/utils/formatters';
import { EyeOutlined, FileTextOutlined, PlusOutlined, FileDoneOutlined } from '@ant-design/icons';
import { formatCurrency } from '@/lib/currencyFormatting';
import {
  natureTagColor,
  paymentModeLabel,
  paymentModeTagColor,
  normalizePaymentMode,
  rowKeyOf,
} from '../utils/employeeExpense.utils';
import { EmployeePaymentCell } from './EmployeePaymentCell';
import { AttachmentCell } from './EmployeeExpenseAttachments';
import '@/features/payables/purchase-expense/styles/purchase-expense.css';

const { Text } = Typography;
const dash = <span className="text-slate-400">—</span>;

interface Props {
  data: AdvanceExpense[];
  loading: boolean;
  scrollY?: number;
  onView: (record: AdvanceExpense) => void;
  onBookExpense: (record: AdvanceExpense) => void;
  onCreatePayment: (record: AdvanceExpense) => void;
  onDownloadVoucher: (record: AdvanceExpense) => void;
}

export function AdvanceExpenseTable({
  data,
  loading,
  scrollY,
  onView,
  onBookExpense,
  onCreatePayment,
  onDownloadVoucher,
}: Props) {
  const money = (v: number | null | undefined, cur?: string | null) =>
    v == null ? (
      dash
    ) : (
      <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
        {formatCurrency(v, { currencyCode: cur })}
      </span>
    );

  const columns: ColumnsType<AdvanceExpense> = [
    {
      title: 'Entry No.',
      key: 'advanceId',
      width: 150,
      fixed: 'left',
      sorter: (a, b) => (a.advanceId || '').localeCompare(b.advanceId || ''),
      render: (_, r) => (
        <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
          {r.advanceId || `ADV-${r.id}`}
        </Text>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'createdOn',
      width: 115,
      sorter: (a, b) =>
        new Date(a.createdOn ?? 0).getTime() - new Date(b.createdOn ?? 0).getTime(),
      render: (v) => <span style={{ fontSize: 12 }}>{formatDate(v)}</span>,
    },
    {
      title: 'Employee',
      dataIndex: 'employeeName',
      width: 160,
      ellipsis: true,
      render: (v, r) =>
        v ? (
          <Tooltip title={`#${r.employeeId}`}>
            <span style={{ fontSize: 12 }}>{v}</span>
          </Tooltip>
        ) : r.employeeId != null ? (
          <span style={{ fontSize: 12 }}>#{r.employeeId}</span>
        ) : (
          dash
        ),
    },
    {
      title: 'Expense Name',
      dataIndex: 'expenseName',
      width: 180,
      ellipsis: true,
      sorter: (a, b) => (a.expenseName || '').localeCompare(b.expenseName || ''),
      render: (v) =>
        v ? (
          <Tooltip title={v}>
            <span className="font-medium text-slate-800" style={{ fontSize: 12 }}>
              {v}
            </span>
          </Tooltip>
        ) : (
          dash
        ),
    },
    {
      title: 'Purpose / Description',
      key: 'purpose',
      width: 200,
      ellipsis: true,
      render: (_, r) => {
        const text = r.purpose || r.description;
        return text ? (
          <Tooltip title={text}>
            <span className="text-slate-600" style={{ fontSize: 12 }}>
              {text}
            </span>
          </Tooltip>
        ) : (
          dash
        );
      },
    },
    {
      title: 'Nature',
      dataIndex: 'expenseNature',
      width: 100,
      align: 'center',
      render: (v) => (
        <Tag color={natureTagColor(v)} style={{ margin: 0, fontSize: 11 }}>
          {v}
        </Tag>
      ),
    },
    {
      title: 'Payment Mode',
      dataIndex: 'paymentMode',
      width: 120,
      align: 'center',
      render: (v: string | null | undefined) =>
        v ? (
          <Tag color={paymentModeTagColor(v)} style={{ margin: 0, fontSize: 11 }}>
            {paymentModeLabel(v)}
          </Tag>
        ) : (
          dash
        ),
    },
    {
      title: 'Lines',
      dataIndex: 'lineCount',
      align: 'center',
      width: 70,
    },
    {
      title: 'Requested Amount',
      dataIndex: 'requestedAmount',
      align: 'right',
      width: 140,
      sorter: (a, b) => Number(a.requestedAmount ?? 0) - Number(b.requestedAmount ?? 0),
      render: (v, r) => money(v, r.currency),
    },
    {
      title: 'Approved Amount',
      dataIndex: 'approvedAmount',
      align: 'right',
      width: 140,
      render: (v, r) => money(v, r.currency),
    },
    {
      title: 'Attachments',
      key: 'attachments',
      width: 110,
      align: 'center',
      render: (_, r) => <AttachmentCell items={r.attachments} />,
    },
    {
      title: 'Accounting',
      key: 'accounting',
      width: 300,
      align: 'center',
      render: (_, r) => {
        const hasJournalVoucher = Boolean(r.expenseJournalEntryId || r.expenseBooked);
        const hasPaymentVoucher = Boolean(r.paymentId || r.paymentVoucherNumber || r.paymentPosted);

        if (!hasJournalVoucher && !hasPaymentVoucher) {
          return <Tag style={{ margin: 0, fontSize: 11 }}>Not booked</Tag>;
        }

        return (
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 4 }}>
            {hasJournalVoucher && (
              <Tooltip title={r.expenseVoucherNumber ? `Journal Voucher ${r.expenseVoucherNumber}` : 'Journal Voucher'}>
                <Tag color="purple" style={{ margin: 0, fontSize: 11 }}>
                  Journal Voucher{r.expenseVoucherNumber ? ` · ${r.expenseVoucherNumber}` : ''}
                </Tag>
              </Tooltip>
            )}
            {hasPaymentVoucher && (
              <Tooltip title={r.paymentVoucherNumber ? `Payment Voucher ${r.paymentVoucherNumber}` : 'Payment Voucher'}>
                <Tag color="blue" style={{ margin: 0, fontSize: 11 }}>
                  Payment Voucher{r.paymentVoucherNumber ? ` · ${r.paymentVoucherNumber}` : ''}
                </Tag>
              </Tooltip>
            )}
          </div>
        );
      },
    },
    {
      title: 'Payment',
      key: 'payment',
      width: 160,
      align: 'center',
      render: (_, r) => {
        const isCash = normalizePaymentMode(r.paymentMode) === 'CASH';
        const isCashPaid = r.cashierStatus === 'PAID' || Boolean(r.cashPaid);

        if (isCashPaid) {
          return <Tag color="green" style={{ margin: 0, fontSize: 11 }}>Cash Paid</Tag>;
        }
        if (isCash) {
          return <Tag color="orange" style={{ margin: 0, fontSize: 11 }}>Pending</Tag>;
        }
        return (
          <EmployeePaymentCell
            paymentPosted={r.paymentPosted}
            paymentVoucherNumber={r.paymentVoucherNumber}
            cashPaid={false}
          />
        );
      },
    },
    {
        title: 'Actions',
        key: 'actions',
        width: 150,
      align: 'center',
      fixed: 'right',
      render: (_, r) => (
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 2 }}>
          <Tooltip title="View Details">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<EyeOutlined />}
              style={{ color: '#64748B' }}
              onClick={() => onView(r)}
            />
          </Tooltip>
          <Tooltip
            title={
              r.expenseBooked
                ? `Expense booked${r.expenseVoucherNumber ? ` · ${r.expenseVoucherNumber}` : ''}`
                : 'Book Expense'
            }
          >
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<FileTextOutlined />}
              style={{ color: r.expenseBooked ? undefined : '#722ED1' }}
              onClick={() => onBookExpense(r)}
            />
          </Tooltip>
          <Tooltip title="Create Payment Voucher">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<PlusOutlined />}
              style={{ color: '#1677FF' }}
              onClick={() => onCreatePayment(r)}
            />
          </Tooltip>
        </div>
      ),
    },
  ];

  return (
    <Table<AdvanceExpense>
      columns={columns}
      dataSource={data}
      rowKey={(r) => rowKeyOf('advance', r.id)}
      loading={loading}
      size="small"
      tableLayout="fixed"
      scroll={{ y: scrollY ?? 'calc(100vh - 340px)', x: 2010 }}
      pagination={{
        pageSize: 50,
        showSizeChanger: true,
        pageSizeOptions: ['20', '50', '100'],
        showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
        size: 'small',
        style: { margin: '4px 12px' },
      }}
      rowClassName={(r) => {
        const isCashPaid = r.cashierStatus === 'PAID' || Boolean(r.cashPaid);
        const hasPaymentVoucher = Boolean(r.paymentId || r.paymentVoucherNumber || r.paymentPosted);

        if (isCashPaid && hasPaymentVoucher) {
          return 'cash-paid-with-voucher-row transition';
        }
        if (isCashPaid) {
          return 'cash-paid-pending-voucher-row transition';
        }
        return 'hover:bg-slate-50 transition';
      }}
      onRow={(r) => {
        const isCashPaid = r.cashierStatus === 'PAID' || Boolean(r.cashPaid);
        const hasPaymentVoucher = Boolean(r.paymentId || r.paymentVoucherNumber || r.paymentPosted);

        return {
          style: isCashPaid
            ? { backgroundColor: hasPaymentVoucher ? '#dcfce7' : '#fef9c3' }
            : undefined,
        };
      }}
      className="purchase-expense-table"
    />
  );
}
