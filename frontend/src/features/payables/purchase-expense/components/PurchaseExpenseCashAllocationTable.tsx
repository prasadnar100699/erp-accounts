import { Table, Typography, Tooltip, Button, Space, Tag } from 'antd';
import type { CSSProperties } from 'react';
import type { ColumnsType } from 'antd/es/table';
import {
  EyeOutlined,
  PlusOutlined,
  FileDoneOutlined,
  FileTextOutlined,
  DollarOutlined,
} from '@ant-design/icons';
import type {
  PendingAllocation,
  CashEntryStatus,
} from '../types/cashAllocation.types';
import { formatAmount, formatDate } from '../utils/formatters';
import { PurchaseExpenseProgress } from './PurchaseExpenseProgress';

const { Text } = Typography;

const actionBtnStyle = (color: string): CSSProperties => ({ color });

const STATUS_META: Record<CashEntryStatus, { label: string; color: string }> = {
  NOT_PAID: { label: 'Cash not paid', color: 'default' },
  CASH_PAID: { label: 'Cash paid · allocation pending', color: 'processing' },
  PAID: { label: 'Allocated', color: 'success' },
};

interface Props {
  data: PendingAllocation[];
  loading: boolean;
  onAddEntries: (record: PendingAllocation) => void;
  onBookExpense: (record: PendingAllocation) => void;
  onView?: (record: PendingAllocation) => void;
  onDownloadVoucher?: (record: PendingAllocation) => void;
  /** Optional: opens the existing "record cash payment" flow for NOT_PAID rows. */
  onMarkPaid?: (record: PendingAllocation) => void;
}

