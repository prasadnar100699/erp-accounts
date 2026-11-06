// src/features/payables/purchase-expense/components/PurchaseExpenseTable.tsx
import type { CSSProperties } from 'react';
import { Table, Typography, Space, Tooltip, Button, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  EyeOutlined,
  PlusOutlined,
  FileTextOutlined,
  FileDoneOutlined,
} from '@ant-design/icons';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import { PurchaseExpenseStatusBadge } from './PurchaseExpenseStatusBadge';
import { PurchaseExpenseProgress } from './PurchaseExpenseProgress';
import { PurchaseExpenseEmptyState } from './PurchaseExpenseEmptyState';
import { formatAmount, formatDate } from '../utils/formatters';
import {
  getReimbursementLabel,
  getReimbursementTagColor,
  isForeignCurrency,
} from '../utils/purchaseExpense.utils';

const { Text } = Typography;

const actionBtnStyle = (color: string): CSSProperties => ({ color });

interface Props {
  data: PurchaseExpense[];
  loading: boolean;
  hasFilters: boolean;
  onResetFilters: () => void;
  onCreate: () => void;
  onView: (record: PurchaseExpense) => void;
  onBookExpense: (record: PurchaseExpense) => void;
  onCreatePayment: (record: PurchaseExpense) => void;
  onDownloadVoucher: (record: PurchaseExpense) => void;
}

export function PurchaseExpenseTable({
  data,
  loading,
  hasFilters,
  onResetFilters,
  onCreate,
  onView,
  onBookExpense,
  onCreatePayment,
  onDownloadVoucher,
}: Props) {
  const columns: ColumnsType<PurchaseExpense> = [
    {
      title: 'Type',
      key: 'type',
      width: 130,
      fixed: 'left',
      filters: [
        { text: 'Purchase Expense', value: 'Purchase Expense' },
        { text: 'Exoneration', value: 'Exoneration' },
      ],
      onFilter: (value, record) =>
        (record.type ?? 'Purchase Expense') === value,
      render: (_, r) => {
        const isExo = r.type === 'Exoneration';
        return (
          <Tag
            color={isExo ? 'orange' : 'blue'}
            style={{ fontSize: 11, margin: 0 }}
          >
            {isExo ? 'Exoneration' : 'Purchase Expense'}
          </Tag>
        );
      },
    },
    {
      title: 'Invoice / Voucher',
      key: 'invoice',
      width: 150,
      ellipsis: true,
      fixed: 'left',
      sorter: (a, b) =>
        (a.invoiceNumber || a.invoiceOrVoucherNumber || '').localeCompare(
          b.invoiceNumber || b.invoiceOrVoucherNumber || '',
        ),
      render: (_, r) => (
        <div>
          <Text
            className="font-mono text-blue-600 font-medium"
            style={{ fontSize: 12 }}
          >
            {r.invoiceNumber || r.invoiceOrVoucherNumber || '—'}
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
      title: 'Status',
      key: 'status',
      width: 130,
      align: 'center',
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
      title: 'Supporting Account',
      dataIndex: 'supportingAccountName',
      key: 'supportingAccountName',
      width: 180,
      ellipsis: true,
      render: (val, r) =>
        r.type === 'Exoneration' ? (
          <span className="text-slate-400" style={{ fontSize: 12 }}>
            —
          </span>
        ) : (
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
      title: 'Exchange Rate',
      key: 'fxRate',
      width: 160,
      align: 'left',
      render: (_, r) => {
        if (r.type === 'Exoneration' || !isForeignCurrency(r)) {
          return (
            <span className="text-slate-400" style={{ fontSize: 12 }}>
              —
            </span>
          );
        }
        if (r.fxRateMissing || r.fxRate == null) {
          return (
            <Tag color="error" style={{ fontSize: 11, margin: 0 }}>
              MISSING
            </Tag>
          );
        }
        return (
          <span className="font-mono text-slate-700" style={{ fontSize: 11 }}>
            1 {r.currencyCode} ={' '}
            {Number(r.fxRate).toLocaleString('en-US', {
              minimumFractionDigits: 2,
              maximumFractionDigits: 4,
            })}{' '}
            {r.localCurrency}
          </span>
        );
      },
    },
    {
      title: 'Local Value',
      key: 'amountLocal',
      width: 140,
      align: 'right',
      render: (_, r) => {
        if (
          r.type === 'Exoneration' ||
          !isForeignCurrency(r) ||
          (r.amountLocal == null && r.outstandingAmountLocal == null)
        ) {
          return (
            <span className="text-slate-400" style={{ fontSize: 12 }}>
              —
            </span>
          );
        }
        return (
          <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
            {r.localCurrency}{' '}
            {formatAmount(r.amountLocal ?? r.outstandingAmountLocal)}
          </span>
        );
      },
    },
    {
      title: 'Method',
      dataIndex: 'paymentMethod',
      key: 'paymentMethod',
      width: 110,
      render: (val, r) =>
        r.type === 'Exoneration' ? (
          <span className="text-slate-400" style={{ fontSize: 12 }}>
            —
          </span>
        ) : (
          <span style={{ fontSize: 12 }} className="text-slate-600">
            {val || '—'}
          </span>
        ),
    },
    {
      title: 'Reimbursement',
      key: 'reimbursementStatus',
      width: 120,
      align: 'center',
      render: (_, r) => {
        if (r.type === 'Exoneration') {
          return (
            <span className="text-slate-400" style={{ fontSize: 12 }}>
              —
            </span>
          );
        }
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
      title: 'Transport',
      dataIndex: 'transportMode',
      key: 'transportMode',
      width: 100,
      render: (val, r) => {
        if (r.type === 'Exoneration') {
          return (
            <span className="text-slate-400" style={{ fontSize: 12 }}>
              —
            </span>
          );
        }
        return (
          <span
            className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
              r.isLocal === false ||
              (val ?? '').toLowerCase().match(/sea|air|international/)
                ? 'bg-blue-100 text-blue-800'
                : 'bg-emerald-100 text-emerald-800'
            }`}
          >
            {val || (r.isLocal === false ? 'International' : 'Local')}
          </span>
        );
      },
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 160,
      align: 'center',
      fixed: 'right',
      // Bank / Cheque: always show all actions — no booking/payment/cash gates.
      // User may book expense, create payment, or preview the voucher in any order.
      render: (_, record) => {
        const isExo = record.type === 'Exoneration';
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

            <Tooltip
              title={
                booked
                  ? isExo
                    ? 'Exoneration already booked'
                    : 'Expense already booked'
                  : isExo
                    ? 'Book Exoneration'
                    : 'Book Expense'
              }
            >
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

            <Tooltip
              title={paymentDone ? 'Payment already created' : 'Create Payment'}
            >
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
    <div style={{ height: 'calc(100vh - 320px)', overflow: 'hidden' }}>
      {data.length === 0 && !loading ? (
        <PurchaseExpenseEmptyState
          hasFilters={hasFilters}
          onReset={onResetFilters}
          onCreate={onCreate}
        />
      ) : (
        <Table<PurchaseExpense>
          columns={columns}
          dataSource={data}
          rowKey={(r) =>
            r.type === 'Exoneration'
              ? `EXO-${r.exonerationId ?? Math.abs(r.expenseId)}`
              : `PE-${r.expenseId}`
          }
          loading={loading}
          size="small"
          tableLayout="fixed"
          scroll={{ y: 'calc(100vh - 370px)', x: 1650 }}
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
