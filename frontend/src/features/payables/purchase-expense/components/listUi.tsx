// purchase-expense/components/listUi.tsx
import type { ReactNode } from 'react';
import { Button, Popover, Segmented, Typography } from 'antd';
import { InfoCircleOutlined } from '@ant-design/icons';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import type { PendingAllocation } from '../types/cashAllocation.types';

const { Text } = Typography;

export type RowState = 'NOT_BOOKED' | 'IN_PROGRESS' | 'PAID' | 'CANCELLED';

export const STATES: Record<RowState, { label: string; color: string }> = {
  NOT_BOOKED: { label: 'Not booked', color: '#fef9c3' },
  IN_PROGRESS: { label: 'In progress', color: '#dbeafe' },
  PAID: { label: 'Paid', color: '#dcfce7' },
  CANCELLED: { label: 'Cancelled', color: '#e5e7eb' },
};
export const STATE_KEYS = Object.keys(STATES) as RowState[];

export function bankState(r: PurchaseExpense): RowState {
  if (r.active != null && Number(r.active) === 0) return 'CANCELLED';
  if (r.paymentPosted || String(r.paymentStatus || '').toUpperCase() === 'PAID') return 'PAID';
  return r.expenseBooked || r.paymentId != null ? 'IN_PROGRESS' : 'NOT_BOOKED';
}

export function cashState(r: PendingAllocation): RowState {
  if (r.status === 'PAID') return 'PAID';
  return r.expenseBooked || r.status === 'CASH_PAID' ? 'IN_PROGRESS' : 'NOT_BOOKED';
}

// Styles the cells, so fixed columns keep the row colour.
export const ROW_CSS = STATE_KEYS.map(
  (s) => `.li-row-${s} > td { background: ${STATES[s].color} !important; }`,
).join('\n');

const Swatch = ({ color }: { color: string }) => (
  <span style={{ display: 'inline-block', width: 12, height: 12, borderRadius: 3,
    border: '1px solid #94a3b8', background: color }} />
);
const line = { display: 'flex', alignItems: 'center', gap: 8, fontSize: 12 } as const;

export function StatusSegmented({ value, counts, total, onChange }: {
  value: RowState | 'ALL';
  counts: Record<RowState, number>;
  total: number;
  onChange: (v: RowState | 'ALL') => void;
}) {
  return (
    <Segmented<RowState | 'ALL'>
      size="small"
      value={value}
      onChange={onChange}
      options={[
        { value: 'ALL', label: `All (${total})` },
        ...STATE_KEYS.filter((s) => s !== 'CANCELLED' || counts[s] > 0 || value === s).map((s) => ({
          value: s,
          label: (
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Swatch color={STATES[s].color} />
              {STATES[s].label} ({counts[s]})
            </span>
          ),
        })),
      ]}
    />
  );
}

export function LegendPopover({ actions }: {
  actions: { icon: ReactNode; label: string; color: string }[];
}) {
  return (
    <Popover
      placement="bottomRight"
      title="Legend"
      content={
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <Text strong style={{ fontSize: 12 }}>Actions</Text>
          {actions.map((a) => (
            <span key={a.label} style={line}>
              <span style={{ color: a.color }}>{a.icon}</span> {a.label}
            </span>
          ))}
          <Text strong style={{ fontSize: 12, marginTop: 6 }}>Row colours</Text>
          {STATE_KEYS.map((s) => (
            <span key={s} style={line}><Swatch color={STATES[s].color} /> {STATES[s].label}</span>
          ))}
        </div>
      }
    >
      <Button size="small" type="text" aria-label="Legend" icon={<InfoCircleOutlined />} />
    </Popover>
  );
}
