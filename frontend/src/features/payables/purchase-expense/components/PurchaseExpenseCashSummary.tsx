import { Typography, Tag } from 'antd';
import { formatAmount } from '../utils/formatters';
import type { PendingAllocation } from '../types/cashAllocation.types';

const { Text } = Typography;

interface Props {
  data: PendingAllocation[];
}

export function PurchaseExpenseCashSummary({ data }: Props) {
  const notPaid = data.filter((r) => r.status === 'NOT_PAID');
  const cashPaid = data.filter((r) => r.status === 'CASH_PAID');
  const allocated = data.filter((r) => r.status === 'PAID');
  const sum = (rows: PendingAllocation[]) =>
    rows.reduce((s, r) => s + Number(r.localAmount ?? 0), 0);
  const cur = data.find((r) => r.localCurrency)?.localCurrency || '';

  return (
    <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex flex-wrap items-center gap-x-6 gap-y-1 text-sm">
      <span>
        <Tag style={{ margin: 0 }}>Cash not paid</Tag>{' '}
        <Text strong>{notPaid.length}</Text>{' '}
        <Text type="secondary">({cur} {formatAmount(sum(notPaid))})</Text>
      </span>
      <span>
        <Tag color="processing" style={{ margin: 0 }}>Allocation pending</Tag>{' '}
        <Text strong>{cashPaid.length}</Text>{' '}
        <Text type="secondary">({cur} {formatAmount(sum(cashPaid))})</Text>
      </span>
      <span>
        <Tag color="success" style={{ margin: 0 }}>Allocated</Tag>{' '}
        <Text strong>{allocated.length}</Text>{' '}
        <Text type="secondary">({cur} {formatAmount(sum(allocated))})</Text>
      </span>
    </div>
  );
}