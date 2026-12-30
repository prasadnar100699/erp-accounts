import type { CSSProperties } from 'react';
import { Table, Typography, Space, Tooltip, Button, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  EyeOutlined,
  PlusOutlined,
  FileTextOutlined,
  FileDoneOutlined,
} from '@ant-design/icons';

import type { Dmc } from '../types/dmc.types';
import { formatAmount, formatDate } from '../utils/formatters';
import { getReimbursementTagColor } from '../utils/purchaseExpense.utils';
import { PurchaseExpenseProgress } from './PurchaseExpenseProgress';
import {
  getDmcCashStatus,
  getDmcCashStatusLabel,
  getDmcCashStatusColor,
  isDmcAllocated,
} from '../utils/dmc.utils';

const { Text } = Typography;

const actionBtnStyle = (color: string): CSSProperties => ({ color });

interface Props {
  data: Dmc[];
  loading: boolean;
  /** bank = cheque/bank list; cash = cash DMC list */
  mode?: 'bank' | 'cash';
  onView: (record: Dmc) => void;
  onBookExpense: (record: Dmc) => void;
  onAddEntries: (record: Dmc) => void;
  onCreateReimbursementJV: (record: Dmc) => void;
  onDownloadVoucher: (record: Dmc) => void;
}

const ACCOUNTING_STATUS_CONFIG: Record<
  string,
  { label: string; color: string }
> = {
  NOT_BOOKED: {
    label: 'Not Booked',
    color: 'default',
  },
  EXPENSE_BOOKED: {
    label: 'Expense Booked',
    color: 'purple',
  },
  PAYMENT_ALLOCATED: {
    label: 'Payment Allocated',
    color: 'blue',
  },
  REIMBURSED: {
    label: 'Reimbursed',
    color: 'green',
  },
};

