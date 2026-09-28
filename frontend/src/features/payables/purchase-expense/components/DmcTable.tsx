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
// import {
//   isDmcAllocated,
//   isDmcBooked,
//   isDmcCash,
//   isDmcVoucherReady,
// } from '../utils/dmc.utils';

const { Text } = Typography;

const actionBtnStyle = (color: string): CSSProperties => ({ color });

interface Props {
  data: Dmc[];
  loading: boolean;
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
        <span
          style={{ fontSize: 12 }}
          className="text-slate-600"
        >
          {formatDate(r.dmcDate || r.entryDate)}
        </span>
      ),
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
        Number(a.totalAmount ?? 0) -
        Number(b.totalAmount ?? 0),
      render: (val) => (
        <span
          className="font-mono text-slate-800"
          style={{ fontSize: 12 }}
        >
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
          style={{
            fontSize: 12,
            fontWeight: 600,
          }}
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
        const value =
          r.reimbursementStatus ||
          'No Reimbursable';

        return (
          <Tag
            color={getReimbursementTagColor(value)}
            style={{
              fontSize: 11,
              margin: 0,
            }}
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
        <span
          style={{ fontSize: 12 }}
          className="text-slate-600"
        >
          {val || '—'}
        </span>
      ),
    },

    {
      title: 'Cheque No',
      dataIndex: 'chequeNumber',
      width: 110,
      render: (val) => (
        <span
          style={{ fontSize: 12 }}
          className="text-slate-600"
        >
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
          <span
            style={{ fontSize: 12 }}
            className="text-slate-600"
          >
            {val || '—'}
          </span>
        </Tooltip>
      ),
    },

    // ─────────────────────────────────────────────────────────
    // EXPENSE JV
    // ─────────────────────────────────────────────────────────

    {
      title: 'Expense JV',
      key: 'expenseJV',
      width: 145,
      render: (_, r) =>
        r.dmcBooked ? (
          <div className="flex flex-col">
            <Tag
              color="purple"
              style={{
                fontSize: 11,
                margin: 0,
                width: 'fit-content',
              }}
            >
              Booked
            </Tag>

            {r.dmcExpenseVoucherNumber && (
              <Tooltip title="Expense Journal Voucher">
                <Text
                  className="font-mono text-purple-700"
                  ellipsis
                  style={{
                    fontSize: 11,
                    marginTop: 2,
                  }}
                >
                  {r.dmcExpenseVoucherNumber}
                </Text>
              </Tooltip>
            )}
          </div>
        ) : (
          <Tag
            color="default"
            style={{
              fontSize: 11,
              margin: 0,
            }}
          >
            Not Booked
          </Tag>
        ),
    },

    // ─────────────────────────────────────────────────────────
    // PAYMENT / ALLOCATION JV
    // ─────────────────────────────────────────────────────────

    {
      title: 'Payment JV',
      key: 'paymentJV',
      width: 145,
      render: (_, r) =>
        r.dmcAllocated ? (
          <div className="flex flex-col">
            <Tag
              color="blue"
              style={{
                fontSize: 11,
                margin: 0,
                width: 'fit-content',
              }}
            >
              Allocated
            </Tag>

            {r.dmcAllocationVoucherNumber && (
              <Tooltip title="Payment / Allocation Journal Voucher">
                <Text
                  className="font-mono text-blue-700"
                  ellipsis
                  style={{
                    fontSize: 11,
                    marginTop: 2,
                  }}
                >
                  {r.dmcAllocationVoucherNumber}
                </Text>
              </Tooltip>
            )}
          </div>
        ) : (
          <Tag
            color="default"
            style={{
              fontSize: 11,
              margin: 0,
            }}
          >
            Not Created
          </Tag>
        ),
    },

    // ─────────────────────────────────────────────────────────
    // REIMBURSEMENT JV
    // ─────────────────────────────────────────────────────────

    {
      title: 'Reimbursement JV',
      key: 'reimbursementJV',
      width: 155,
      render: (_, r) => {
        // No reimbursable amount means reimbursement JV
        // is not applicable.
        if (
          Number(r.reimbursableAmount ?? 0) <= 0 &&
          !r.reimbursementBooked
        ) {
          return (
            <Tag
              color="default"
              style={{
                fontSize: 11,
                margin: 0,
              }}
            >
              Not Applicable
            </Tag>
          );
        }

        if (r.reimbursementBooked) {
          return (
            <div className="flex flex-col">
              <Tag
                color="green"
                style={{
                  fontSize: 11,
                  margin: 0,
                  width: 'fit-content',
                }}
              >
                Reimbursed
              </Tag>

              {r.reimbursementVoucherNumber && (
                <Tooltip title="Reimbursement Journal Voucher">
                  <Text
                    className="font-mono text-green-700"
                    ellipsis
                    style={{
                      fontSize: 11,
                      marginTop: 2,
                    }}
                  >
                    {r.reimbursementVoucherNumber}
                  </Text>
                </Tooltip>
              )}
            </div>
          );
        }

        return (
          <Tag
            color="orange"
            style={{
              fontSize: 11,
              margin: 0,
            }}
          >
            Pending
          </Tag>
        );
      },
    },

    // ─────────────────────────────────────────────────────────
    // OVERALL ACCOUNTING STATUS
    // ─────────────────────────────────────────────────────────

    {
      title: 'Accounting Status',
      key: 'accountingStatus',
      width: 155,
      align: 'center',
      render: (_, r) => {
        const status =
          r.accountingStatus ||
          'NOT_BOOKED';

        const config =
          ACCOUNTING_STATUS_CONFIG[status] ?? {
            label: status,
            color: 'default',
          };

        return (
          <Tag
            color={config.color}
            style={{
              fontSize: 11,
              margin: 0,
            }}
          >
            {config.label}
          </Tag>
        );
      },
    },

    // ─────────────────────────────────────────────────────────
    // ACTIONS
    // ─────────────────────────────────────────────────────────

    {
      title: 'Actions',
      key: 'actions',
      width: 230,
      align: 'center',
      fixed: 'right',

      render: (_, record) => (
        <Space size={2}>
          {/* View */}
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

          {/* Book Expense / Expense JV */}
          <Tooltip title="Book Expense / Journal Voucher">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<FileTextOutlined />}
              style={actionBtnStyle('#722ED1')}
              onClick={() => onBookExpense(record)}
            />
          </Tooltip>

          {/* Payment Voucher */}
          <Tooltip title="Create Payment Voucher">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<PlusOutlined />}
              style={actionBtnStyle('#1677FF')}
              onClick={() => onAddEntries(record)}
            />
          </Tooltip>

          {/* Reimbursable Journal Voucher */}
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
      ),
    },
  ];

  return (
    <Table<Dmc>
      columns={columns}
      dataSource={data}
      rowKey="dmcId"
      loading={loading}
      size="small"
      tableLayout="fixed"
      scroll={{
        y: 'calc(100vh - 280px)',
        x: 1750,
      }}
      pagination={{
        pageSize: 50,
        showSizeChanger: true,
        pageSizeOptions: ['20', '50', '100'],
        showTotal: (t, r) =>
          `${r[0]}-${r[1]} of ${t}`,
        size: 'small',
        style: {
          margin: '4px 12px',
        },
      }}
      rowClassName={() =>
        'hover:bg-slate-50 transition'
      }
      className="purchase-expense-table"
    />
  );
}