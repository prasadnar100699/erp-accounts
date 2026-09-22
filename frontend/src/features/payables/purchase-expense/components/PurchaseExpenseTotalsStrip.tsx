import { Space, Typography } from 'antd';
import { formatAmount } from '../utils/formatters';

const { Text } = Typography;

interface Props {
  totalAmount: number;
  outstanding: number;
  shown: number;
  total: number;
}

export function PurchaseExpenseTotalsStrip({ totalAmount, outstanding, shown, total }: Props) {
  return (
    <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-8 text-sm flex-shrink-0">
      <Space size="large">
        <span>
          <Text type="secondary">Total Amount: </Text>
          <Text strong>{formatAmount(totalAmount)}</Text>
        </span>
        <span>
          <Text type="secondary">Outstanding: </Text>
          <Text strong>{formatAmount(outstanding)}</Text>
        </span>
      </Space>
      <Text type="secondary" style={{ marginLeft: 'auto', fontSize: 12 }}>
        Showing {shown} of {total}
      </Text>
    </div>
  );
}