export function DmcTable({
  data,
  loading,
  mode = 'bank',
  onView,
  onBookExpense,
  onAddEntries,
  onCreateReimbursementJV,
  onDownloadVoucher,
}: Props) {
  const columns: ColumnsType<Dmc> = [
    {
      title: 'DMC No',
      key: 'dmcNumber',
      width: 140,
      fixed: 'left',
      sorter: (a, b) =>
        (a.dmcNumber || '').localeCompare(b.dmcNumber || ''),
      render: (_, r) => (
        <Text
          className="font-mono text-blue-600 font-medium"
          style={{ fontSize: 12 }}
        >
          {r.dmcNumber || `DMC-${r.dmcId}`}
        </Text>
      ),
    },

    {
      title: 'Date',
      key: 'date',
      width: 110,
      sorter: (a, b) =>
        new Date(a.dmcDate ?? a.entryDate ?? 0).getTime() -
        new Date(b.dmcDate ?? b.entryDate ?? 0).getTime(),
      render: (_, r) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {formatDate(r.dmcDate || r.entryDate)}
        </span>
      ),
    },

    // Unified Status: tag + progress (same pattern as Importation Expense)
    {
      title: 'Status',
      key: 'status',
      width: 270,
      render: (_, r) => {
        const isCash = mode === 'cash';
        const cashStatus = getDmcCashStatus(r);
        const cfg = ACCOUNTING_STATUS_CONFIG[r.accountingStatus || 'NOT_BOOKED'] ?? {
          label: String(r.accountingStatus || 'NOT_BOOKED'),
          color: 'default',
        };
        const allocated = isDmcAllocated(r);

        return (
          <Space direction="vertical" size={2}>
            {isCash ? (
              <Tag
                color={getDmcCashStatusColor(cashStatus)}
                style={{ margin: 0, fontSize: 11 }}
              >
                {getDmcCashStatusLabel(cashStatus)}
              </Tag>
            ) : (
              <Tag color={cfg.color} style={{ margin: 0, fontSize: 11 }}>
                {cfg.label}
              </Tag>
            )}

            <PurchaseExpenseProgress
              mode={mode}
              expenseBooked={!!r.dmcBooked}
              expenseJournalPosted={!!r.dmcBooked}
              paymentCreated={allocated}
              paymentPosted={allocated}
              cashPaid={!!r.cashPaid || allocated}
              cashAllocated={allocated}
            />

            {isCash && cashStatus !== 'NOT_PAID' && r.cashPaidDate && (
              <Text type="secondary" style={{ fontSize: 11 }}>
                {formatDate(r.cashPaidDate)}
              </Text>
            )}
          </Space>
        );
      },
    },

    {
      title: 'Purpose',
      dataIndex: 'paymentPurpose',
      width: 180,
      ellipsis: true,
      render: (val) => (
        <Tooltip title={val || ''}>
          <span
            className="font-medium text-slate-800"
            style={{ fontSize: 13 }}
          >
            {val || '—'}
          </span>
        </Tooltip>
      ),
    },

    {
      title: 'Total Amount',
      dataIndex: 'totalAmount',
      align: 'right',
      width: 130,
      sorter: (a, b) =>
        Number(a.totalAmount ?? 0) - Number(b.totalAmount ?? 0),
      render: (val) => (
        <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
          {formatAmount(val)}
        </span>
      ),
    },

    {
      title: 'Reimbursable',
      dataIndex: 'reimbursableAmount',
      align: 'right',
      width: 130,
      render: (val) => (
        <span
          className="font-mono"
          style={{ fontSize: 12, fontWeight: 600 }}
        >
          {formatAmount(val)}
        </span>
      ),
    },

    {
      title: 'Reimbursement',
      key: 'reimbursementStatus',
      width: 150,
      align: 'center',
      render: (_, r) => {
        const value = r.reimbursementStatus || 'No Reimbursable';
        return (
          <Tag
            color={getReimbursementTagColor(value)}
            style={{ fontSize: 11, margin: 0 }}
          >
            {value}
          </Tag>
        );
      },
    },

    {
      title: 'Mode',
      dataIndex: 'modeOfPayment',
      width: 100,
      render: (val) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {val || '—'}
        </span>
      ),
    },

    {
      title: 'Cheque No',
      dataIndex: 'chequeNumber',
      width: 110,
      render: (val) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {val || '—'}
        </span>
      ),
    },

    {
      title: 'IE Voucher',
      dataIndex: 'voucherNumber',
      width: 120,
      ellipsis: true,
      render: (val) => (
        <Tooltip title="Importation Expense Voucher">
          <span style={{ fontSize: 12 }} className="text-slate-600">
            {val || '—'}
          </span>
        </Tooltip>
      ),
    },

    {
      title: 'Expense JV',
      key: 'expenseJV',
      width: 145,
      render: (_, r) =>
        r.dmcBooked ? (
          <div className="flex flex-col">
            <Tag
              color="purple"
              style={{ fontSize: 11, margin: 0, width: 'fit-content' }}
            >
              Booked
            </Tag>
            {r.dmcExpenseVoucherNumber && (
              <Tooltip title="Expense Journal Voucher">
                <Text
                  className="font-mono text-purple-700"
                  ellipsis
                  style={{ fontSize: 11, marginTop: 2 }}
                >
                  {r.dmcExpenseVoucherNumber}
                </Text>
              </Tooltip>
            )}
          </div>
        ) : (
          <Tag color="default" style={{ fontSize: 11, margin: 0 }}>
            Not Booked
          </Tag>
        ),
    },

    {
      title: 'Payment JV',
      key: 'paymentJV',
      width: 145,
      render: (_, r) =>
        r.dmcAllocated ? (
          <div className="flex flex-col">
            <Tag
              color="blue"
              style={{ fontSize: 11, margin: 0, width: 'fit-content' }}
            >
              Allocated
            </Tag>
            {r.dmcAllocationVoucherNumber && (
              <Tooltip title="Payment / Allocation Voucher">
                <Text
                  className="font-mono text-blue-700"
                  ellipsis
                  style={{ fontSize: 11, marginTop: 2 }}
                >
                  {r.dmcAllocationVoucherNumber}
                </Text>
              </Tooltip>
            )}
          </div>
        ) : (
          <Tag color="default" style={{ fontSize: 11, margin: 0 }}>
            Not Created
          </Tag>
        ),
    },

    {
      title: 'Reimbursement JV',
      key: 'reimbursementJV',
      width: 155,
      render: (_, r) => {
        if (Number(r.reimbursableAmount ?? 0) <= 0 && !r.reimbursementBooked) {
          return (
            <Tag color="default" style={{ fontSize: 11, margin: 0 }}>
              Not Applicable
            </Tag>
          );
        }

        if (r.reimbursementBooked) {
          return (
            <div className="flex flex-col">
              <Tag
                color="green"
                style={{ fontSize: 11, margin: 0, width: 'fit-content' }}
              >
                Reimbursed
              </Tag>
              {r.reimbursementVoucherNumber && (
                <Tooltip title="Reimbursement Journal Voucher">
                  <Text
                    className="font-mono text-green-700"
                    ellipsis
                    style={{ fontSize: 11, marginTop: 2 }}
                  >
                    {r.reimbursementVoucherNumber}
                  </Text>
                </Tooltip>
              )}
            </div>
          );
        }

        return (
          <Tag color="orange" style={{ fontSize: 11, margin: 0 }}>
            Pending
          </Tag>
        );
      },
    },

    {
      title: 'Actions',
      key: 'actions',
      width: 230,
      align: 'center',
      fixed: 'right',
      render: (_, record) => {
        const booked = !!record.dmcBooked;
        const paymentDone = isDmcAllocated(record);
        const paymentLabel =
          mode === 'cash'
            ? 'Add Cash Allocation Entries'
            : 'Create Bank Payment Voucher';

        return (
          <Space size={2}>
            <Tooltip title="View Details">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<EyeOutlined />}
                style={actionBtnStyle('#64748B')}
                onClick={() => onView(record)}
              />
            </Tooltip>

            <Tooltip
              title={
                booked
                  ? 'Expense already booked'
                  : mode === 'cash' && !record.cashPaid
                    ? 'Waiting for Cashier confirmation'
                    : 'Book Expense'
              }
            >
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<FileTextOutlined />}
                disabled={booked || (mode === 'cash' && !record.cashPaid)}
                style={actionBtnStyle(
                  booked || (mode === 'cash' && !record.cashPaid)
                    ? '#bfbfbf'
                    : '#722ED1',
                )}
                onClick={() => onBookExpense(record)}
              />
            </Tooltip>

            <Tooltip
              title={
                paymentDone
                  ? mode === 'cash'
                    ? 'Cash allocation already posted'
                    : 'Bank payment voucher already created'
                  : mode === 'cash' && !booked
                    ? 'Book the expense before adding cash allocation entries'
                    : paymentLabel
              }
            >
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<PlusOutlined />}
                disabled={paymentDone || (mode === 'cash' && (!record.cashPaid || !booked))}
                style={actionBtnStyle(
                  paymentDone || (mode === 'cash' && (!record.cashPaid || !booked))
                    ? '#bfbfbf'
                    : '#1677FF',
                )}
                onClick={() => onAddEntries(record)}
              />
            </Tooltip>

            <Tooltip title="Create Reimbursable Journal Voucher">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<FileDoneOutlined />}
                style={actionBtnStyle('#13C2C2')}
                onClick={() => onCreateReimbursementJV(record)}
              />
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  return (
    <Table<Dmc>
      columns={columns}
      dataSource={data}
      rowKey="dmcId"
      loading={loading}
      locale={{ emptyText: 'No DMCs for the selected dates and filters' }}
      size="small"
      tableLayout="fixed"
      scroll={{
        y: 'calc(100vh - 325px)',
        x: 1870,
      }}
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
