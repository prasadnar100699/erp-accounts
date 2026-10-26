import { Drawer, Descriptions, Tag } from 'antd';
import type { Dmc } from '../types/dmc.types';
import { formatAmount, formatDate } from '../utils/formatters';
import { getReimbursementTagColor } from '../utils/purchaseExpense.utils';
import { isDmcBooked } from '../utils/dmc.utils';

interface Props {
  open: boolean;
  dmc: Dmc | null;
  onClose: () => void;
}

const dash = '—';

export function DmcDetailsDrawer({ open, dmc, onClose }: Props) {
  if (!dmc) return null;

  const reimbursement = dmc.reimbursementStatus || 'No Reimbursable';
  const booked = isDmcBooked(dmc);

  return (
    <Drawer
      title={`DMC – ${dmc.dmcNumber || `DMC-${dmc.dmcId}`}`}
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
          { key: 'dmcNumber', label: 'DMC No', children: dmc.dmcNumber || dash },
          { key: 'date', label: 'Date', children: formatDate(dmc.dmcDate || dmc.entryDate) },
          { key: 'purpose', label: 'Purpose', children: dmc.paymentPurpose || dash },
          {
            key: 'totalAmount',
            label: 'Total Amount',
            children: formatAmount(dmc.totalAmount),
          },
          {
            key: 'reimbursable',
            label: 'Reimbursable Amount',
            children: formatAmount(dmc.reimbursableAmount),
          },
          {
            key: 'reimbursement',
            label: 'Reimbursement',
            children: <Tag color={getReimbursementTagColor(reimbursement)}>{reimbursement}</Tag>,
          },
          { key: 'mode', label: 'Mode of Payment', children: dmc.modeOfPayment || dash },
          { key: 'cheque', label: 'Cheque No', children: dmc.chequeNumber || dash },
          { key: 'chequeDate', label: 'Payment Date', children: formatDate(dmc.chequeDate) },
          { key: 'voucher', label: 'Advance Voucher', children: dmc.voucherNumber || dash },
          {
            key: 'expenseBooking',
            label: 'Expense Booking',
            children: booked ? (
              <Tag color="green">
                Booked{dmc.dmcExpenseVoucherNumber ? ` · ${dmc.dmcExpenseVoucherNumber}` : ''}
              </Tag>
            ) : (
              <Tag color="default">Not booked</Tag>
            ),
          },
          {
            key: 'amountReturnDate',
            label: 'Amount Return Date',
            children: formatDate(dmc.amountReturnDate),
          },
          {
            key: 'bankReturn',
            label: 'Bank Return',
            children: dmc.bankReturn != null ? formatAmount(dmc.bankReturn) : dash,
          },
        ]}
      />
    </Drawer>
  );
}