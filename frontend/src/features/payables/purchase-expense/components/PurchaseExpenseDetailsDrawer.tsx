import { Drawer, Descriptions, Tag } from 'antd';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import { PurchaseExpenseStatusBadge } from './PurchaseExpenseStatusBadge';
import { formatAmount, formatDate } from '../utils/formatters';
import {
  getReimbursementLabel,
  getReimbursementTagColor,
  isForeignCurrency,
} from '../utils/purchaseExpense.utils';

interface Props {
  open: boolean;
  expense: PurchaseExpense | null;
  onClose: () => void;
}

const dash = '—';

export function PurchaseExpenseDetailsDrawer({ open, expense, onClose }: Props) {
  if (!expense) return null;

  const isExoneration = expense.type === 'Exoneration';
  const foreign = !isExoneration && isForeignCurrency(expense);
  const reimbursement = getReimbursementLabel(expense);

  const titlePrefix = isExoneration ? 'Exoneration' : 'Purchase Expense';
  const titleRef =
    expense.invoiceNumber ||
    expense.invoiceOrVoucherNumber ||
    (isExoneration
      ? `EXO-${expense.exonerationId ?? Math.abs(expense.expenseId)}`
      : `PE-${expense.expenseId}`);

  const fxRate = !foreign ? (
    dash
  ) : expense.fxRateMissing || expense.fxRate == null ? (
    <Tag color="error" style={{ margin: 0 }}>
      MISSING
    </Tag>
  ) : (
    `1 ${expense.currencyCode} = ${Number(expense.fxRate).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    })} ${expense.localCurrency}`
  );

  const localValue =
    foreign && (expense.amountLocal != null || expense.outstandingAmountLocal != null)
      ? formatAmount(
          expense.amountLocal ?? expense.outstandingAmountLocal,
          expense.localCurrency,
        )
      : dash;

  const commonItems = [
    {
      key: 'type',
      label: 'Type',
      children: (
        <Tag color={isExoneration ? 'orange' : 'blue'} style={{ margin: 0 }}>
          {isExoneration ? 'Exoneration' : 'Purchase Expense'}
        </Tag>
      ),
    },
    {
      key: 'invoice',
      label: isExoneration ? 'Reference / Cheque' : 'Invoice / Voucher',
      children:
        expense.invoiceNumber || expense.invoiceOrVoucherNumber || dash,
    },
    { key: 'date', label: 'Date', children: formatDate(expense.date) },
    {
      key: 'container',
      label: 'Container No',
      children: expense.containerNo || dash,
    },
    {
      key: 'amount',
      label: 'Amount',
      children: formatAmount(
        expense.amount,
        expense.currencyCode,
      ),
    },
  ];

  const purchaseExpenseItems = [
    {
      key: 'account',
      label: 'Supporting Account',
      children: expense.supportingAccountName || dash,
    },
    { key: 'fx', label: 'Exchange Rate', children: fxRate },
    { key: 'local', label: 'Local Value', children: localValue },
    {
      key: 'outstanding',
      label: 'Outstanding',
      children: formatAmount(expense.outstandingAmount ?? expense.amount, expense.localCurrency),
    },
    {
      key: 'method',
      label: 'Payment Method',
      children: expense.paymentMethod || dash,
    },
    {
      key: 'cheque',
      label: 'Cheque No',
      children: expense.chequeNumber || dash,
    },
    {
      key: 'chequeAmount',
      label: 'Cheque Amount',
      children:
        expense.chequeAmount != null ? formatAmount(expense.chequeAmount, expense.localCurrency) : dash,
    },
    {
      key: 'transport',
      label: 'Transport',
      children:
        expense.transportMode ||
        (expense.isLocal === false ? 'International' : 'Local'),
    },
    {
      key: 'reimbursement',
      label: 'Reimbursement',
      children: (
        <Tag color={getReimbursementTagColor(reimbursement)}>{reimbursement}</Tag>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      children: (
        <PurchaseExpenseStatusBadge
          status={expense.paymentStatus || expense.status}
        />
      ),
    },
    { key: 'remarks', label: 'Remarks', children: expense.remarks || dash },
  ];

  const exonerationItems = [
    {
      key: 'cheque',
      label: 'Cheque No',
      children: expense.chequeNumber || dash,
    },
    {
      key: 'exonerationAmount',
      label: 'Exoneration Amount',
      children:
        expense.exonerationAmount != null
          ? formatAmount(expense.exonerationAmount, expense.localCurrency)
          : formatAmount(expense.amount, expense.localCurrency),
    },
    {
      key: 'penalty',
      label: 'Penalty Amount',
      children:
        expense.exonerationPenaltyAmount != null &&
        Number(expense.exonerationPenaltyAmount) > 0
          ? formatAmount(expense.exonerationPenaltyAmount, expense.localCurrency)
          : dash,
    },
    {
      key: 'expiry',
      label: 'Expiry Date',
      children: expense.exonerationExpiryDate
        ? formatDate(
            typeof expense.exonerationExpiryDate === 'string'
              ? expense.exonerationExpiryDate
              : expense.exonerationExpiryDate.toISOString(),
          )
        : dash,
    },
    {
      key: 'expired',
      label: 'Expired',
      children: expense.exonerationExpired ? (
        <Tag color="error" style={{ margin: 0 }}>
          Yes
        </Tag>
      ) : (
        <Tag color="success" style={{ margin: 0 }}>
          No
        </Tag>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      children: (
        <PurchaseExpenseStatusBadge
          status={expense.paymentStatus || expense.status}
        />
      ),
    },
    { key: 'remarks', label: 'Remarks', children: expense.remarks || dash },
  ];

  const items = isExoneration
    ? [...commonItems, ...exonerationItems]
    : [...commonItems, ...purchaseExpenseItems];

  return (
    <Drawer
      title={`${titlePrefix} – ${titleRef}`}
      open={open}
      onClose={onClose}
      width={520}
      destroyOnClose
    >
      <Descriptions
        bordered
        size="small"
        column={1}
        labelStyle={{ width: 190, fontWeight: 500 }}
        items={items}
      />
    </Drawer>
  );
}