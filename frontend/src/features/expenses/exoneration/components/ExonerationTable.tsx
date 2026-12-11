import type { CSSProperties } from 'react';
import { Table, Typography, Space, Tooltip, Button, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  EyeOutlined,
  PlusOutlined,
  FileTextOutlined,
  FileDoneOutlined,
} from '@ant-design/icons';
import type { PurchaseExpense } from '@/features/payables/purchase-expense/types/purchaseExpense.types';
import { PurchaseExpenseStatusBadge } from '@/features/payables/purchase-expense/components/PurchaseExpenseStatusBadge';
import { PurchaseExpenseProgress } from '@/features/payables/purchase-expense/components/PurchaseExpenseProgress';
import { formatAmount, formatDate } from '@/features/payables/purchase-expense/utils/formatters';

const { Text } = Typography;
const actionBtnStyle = (color: string): CSSProperties => ({ color });

interface Props {
  data: PurchaseExpense[];
  loading: boolean;
  onView: (record: PurchaseExpense) => void;
  onBookExpense: (record: PurchaseExpense) => void;
  onCreatePayment: (record: PurchaseExpense) => void;
  onDownloadVoucher: (record: PurchaseExpense) => void;
}

export function ExonerationTable({
  data,
  loading,
  onView,
  onBookExpense,
  onCreatePayment,
  onDownloadVoucher,
}: Props) {
  const columns: ColumnsType<PurchaseExpense> = [
    {
      title: 'Reference / Cheque',
      key: 'invoice',
      width: 170,
      fixed: 'left',
      sorter: (a, b) =>
        (a.invoiceNumber || a.chequeNumber || '').localeCompare(
          b.invoiceNumber || b.chequeNumber || '',
        ),
      render: (_, r) => (
        <div>
          <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
            {r.invoiceNumber ||
              r.invoiceOrVoucherNumber ||
              r.chequeNumber ||
              `EXO-${r.exonerationId ?? Math.abs(r.expenseId)}`}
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
      title: 'Status',
      key: 'status',
      width: 240,
      render: (_, r) => (
        <div>
          <PurchaseExpenseStatusBadge
            status={
              String(r.paymentStatus || '').toUpperCase() === 'PAID' ||
              !!r.paymentPosted
                ? 'PAID'
                : r.accountingStatus || r.status
            }
          />
          <PurchaseExpenseProgress
            mode="bank"
            expenseBooked={r.expenseBooked === true}
            expenseJournalPosted={r.expenseJournalPosted === true}
            paymentCreated={r.paymentId != null}
            paymentPosted={
              r.paymentPosted === true ||
              String(r.paymentStatus || '').toUpperCase() === 'PAID'
            }
            cancelled={r.active != null && Number(r.active) === 0}
          />
        </div>
      ),
    },
    {
      title: 'Exoneration Amt',
      key: 'exonerationAmount',
      align: 'right',
      width: 150,
      sorter: (a, b) =>
        Number(a.exonerationAmount ?? a.amount ?? 0) -
        Number(b.exonerationAmount ?? b.amount ?? 0),
      render: (_, r) => (
        <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
          {formatAmount(
            r.exonerationAmount ?? r.amount,
            r.currencyCode || r.localCurrency,
          )}
        </span>
      ),
    },
    {
      title: 'Penalty Amt',
      dataIndex: 'exonerationPenaltyAmount',
      align: 'right',
      width: 130,
      render: (val, r) => (
        <span className="font-mono text-slate-700" style={{ fontSize: 12 }}>
          {val != null && Number(val) > 0
            ? formatAmount(val, r.localCurrency)
            : '—'}
        </span>
      ),
    },
    {
      title: 'Expiry Date',
      dataIndex: 'exonerationExpiryDate',
      width: 120,
      render: (val) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {val
            ? formatDate(typeof val === 'string' ? val : val.toISOString())
            : '—'}
        </span>
      ),
    },
    {
      title: 'Expired',
      dataIndex: 'exonerationExpired',
      width: 90,
      align: 'center',
      render: (expired) =>
        expired ? (
          <Tag color="error" style={{ margin: 0, fontSize: 11 }}>Yes</Tag>
        ) : (
          <Tag color="success" style={{ margin: 0, fontSize: 11 }}>No</Tag>
        ),
    },
    {
      title: 'Remarks',
      dataIndex: 'remarks',
      ellipsis: true,
      render: (val) => (
        <Tooltip title={val || ''}>
          <span style={{ fontSize: 12 }} className="text-slate-600">
            {val || '—'}
          </span>
        </Tooltip>
      ),
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 160,
      align: 'center',
      fixed: 'right',
      render: (_, record) => {
        const booked = record.expenseBooked === true;
        const paymentDone =
          record.paymentId != null || record.paymentPosted === true;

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

            <Tooltip title={booked ? 'Exoneration already booked' : 'Book Exoneration'}>
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<FileTextOutlined />}
                disabled={booked}
                style={actionBtnStyle(booked ? '#bfbfbf' : '#722ED1')}
                onClick={() => onBookExpense(record)}
              />
            </Tooltip>

            <Tooltip title={paymentDone ? 'Payment already created' : 'Create Payment'}>
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<PlusOutlined />}
                disabled={paymentDone}
                style={actionBtnStyle(paymentDone ? '#bfbfbf' : '#1677FF')}
                onClick={() => onCreatePayment(record)}
              />
            </Tooltip>

            <Tooltip title="Voucher Print Preview">
              <Button
                type="text"
                shape="circle"
                size="small"
                icon={<FileDoneOutlined />}
                style={actionBtnStyle('#13C2C2')}
                onClick={() => onDownloadVoucher(record)}
              />
            </Tooltip>
          </Space>
        );
      },
    },
  ];

  return (
    <Table<PurchaseExpense>
      columns={columns}
      dataSource={data}
      rowKey={(r) => `EXO-${r.exonerationId ?? Math.abs(r.expenseId)}`}
      loading={loading}
      locale={{ emptyText: 'No exonerations for the selected dates and filters' }}
      size="small"
      tableLayout="fixed"
      scroll={{ y: 'calc(100vh - 290px)', x: 1300 }}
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
  );
}
