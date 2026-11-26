import { Table, Typography, Tooltip, Button, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, FileTextOutlined, PlusOutlined, FileDoneOutlined } from '@ant-design/icons';
import type { ExpenseClaim } from '../types/employeeExpense.types';
import { formatDate } from '@/features/payables/purchase-expense/utils/formatters';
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
  data: ExpenseClaim[];
  loading: boolean;
  onView: (record: ExpenseClaim) => void;
  onBookExpense: (record: ExpenseClaim) => void;
  onCreatePayment: (record: ExpenseClaim) => void;
  onDownloadVoucher: (record: ExpenseClaim) => void;
}

export function ExpenseClaimTable({
  data,
  loading,
  onView,
  onBookExpense,
  onCreatePayment,
  onDownloadVoucher,
}: Props) {
  const money = (v: number | null | undefined) =>
    v == null ? dash : (
      <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
        {formatCurrency(v)}
      </span>
    );

  const columns: ColumnsType<ExpenseClaim> = [
    {
      title: 'Claim No',
      key: 'claimNo',
      width: 150,
      fixed: 'left',
      sorter: (a, b) => (a.claimNo || '').localeCompare(b.claimNo || ''),
      render: (_, r) => (
        <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
          {r.claimNo || `CLM-${r.id}`}
        </Text>
      ),
    },
    {
      title: 'Claim Date',
      dataIndex: 'claimDate',
      width: 115,
      sorter: (a, b) =>
        new Date(a.claimDate ?? 0).getTime() - new Date(b.claimDate ?? 0).getTime(),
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
      title: 'Expense Description',
      dataIndex: 'expenseName',
      width: 240,
      ellipsis: true,
      render: (v, r) => {
        const text = v || r.purpose || dash;
        return (
          <Tooltip title={v || r.purpose || ''}>
            <span className="font-medium text-slate-800" style={{ fontSize: 13 }}>
              {text}
            </span>
          </Tooltip>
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
    // {
    //   title: 'Status',
    //   dataIndex: 'status',
    //   width: 140,
    //   render: (v) => (
    //     <Tag color={statusTagColor(v)} style={{ margin: 0, fontSize: 11 }}>
    //       {v || '—'}
    //     </Tag>
    //   ),
    // },
    {
      title: 'Lines',
      dataIndex: 'lineCount',
      align: 'center',
      width: 70,
    },
    {
      title: 'Fixed (Approved)',
      dataIndex: 'fixedAmount',
      align: 'right',
      width: 150,
      render: (v) => money(v),
    },
    {
      title: 'Variable (Approved)',
      dataIndex: 'variableAmount',
      align: 'right',
      width: 160,
      render: (v) => money(v),
    },
    {
      title: 'Claim Total',
      dataIndex: 'totalClaimAmount',
      align: 'right',
      width: 140,
      sorter: (a, b) => Number(a.totalClaimAmount ?? 0) - Number(b.totalClaimAmount ?? 0),
      render: (v) => money(v),
    },
    {
      title: 'Approved Total',
      dataIndex: 'totalApprovedAmount',
      align: 'right',
      width: 140,
      render: (v) => money(v),
    },
    {
      title: 'Approved On',
      dataIndex: 'approvedDate',
      width: 115,
      render: (v) => <span style={{ fontSize: 12 }}>{formatDate(v)}</span>,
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
            const reason = paymentBlockedReason('claim', r);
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
          {/* <Tooltip title={r.paymentPosted ? 'Payment Voucher Print Preview' : 'No payment voucher yet'}>
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<FileDoneOutlined />}
              disabled={!r.paymentPosted}
              style={{ color: r.paymentPosted ? '#13C2C2' : undefined }}
              onClick={() => onDownloadVoucher(r)}
            />
          </Tooltip> */}
        </div>
      ),
    },
  ];

  return (
    <Table<ExpenseClaim>
      columns={columns}
      dataSource={data}
      rowKey={(r) => rowKeyOf('claim', r.id)}
      loading={loading}
      size="small"
      tableLayout="fixed"
      scroll={{ y: 'calc(100vh - 340px)', x: 2120 }}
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
