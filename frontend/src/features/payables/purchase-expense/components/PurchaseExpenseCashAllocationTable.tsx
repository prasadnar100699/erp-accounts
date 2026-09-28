import { Table, Typography, Tooltip, Button, Space, Tag } from 'antd';
import type { CSSProperties } from 'react';
import type { ColumnsType } from 'antd/es/table';
import {
  EyeOutlined,
  PlusOutlined,
  FileDoneOutlined,
  FileTextOutlined,
} from '@ant-design/icons';
import type { PendingAllocation } from '../types/cashAllocation.types';
import { formatAmount, formatDate } from '../utils/formatters';
import {
  getCashAllocationStatusLabel,
  getCashAllocationStatusColor,
  getCashAllocationVoucherNumber,
} from '../utils/cashAllocation.utils';

const { Text } = Typography;

const actionBtnStyle = (color: string): CSSProperties => ({
  color,
});

interface Props {
  data: PendingAllocation[];
  loading: boolean;

  onAddEntries: (record: PendingAllocation) => void;

  onView?: (record: PendingAllocation) => void;

  onDownloadVoucher?: (record: PendingAllocation) => void;

  /**
   * Parent must provide this handler.
   *
   * The parent is responsible for:
   * 1. Saving the selected PendingAllocation
   * 2. Setting Book Expense modal open=true
   * 3. Passing the selected record to PurchaseExpenseBookExpenseModal
   */
  onBookExpense: (record: PendingAllocation) => void;
}

export function PurchaseExpenseCashAllocationTable({
  data,
  loading,
  onAddEntries,
  onView,
  onDownloadVoucher,
  onBookExpense,
}: Props) {
  /**
   * Handles Book Expense button click.
   *
   * IMPORTANT:
   * The modal itself should be controlled by the parent component.
   */
  const handleBookExpense = (record: PendingAllocation) => {
    console.log(
      '[PurchaseExpenseCashAllocationTable] Book Expense clicked',
    );

    console.log(
      '[PurchaseExpenseCashAllocationTable] Selected record:',
      record,
    );

    onBookExpense(record);
  };

  const columns: ColumnsType<PendingAllocation> = [
    {
      title: 'Invoice',
      key: 'invoice',
      width: 150,
      fixed: 'left',

      sorter: (a, b) =>
        (a.invoiceNumber || '').localeCompare(
          b.invoiceNumber || '',
        ),

      render: (_, record) => (
        <Text
          className="font-mono text-blue-600 font-medium"
          style={{ fontSize: 12 }}
        >
          {record.invoiceNumber ||
            `PE-${record.expenseId}`}
        </Text>
      ),
    },

    {
      title: 'Paid on',
      dataIndex: 'paymentDate',
      key: 'paymentDate',
      width: 120,

      sorter: (a, b) =>
        new Date(a.paymentDate ?? 0).getTime() -
        new Date(b.paymentDate ?? 0).getTime(),

      render: (value) => (
        <span
          style={{ fontSize: 12 }}
          className="text-slate-600"
        >
          {formatDate(value)}
        </span>
      ),
    },

    {
      title: 'Status',
      key: 'status',
      width: 170,

      render: (_, record) => {
        const status =
          record.status ?? 'CASH_PAID';

        const voucherNo =
          getCashAllocationVoucherNumber(record);

        return (
          <Space
            direction="vertical"
            size={0}
          >
            <Tag
              color={getCashAllocationStatusColor(
                status,
              )}
              style={{ margin: 0 }}
            >
              {getCashAllocationStatusLabel(
                status,
              )}
            </Tag>

            {voucherNo && (
              <Text
                type="secondary"
                style={{ fontSize: 11 }}
              >
                {voucherNo}
              </Text>
            )}
          </Space>
        );
      },
    },

    {
      title: 'Payee',
      dataIndex: 'payeeName',
      key: 'payeeName',
      width: 200,
      ellipsis: true,

      render: (value) => (
        <Tooltip title={value || ''}>
          <span
            className="font-medium text-slate-800"
            style={{ fontSize: 13 }}
          >
            {value || '—'}
          </span>
        </Tooltip>
      ),
    },

    {
      title: 'Foreign',
      key: 'foreign',
      align: 'right',
      width: 150,

      sorter: (a, b) =>
        Number(a.amount ?? 0) -
        Number(b.amount ?? 0),

      render: (_, record) => (
        <span
          className="font-mono text-slate-800"
          style={{ fontSize: 12 }}
        >
          {record.currencyCode
            ? `${record.currencyCode} `
            : ''}

          {formatAmount(record.amount)}
        </span>
      ),
    },

    {
      title: 'Local Value',
      key: 'localValue',
      align: 'right',
      width: 160,

      sorter: (a, b) =>
        Number(a.localAmount ?? 0) -
        Number(b.localAmount ?? 0),

      render: (_, record) => (
        <span
          className="font-mono text-slate-800"
          style={{ fontSize: 12 }}
        >
          {record.localCurrency || ''}{' '}

          {formatAmount(record.localAmount)}
        </span>
      ),
    },

    {
      title: 'Actions',
      key: 'actions',
      width: 170,
      align: 'center',
      fixed: 'right',

      render: (_, record) => (
        <Space size={2}>

          {/* =========================
              VIEW DETAILS
             ========================= */}
          <Tooltip title="View Details">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<EyeOutlined />}
              style={actionBtnStyle('#64748B')}
              onClick={(event) => {
                event.stopPropagation();

                console.log(
                  '[Cash Allocation] View clicked:',
                  record,
                );

                onView?.(record);
              }}
            />
          </Tooltip>

          {/* =========================
              BOOK EXPENSE
             ========================= */}
          <Tooltip title="Book Expense">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<FileTextOutlined />}
              style={actionBtnStyle('#722ED1')}
              onClick={(event) => {
                event.stopPropagation();

                handleBookExpense(record);
              }}
            />
          </Tooltip>

          {/* =========================
              ADD ENTRIES
             ========================= */}
          <Tooltip title="Add Entries (Dr Payee / Cr Cash)">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<PlusOutlined />}
              style={actionBtnStyle('#1677FF')}
              onClick={(event) => {
                event.stopPropagation();

                onAddEntries(record);
              }}
            />
          </Tooltip>

          {/* =========================
              DOWNLOAD VOUCHER
             ========================= */}
          <Tooltip title="Download Voucher">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<FileDoneOutlined />}
              style={actionBtnStyle('#13C2C2')}
              onClick={(event) => {
                event.stopPropagation();

                onDownloadVoucher?.(record);
              }}
            />
          </Tooltip>

        </Space>
      ),
    },
  ];

  return (
    <div
      style={{
        height: 'calc(100vh - 480px)',
        overflow: 'hidden',
      }}
    >
      {data.length === 0 && !loading ? (
        <div className="flex flex-1 items-center justify-center py-20">
          <Text type="secondary">
            No cash payments waiting for allocation
          </Text>
        </div>
      ) : (
        <Table<PendingAllocation>
          columns={columns}
          dataSource={data}
          rowKey="paymentId"
          loading={loading}
          size="small"
          tableLayout="fixed"
          scroll={{
            y: 'calc(100vh - 530px)',
            x: 1050,
          }}
          pagination={{
            pageSize: 50,
            showSizeChanger: true,
            pageSizeOptions: [
              '20',
              '50',
              '100',
            ],
            showTotal: (total, range) =>
              `${range[0]}-${range[1]} of ${total}`,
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
      )}
    </div>
  );
}

export default PurchaseExpenseCashAllocationTable;