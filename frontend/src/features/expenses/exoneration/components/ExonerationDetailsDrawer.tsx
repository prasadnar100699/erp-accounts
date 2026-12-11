import { Drawer, Descriptions, Tag } from 'antd';
import type { PurchaseExpense } from '@/features/payables/purchase-expense/types/purchaseExpense.types';
import { PurchaseExpenseStatusBadge } from '@/features/payables/purchase-expense/components/PurchaseExpenseStatusBadge';
import { formatAmount, formatDate } from '@/features/payables/purchase-expense/utils/formatters';

interface Props {
  open: boolean;
  exoneration: PurchaseExpense | null;
  onClose: () => void;
}

const dash = '—';

export function ExonerationDetailsDrawer({ open, exoneration, onClose }: Props) {
  if (!exoneration) return null;

  const titleRef =
    exoneration.invoiceNumber ||
    exoneration.invoiceOrVoucherNumber ||
    `EXO-${exoneration.exonerationId ?? Math.abs(exoneration.expenseId)}`;

  return (
    <Drawer
      title={`Exoneration – ${titleRef}`}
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
            key: 'ref',
            label: 'Reference / Cheque',
            children: exoneration.invoiceNumber || exoneration.chequeNumber || dash,
          },
          { key: 'date', label: 'Date', children: formatDate(exoneration.date) },
          { key: 'container', label: 'Container No', children: exoneration.containerNo || dash },
          {
            key: 'amount',
            label: 'Exoneration Amount',
            children: formatAmount(
              exoneration.exonerationAmount ?? exoneration.amount,
              exoneration.localCurrency,
            ),
          },
          {
            key: 'penalty',
            label: 'Penalty Amount',
            children:
              exoneration.exonerationPenaltyAmount != null &&
              Number(exoneration.exonerationPenaltyAmount) > 0
                ? formatAmount(exoneration.exonerationPenaltyAmount, exoneration.localCurrency)
                : dash,
          },
          {
            key: 'expiry',
            label: 'Expiry Date',
            children: exoneration.exonerationExpiryDate
              ? formatDate(
                  typeof exoneration.exonerationExpiryDate === 'string'
                    ? exoneration.exonerationExpiryDate
                    : exoneration.exonerationExpiryDate.toISOString(),
                )
              : dash,
          },
          {
            key: 'expired',
            label: 'Expired',
            children: exoneration.exonerationExpired ? (
              <Tag color="error" style={{ margin: 0 }}>Yes</Tag>
            ) : (
              <Tag color="success" style={{ margin: 0 }}>No</Tag>
            ),
          },
          {
            key: 'status',
            label: 'Status',
            children: (
              <PurchaseExpenseStatusBadge
                status={exoneration.paymentStatus || exoneration.accountingStatus || exoneration.status}
              />
            ),
          },
          { key: 'remarks', label: 'Remarks', children: exoneration.remarks || dash },
        ]}
      />
    </Drawer>
  );
}
