import { Segmented, Tooltip } from 'antd';
import type { AdvanceExpense } from '../types/employeeExpense.types';

export type RowState = 'CASH_VOUCHERED' | 'CASH_PENDING' | 'OTHER';
export type RowStateFilter = 'ALL' | RowState;

type RowStateSource = Pick<
  AdvanceExpense,
  'cashierStatus' | 'cashPaid' | 'paymentId' | 'paymentVoucherNumber' | 'paymentPosted'
>;

/** Same rule as the row colouring in the two tables. */
export function rowStateOf(r: RowStateSource): RowState {
  const cashPaid = r.cashierStatus === 'PAID' || Boolean(r.cashPaid);
  if (!cashPaid) return 'OTHER';
  const hasVoucher = Boolean(r.paymentId || r.paymentVoucherNumber || r.paymentPosted);
  return hasVoucher ? 'CASH_VOUCHERED' : 'CASH_PENDING';
}

const STATES: Array<{ value: RowState; color: string; label: string; hint: string }> = [
  {
    value: 'CASH_VOUCHERED',
    color: '#dcfce7',
    label: 'Voucher done',
    hint: 'Cash paid by Cashier, payment voucher created',
  },
  {
    value: 'CASH_PENDING',
    color: '#fef9c3',
    label: 'Voucher pending',
    hint: 'Cash paid by Cashier, payment voucher pending',
  },
  { value: 'OTHER', color: '#ffffff', label: 'Others', hint: 'All other entries' },
];

interface Props {
  rows: RowStateSource[];
  value: RowStateFilter;
  onChange: (value: RowStateFilter) => void;
}

export function RowColorFilter({ rows, value, onChange }: Props) {
  const counts: Record<RowState, number> = { CASH_VOUCHERED: 0, CASH_PENDING: 0, OTHER: 0 };
  rows.forEach((r) => {
    counts[rowStateOf(r)] += 1;
  });

  return (
    <Segmented<RowStateFilter>
      size="small"
      value={value}
      onChange={onChange}
      options={[
        { value: 'ALL', label: `All (${rows.length})` },
        ...STATES.map((s) => ({
          value: s.value,
          label: (
            <Tooltip title={s.hint}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    width: 12,
                    height: 12,
                    borderRadius: 3,
                    border: '1px solid #94a3b8',
                    background: s.color,
                  }}
                />
                {s.label} ({counts[s.value]})
              </span>
            </Tooltip>
          ),
        })),
      ]}
    />
  );
}