import { Typography } from 'antd';
import {
  EyeOutlined,
  PlusOutlined,
  BankOutlined,
  FilePdfOutlined,
  CheckCircleOutlined,
  FileDoneOutlined,
} from '@ant-design/icons';

const { Text } = Typography;

const ITEMS = [
  { icon: <EyeOutlined />, label: 'View Details', color: '#64748B' },
  { icon: <PlusOutlined />, label: 'Create Payment', color: '#1677FF' },
  { icon: <BankOutlined />, label: 'Generate Bank Slip', color: '#FA8C16' },
  { icon: <FilePdfOutlined />, label: 'Download Bank Slip', color: '#722ED1' },
  { icon: <CheckCircleOutlined />, label: 'Confirm Payment', color: '#52C41A' },
  { icon: <FileDoneOutlined />, label: 'Download Voucher', color: '#13C2C2' },
];

export function PurchaseExpenseActionLegend() {
  return (
    <div className="bg-white border-b border-slate-200 px-5 py-1.5 flex items-center flex-wrap gap-x-5 gap-y-1 flex-shrink-0">
      {ITEMS.map((item) => (
        <span
          key={item.label}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
        >
          <span style={{ color: item.color, fontSize: 13 }}>{item.icon}</span>
          <Text type="secondary" style={{ fontSize: 11 }}>
            {item.label}
          </Text>
        </span>
      ))}
    </div>
  );
}