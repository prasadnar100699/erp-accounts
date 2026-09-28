import { Table, Typography, Tooltip, Button, Space, Tag } from 'antd';
import type { CSSProperties } from 'react';
import type { ColumnsType } from 'antd/es/table';
import { EyeOutlined, FileTextOutlined } from '@ant-design/icons';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import { PurchaseExpenseEmptyState } from './PurchaseExpenseEmptyState';
import { formatAmount, formatDate } from '../utils/formatters';
import { getReimbursementLabel, getReimbursementTagColor } from '../utils/purchaseExpense.utils';

const { Text } = Typography;

const actionBtnStyle = (color: string): CSSProperties => ({ color });

interface Props {
  data: PurchaseExpense[];
  loading: boolean;
  onBookExpense: (record: PurchaseExpense) => void;
  onView?: (record: PurchaseExpense) => void;
}

export function PurchaseExpenseCashBookingTable({
  data,
  loading,
  onBookExpense,
  onView,
}: Props) {
  const columns: ColumnsType<PurchaseExpense> = [
    {
      title: 'Invoice / Voucher',
      key: 'invoice',
      width: 150,
      ellipsis: true,
      fixed: 'left',
      sorter: (a, b) =>
        (a.invoiceNumber || '').localeCompare(b.invoiceNumber || ''),
      render: (_, r) => (
        <div>
          <Text
            className="font-mono text-blue-600 font-medium"
            style={{ fontSize: 12 }}
          >
            {r.invoiceNumber || r.invoiceOrVoucherNumber || `PE-${r.expenseId}`}
          </Text>
          {r.containerNo && (
            <div className="text-[11px] text-slate-500">
              Container: {r.containerNo}
            </div>
          )}
        </div>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'date',
      key: 'date',
      width: 110,
      sorter: (a, b) =>
        new Date(a.date ?? 0).getTime() - new Date(b.date ?? 0).getTime(),
      render: (val) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {formatDate(val)}
        </span>
      ),
    },
    {
      title: 'Payee',
      dataIndex: 'supportingAccountName',
      key: 'supportingAccountName',
      width: 200,
      ellipsis: true,
      render: (val) => (
        <Tooltip title={val || ''}>
          <span className="font-medium text-slate-800" style={{ fontSize: 13 }}>
            {val || '—'}
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'Amount',
      dataIndex: 'amount',
      key: 'amount',
      align: 'right',
      width: 140,
      sorter: (a, b) => Number(a.amount ?? 0) - Number(b.amount ?? 0),
      render: (val, r) => (
        <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
          {r.currencyCode ? `${r.currencyCode} ` : ''}
          {formatAmount(val)}
        </span>
      ),
    },
    {
      title: 'Reimbursement',
      key: 'reimbursementStatus',
      width: 140,
      align: 'center',
      render: (_, r) => {
        const value = getReimbursementLabel(r);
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
      title: 'Actions',
      key: 'actions',
      width: 120,
      align: 'center',
      fixed: 'right',
      render: (_, record) => (
        <Space size={2}>
          <Tooltip title="View Details">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<EyeOutlined />}
              style={actionBtnStyle('#64748B')}
              onClick={() => onView?.(record)}
            />
          </Tooltip>

          <Tooltip title="Book Expense">
            <Button
              type="text"
              shape="circle"
              size="small"
              icon={<FileTextOutlined />}
              style={actionBtnStyle('#722ED1')}
              onClick={() => onBookExpense(record)}
            />
          </Tooltip>
        </Space>
      ),
    },
  ];

  return (
    <div style={{ flexShrink: 0 }}>
      {data.length === 0 && !loading ? (
        <div className="py-10">
          <PurchaseExpenseEmptyState
            hasFilters={false}
            onReset={() => {}}
            onCreate={() => {}}
          />
        </div>
      ) : (
        <Table<PurchaseExpense>
          columns={columns}
          dataSource={data}
          rowKey="expenseId"
          loading={loading}
          size="small"
          tableLayout="fixed"
          scroll={{ y: 260, x: 1000 }}
          pagination={{
            pageSize: 20,
            showSizeChanger: true,
            pageSizeOptions: ['10', '20', '50'],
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