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

  const foreign = isForeignCurrency(expense);
  const reimbursement = getReimbursementLabel(expense);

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
      ? `${expense.localCurrency} ${formatAmount(
          expense.amountLocal ?? expense.outstandingAmountLocal,
        )}`
      : dash;

  return (
    <Drawer
      title={`Purchase Expense – ${
        expense.invoiceNumber || expense.invoiceOrVoucherNumber || `PE-${expense.expenseId}`
      }`}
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
        items={[
          {
            key: 'invoice',
            label: 'Invoice / Voucher',
            children: expense.invoiceNumber || expense.invoiceOrVoucherNumber || dash,
          },
          { key: 'date', label: 'Date', children: formatDate(expense.date) },
          {
            key: 'account',
            label: 'Supporting Account',
            children: expense.supportingAccountName || dash,
          },
          { key: 'container', label: 'Container No', children: expense.containerNo || dash },
          {
            key: 'amount',
            label: 'Amount',
            children: `${expense.currencyCode ? `${expense.currencyCode} ` : ''}${formatAmount(
              expense.amount,
            )}`,
          },
          { key: 'fx', label: 'Exchange Rate', children: fxRate },
          { key: 'local', label: 'Local Value', children: localValue },
          {
            key: 'outstanding',
            label: 'Outstanding',
            children: formatAmount(expense.outstandingAmount ?? expense.amount),
          },
          { key: 'method', label: 'Payment Method', children: expense.paymentMethod || dash },
          { key: 'cheque', label: 'Cheque No', children: expense.chequeNumber || dash },
          {
            key: 'chequeAmount',
            label: 'Cheque Amount',
            children: expense.chequeAmount != null ? formatAmount(expense.chequeAmount) : dash,
          },
          {
            key: 'transport',
            label: 'Transport',
            children: expense.transportMode || (expense.isLocal === false ? 'International' : 'Local'),
          },
          {
            key: 'reimbursement',
            label: 'Reimbursement',
            children: <Tag color={getReimbursementTagColor(reimbursement)}>{reimbursement}</Tag>,
          },
          {
            key: 'status',
            label: 'Status',
            children: <PurchaseExpenseStatusBadge status={expense.paymentStatus || expense.status} />,
          },
          { key: 'remarks', label: 'Remarks', children: expense.remarks || dash },
        ]}
      />
    </Drawer>
  );
}