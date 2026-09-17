import { Tag } from 'antd';

const colorMap: Record<string, string> = {
  DRAFT: 'default',
  POSTED: 'blue',
  PAYMENT_CREATED: 'cyan',
  BANK_SLIP_GENERATED: 'purple',
  PAID: 'green',
  PARTIAL: 'orange',
  CANCELLED: 'red',
};

export function PurchaseExpenseStatusBadge({ status }: { status?: string | null }) {
  const value = status || 'DRAFT';
  return (
    <Tag color={colorMap[value] ?? 'default'} style={{ fontSize: 11, fontWeight: 500 }}>
      {value}
    </Tag>
  );
}