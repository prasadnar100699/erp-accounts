import type { CSSProperties } from 'react';
import { Table, Typography, Space, Tooltip, Button, Tag } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import {
  EyeOutlined,
  PlusOutlined,
  BankOutlined,
  FilePdfOutlined,
  CheckCircleOutlined,
  FileDoneOutlined,
} from '@ant-design/icons';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import { PurchaseExpenseStatusBadge } from './PurchaseExpenseStatusBadge';
import { PurchaseExpenseEmptyState } from './PurchaseExpenseEmptyState';
import { formatAmount, formatDate } from '../utils/formatters';
import {
  getReimbursementLabel,
  getReimbursementTagColor,
  hasPaymentMade,
  isForeignCurrency,
} from '../utils/purchaseExpense.utils';

const { Text } = Typography;

const actionBtnStyle = (color: string): CSSProperties => ({ color });

interface Props {
  data: PurchaseExpense[];
  loading: boolean;
  hasFilters: boolean;
  slipGeneratingId: number | null;
  onResetFilters: () => void;
  onCreate: () => void;
  onView: (record: PurchaseExpense) => void;
  onCreatePayment: (record: PurchaseExpense) => void;
  onGenerateBankSlip: (record: PurchaseExpense) => void;
  onDownloadBankSlip: (record: PurchaseExpense) => void;
  onConfirmPayment: (record: PurchaseExpense) => void;
  onDownloadVoucher: (record: PurchaseExpense) => void;
}

export function PurchaseExpenseTable({
  data,
  loading,
  hasFilters,
  slipGeneratingId,
  onResetFilters,
  onCreate,
  onView,
  onCreatePayment,
  onGenerateBankSlip,
  onDownloadBankSlip,
  onConfirmPayment,
  onDownloadVoucher,
}: Props) {
  const columns: ColumnsType<PurchaseExpense> = [
    {
      title: 'Invoice / Voucher',
      key: 'invoice',
      width: 150,
      ellipsis: true,
      fixed: 'left',
      sorter: (a, b) => (a.invoiceNumber || '').localeCompare(b.invoiceNumber || ''),
      render: (_, r) => (
        <div>
          <Text className="font-mono text-blue-600 font-medium" style={{ fontSize: 12 }}>
            {r.invoiceNumber || r.invoiceOrVoucherNumber || '—'}
          </Text>
          {r.containerNo && (
            <div className="text-[11px] text-slate-500">Container: {r.containerNo}</div>
          )}
        </div>
      ),
    },
    {
      title: 'Date',
      dataIndex: 'date',
      key: 'date',
      width: 110,
      sorter: (a, b) => new Date(a.date ?? 0).getTime() - new Date(b.date ?? 0).getTime(),
      render: (val) => (
        <span style={{ fontSize: 12 }} className="text-slate-600">
          {formatDate(val)}
        </span>
      ),
    },
    {
      title: 'Supporting Account',
      dataIndex: 'supportingAccountName',
      key: 'supportingAccountName',
      width: 180,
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
      title: 'Exchange Rate',
      key: 'fxRate',
      width: 160,
      align: 'left',
      render: (_, r) => {
        if (!isForeignCurrency(r)) {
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
        if (!isForeignCurrency(r) || (r.amountLocal == null && r.outstandingAmountLocal == null)) {
          return (
            <span className="text-slate-400" style={{ fontSize: 12 }}>
              —
            </span>
          );
        }
        return (
          <span className="font-mono text-slate-800" style={{ fontSize: 12 }}>
            {r.localCurrency} {formatAmount(r.amountLocal ?? r.outstandingAmountLocal)}
          </span>
        );
      },
    },
    {
      title: 'Method',
      dataIndex: 'paymentMethod',
      key: 'paymentMethod',
      width: 110,
      render: (val) => (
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
        const value = getReimbursementLabel(r);
        return (
          <Tag color={getReimbursementTagColor(value)} style={{ fontSize: 11, margin: 0 }}>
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
      render: (val, r) => (
        <span
          className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${
            r.isLocal === false || (val ?? '').toLowerCase().match(/sea|air|international/)
              ? 'bg-blue-100 text-blue-800'
              : 'bg-emerald-100 text-emerald-800'
          }`}
        >
          {val || (r.isLocal === false ? 'International' : 'Local')}
        </span>
      ),
    },
    {
      title: 'Status',
      key: 'status',
      width: 130,
      align: 'center',
      render: (_, r) => <PurchaseExpenseStatusBadge status={r.paymentStatus || r.status} />,
    },
    {
      title: 'Actions',
      key: 'actions',
      width: 160,
      align: 'center',
      fixed: 'right',
      render: (_, record) => {
        const isInternational = record.isLocal === false;
        const paymentAlreadyMade = hasPaymentMade(record);
        const hasOutstanding = Number(record.outstandingAmount ?? record.amount ?? 0) > 0;
        const status = record.paymentStatus || record.status;

        const canGenerateBankSlip = isInternational && status === 'PAYMENT_CREATED';
        const canDownloadBankSlip =
          isInternational && ['BANK_SLIP_GENERATED', 'PAID'].includes(status || '');
        const canConfirmPayment = isInternational && status === 'BANK_SLIP_GENERATED';
        const canDownloadVoucher = status === 'PAID' || (!isInternational && paymentAlreadyMade);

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

            {!paymentAlreadyMade && (
              <Tooltip title={!hasOutstanding ? 'No outstanding amount' : 'Create Payment'}>
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<PlusOutlined />}
                  disabled={!hasOutstanding}
                  style={hasOutstanding ? actionBtnStyle('#1677FF') : undefined}
                  onClick={() => onCreatePayment(record)}
                />
              </Tooltip>
            )}

            {canGenerateBankSlip && (
              <Tooltip title="Generate Bank Slip">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<BankOutlined />}
                  loading={slipGeneratingId === record.expenseId}
                  style={actionBtnStyle('#FA8C16')}
                  onClick={() => onGenerateBankSlip(record)}
                />
              </Tooltip>
            )}

            {canDownloadBankSlip && (
              <Tooltip title="Download Bank Slip">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<FilePdfOutlined />}
                  style={actionBtnStyle('#722ED1')}
                  onClick={() => onDownloadBankSlip(record)}
                />
              </Tooltip>
            )}

            {canConfirmPayment && (
              <Tooltip title="Confirm Payment">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<CheckCircleOutlined />}
                  style={actionBtnStyle('#52C41A')}
                  onClick={() => onConfirmPayment(record)}
                />
              </Tooltip>
            )}

            {canDownloadVoucher && (
              <Tooltip title="Download Voucher">
                <Button
                  type="text"
                  shape="circle"
                  size="small"
                  icon={<FileDoneOutlined />}
                  style={actionBtnStyle('#13C2C2')}
                  onClick={() => onDownloadVoucher(record)}
                />
              </Tooltip>
            )}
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
          rowKey="expenseId"
          loading={loading}
          size="small"
          tableLayout="fixed"
          scroll={{ y: 'calc(100vh - 370px)', x: 1520 }}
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