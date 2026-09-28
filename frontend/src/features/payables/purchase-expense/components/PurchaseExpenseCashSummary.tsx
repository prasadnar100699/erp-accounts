import { Typography } from 'antd';
import { formatAmount } from '../utils/formatters';

const { Text } = Typography;

interface Props {
  pendingCount: number;
  localTotal: number;
}

export function PurchaseExpenseCashSummary({ pendingCount, localTotal }: Props) {
  // return (
  //   <div className="bg-slate-50 border-b border-slate-200 px-5 py-2 flex items-center gap-6 text-sm">
  //     <span>
  //       <Text type="secondary">Pending allocation: </Text>
  //       <Text strong>{pendingCount}</Text>
  //     </span>
  //     <span>
  //       <Text type="secondary">Local total: </Text>
  //       <Text strong>{formatAmount(localTotal)}</Text>
  //     </span>
  //   </div>
  // );
}