import { Table, Typography, Tooltip, Button, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import type { AdvanceExpense } from '../types/employeeExpense.types';
import { formatDate } from '@/features/payables/purchase-expense/utils/formatters';
import { EyeOutlined, FileTextOutlined, PlusOutlined, FileDoneOutlined } from '@ant-design/icons';
import { formatCurrency } from '@/lib/currencyFormatting';
import {
  natureTagColor,
  paymentBlockedReason,
  paymentModeLabel,
  paymentModeTagColor,
  rowKeyOf,
} from '../utils/employeeExpense.utils';
import { EmployeePaymentCell } from './EmployeePaymentCell';

const { Text } = Typography;
const dash = <span className="text-slate-400">—</span>;

interface Props {
  data: AdvanceExpense[];
  loading: boolean;
  onView: (record: AdvanceExpense) => void;
  onBookExpense: (record: AdvanceExpense) => void;
  onCreatePayment: (record: AdvanceExpense) => void;
  onDownloadVoucher: (record: AdvanceExpense) => void;
}

export function AdvanceExpenseTable({
  data,
  loading,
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
      title: 'Advance ID',
      key: 'advanceId',
      width: 140,
      fixed: 'left',
      sorter: (a, b) => (a.advanceId || '').localeCompare(b.advanceId || ''),
      render: (_, r) => (
        <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
          {r.advanceId || `ADV-${r.id}`}
        </Text>
      ),
    },
    {
      title: 'Created',
      dataIndex: 'createdOn',
      width: 110,
      sorter: (a, b) =>
        new Date(a.createdOn ?? 0).getTime() - new Date(b.createdOn ?? 0).getTime(),
      render: (v) => <span style={{ fontSize: 12 }}>{formatDate(v)}</span>,
    },
    {
      title: 'Employee',
      dataIndex: 'employeeName',
      width: 170,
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
      title: 'Expense Description',
      dataIndex: 'expenseName',
      width: 160,
      ellipsis: true,
      render: (v) => (
        <Tooltip title={v || ''}>
          <span className="font-medium text-slate-800" style={{ fontSize: 12 }}>
            {v || dash}
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'Nature',
      dataIndex: 'expenseNature',
      width: 95,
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
      title: 'Approved Amount',
      dataIndex: 'approvedAmount',
      align: 'right',
      width: 140,
      sorter: (a, b) => Number(a.approvedAmount ?? 0) - Number(b.approvedAmount ?? 0),
      render: (v, r) => money(v, r.currency),
    },
    {
      title: 'Utilised',
      dataIndex: 'amountUtilised',
      align: 'right',
      width: 120,
      render: (v, r) => money(v, r.currency),
    },
    {
      title: 'Outstanding',
      dataIndex: 'outstandingBalance',
      align: 'right',
      width: 130,
      render: (v, r) => money(v, r.currency),
    },
    {
      title: 'Status',
      key: 'status',
      width: 100,
      align: 'center',
      render: (_, r) =>
        r.closed ? (
          <Tag color="green" style={{ margin: 0, fontSize: 11 }}>Closed</Tag>
        ) : r.overdue ? (
          <Tag color="red" style={{ margin: 0, fontSize: 11 }}>Overdue</Tag>
        ) : (
          <Tag color="blue" style={{ margin: 0, fontSize: 11 }}>Open</Tag>
        ),
    },
    {
      title: 'Accounting',
      key: 'accounting',
      width: 150,
      align: 'center',
      render: (_, r) =>
        r.expenseBooked ? (
          <Tooltip title={r.expenseVoucherNumber ? `Voucher ${r.expenseVoucherNumber}` : 'Booked'}>
            <Tag color="purple" style={{ margin: 0, fontSize: 11 }}>
              {r.expenseVoucherNumber || 'Booked'}
            </Tag>
          </Tooltip>
        ) : (
          <Tag style={{ margin: 0, fontSize: 11 }}>Not booked</Tag>
        ),
    },
    {
        title: 'Payment',
        key: 'payment',
        width: 150,
        align: 'center',
        render: (_, r) => (
          <EmployeePaymentCell
            paymentPosted={r.paymentPosted}
            paymentVoucherNumber={r.paymentVoucherNumber}
          />
        ),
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
              disabled={!!r.expenseBooked}
              style={{ color: r.expenseBooked ? undefined : '#722ED1' }}
              onClick={() => onBookExpense(r)}
            />
          </Tooltip>
          {(() => {
            const reason = paymentBlockedReason('advance', r);
            return (
              <Tooltip title={reason ?? 'Create Payment Voucher'}>
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<PlusOutlined />}
                  disabled={!!reason}
                  style={{ color: reason ? undefined : '#1677FF' }}
                  onClick={() => onCreatePayment(r)}
                />
              </Tooltip>
            );
          })()}
          <Tooltip title={r.paymentPosted ? 'Payment Voucher Print Preview' : 'No payment voucher yet'}>
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<FileDoneOutlined />}
              disabled={!r.paymentPosted}
              style={{ color: r.paymentPosted ? '#13C2C2' : undefined }}
              onClick={() => onDownloadVoucher(r)}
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
      scroll={{ y: 'calc(100vh - 340px)', x: 1720 }}
      pagination={{
        pageSize: 50,
        showSizeChanger: true,
        pageSizeOptions: ['20', '50', '100'],
        showTotal: (t, r) => `${r[0]}-${r[1]} of ${t}`,
        size: 'small',
        style: { margin: '4px 12px' },
      }}
      rowClassName={() => 'hover:bg-slate-50 transition'}
      className="purchase-expense-table"
    />
  );
}