export function PurchaseExpenseCashAllocationTable({
  data,
  loading,
  onAddEntries,
  onBookExpense,
  onView,
  onDownloadVoucher,
  onMarkPaid,
}: Props) {
  const columns: ColumnsType<PendingAllocation> = [
    {
      title: 'Invoice',
      key: 'invoice',
      width: 150,
      fixed: 'left',
      sorter: (a, b) =>
        (a.invoiceNumber || '').localeCompare(b.invoiceNumber || ''),
      render: (_, r) => (
        <Text
          className="font-mono text-blue-600 font-medium"
          style={{ fontSize: 12 }}
        >
          {r.invoiceNumber || `PE-${r.expenseId}`}
        </Text>
      ),
    },
    {
      title: 'Invoice date',
      dataIndex: 'invoiceDate',
      key: 'invoiceDate',
      width: 115,
      sorter: (a, b) =>
        new Date(a.invoiceDate ?? 0).getTime() -
        new Date(b.invoiceDate ?? 0).getTime(),
      render: (v) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {v ? formatDate(v) : '—'}
        </span>
      ),
    },
    {
      title: 'Status',
      key: 'status',
      width: 270,
      render: (_, r) => {
        const meta = STATUS_META[r.status ?? 'NOT_PAID'];
        return (
          <Space direction="vertical" size={2}>
            <Tag color={meta.color} style={{ margin: 0 }}>
              {meta.label}
            </Tag>
            <PurchaseExpenseProgress
              mode="cash"
              expenseBooked={!!r.expenseBooked}
              expenseJournalPosted={!!r.expenseJournalPosted}
              cashPaid={!!r.cashPaid}
              cashAllocated={!!r.cashAllocated}
            />
            {r.paymentVoucherNumber && (
              <Text type="secondary" style={{ fontSize: 11 }}>
                {r.paymentVoucherNumber}
              </Text>
            )}
          </Space>
        );
      },
    },
    {
      title: 'Account Name',
      dataIndex: 'accountName',
      key: 'accountName',
      width: 200,
      ellipsis: true,
      render: (v, r) => {
        const name = v || r.payeeName;
        return (
          <Tooltip title={name || ''}>
            <span className="font-medium text-slate-800" style={{ fontSize: 13 }}>
              {name || '—'}
            </span>
          </Tooltip>
        );
      },
    },
    {
      title: 'Parameter',
      dataIndex: 'parameterNames',
      key: 'parameterNames',
      width: 180,
      ellipsis: true,
      render: (v) => (
        <Tooltip title={v || ''}>
          <span style={{ fontSize: 12 }} className="text-slate-600">
            {v || '—'}
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'Container',
      dataIndex: 'containerNo',
      key: 'containerNo',
      width: 140,
      ellipsis: true,
      render: (v) => (
        <span className="font-mono text-slate-600" style={{ fontSize: 12 }}>
          {v || '—'}
        </span>
      ),
    },
    {
      title: 'Payment Method',
      dataIndex: 'paymentMethod',
      key: 'paymentMethod',
      width: 120,
      render: (v) => (
        <Tag style={{ margin: 0, fontSize: 11 }}>
          {(v || 'CASH').toUpperCase()}
        </Tag>
      ),
    },
    {
      title: 'Payment Date',
      dataIndex: 'paymentDate',
      key: 'paymentDate',
      width: 125,
      sorter: (a, b) =>
        new Date(a.paymentDate ?? 0).getTime() -
        new Date(b.paymentDate ?? 0).getTime(),
      render: (v) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {v ? formatDate(v) : '—'}
        </span>
      ),
    },
    {
      title: 'Approved By',
      dataIndex: 'approvedBy',
      key: 'approvedBy',
      width: 150,
      ellipsis: true,
      render: (v) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {v || '—'}
        </span>
      ),
    },
    {
      title: 'Foreign',
      key: 'foreign',
      align: 'right',
      width: 150,
      sorter: (a, b) => Number(a.amount ?? 0) - Number(b.amount ?? 0),
      render: (_, r) => (
        <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
          {formatAmount(r.amount, r.currencyCode)}
        </span>
      ),
    },
    {
      title: 'Local Value',
      key: 'localValue',
      align: 'right',
      width: 160,
      sorter: (a, b) => Number(a.localAmount ?? 0) - Number(b.localAmount ?? 0),
      render: (_, r) => (
        <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
          {r.localAmount != null
            ? formatAmount(r.localAmount, r.localCurrency)
            : '—'}
        </span>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 190,
      align: 'center',
      fixed: 'right',
      render: (_, r) => {
        const stop =
          (fn?: (rec: PendingAllocation) => void) =>
          (e: React.MouseEvent) => {
            e.stopPropagation();
            fn?.(r);
          };
        return (
          <Space size={2}>
            <Tooltip title="View Details">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<EyeOutlined />}
                style={actionBtnStyle('#64748B')}
                onClick={stop(onView)}
              />
            </Tooltip>

            {r.status === 'NOT_PAID' && onMarkPaid && (
              <Tooltip title="Record cash payment">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<DollarOutlined />}
                  style={actionBtnStyle('#FA8C16')}
                  onClick={stop(onMarkPaid)}
                />
              </Tooltip>
            )}

            <Tooltip
              title={r.expenseBooked ? 'Expense already booked' : 'Book Expense'}
            >
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<FileTextOutlined />}
                disabled={r.expenseBooked}
                style={actionBtnStyle(r.expenseBooked ? '#bfbfbf' : '#722ED1')}
                onClick={stop(onBookExpense)}
              />
            </Tooltip>

            <Tooltip
              title={
                r.status === 'CASH_PAID'
                  ? 'Add Entries (Dr Payee / Cr Cash)'
                  : r.status === 'PAID'
                    ? 'Already allocated'
                    : 'Record cash payment first'
              }
            >
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<PlusOutlined />}
                disabled={r.status !== 'CASH_PAID'}
                style={actionBtnStyle(
                  r.status === 'CASH_PAID' ? '#1677FF' : '#bfbfbf',
                )}
                onClick={stop(onAddEntries)}
              />
            </Tooltip>

            <Tooltip title="Voucher Print Preview">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<FileDoneOutlined />}
                disabled={r.status !== 'PAID'}
                style={actionBtnStyle(r.status === 'PAID' ? '#13C2C2' : '#bfbfbf')}
                onClick={stop(onDownloadVoucher)}
              />
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  return (
    <div style={{ height: 'calc(100vh - 360px)', overflow: 'hidden' }}>
      {data.length === 0 && !loading ? (
        <div className="flex flex-1 items-center justify-center py-20">
          <Text type="secondary">No cash expenses for the selected dates and filters</Text>
        </div>
      ) : (
        <Table<PendingAllocation>
          columns={columns}
          dataSource={data}
          rowKey="expenseId"
          loading={loading}
          size="small"
          tableLayout="fixed"
          scroll={{ y: 'calc(100vh - 410px)', x: 1900 }}
          pagination={{
            pageSize: 50,
            showSizeChanger: true,
            pageSizeOptions: ['20', '50', '100'],
            showTotal: (total, range) => `${range[0]}-${range[1]} of ${total}`,
            size: 'small',
            style: { margin: '4px 12px' },
          }}
          rowClassName={() => 'hover:bg-slate-50 transition'}
          className="purchase-expense-table"
        />
      )}
    </div>
  );
}

export default PurchaseExpenseCashAllocationTable;