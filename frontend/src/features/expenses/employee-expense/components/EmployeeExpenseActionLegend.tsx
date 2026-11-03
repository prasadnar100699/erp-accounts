import { Typography } from 'antd';
import {
  EyeOutlined,
  FileTextOutlined,
  PlusOutlined,
  FileDoneOutlined,
} from '@ant-design/icons';

const { Text } = Typography;

const items = [
  { icon: <EyeOutlined />, label: 'View Details', color: '#64748B' },
  { icon: <FileTextOutlined />, label: 'Book Expense (disabled once booked)', color: '#722ED1' },
  { icon: <PlusOutlined />, label: 'Create Payment Voucher (claims: after booking)', color: '#1677FF' },
  { icon: <FileDoneOutlined />, label: 'Download Voucher', color: '#13C2C2' },
];

export function EmployeeExpenseActionLegend() {
  return (
    <div className="bg-white border-b border-slate-200 px-5 py-1.5 flex items-center flex-wrap gap-x-5 gap-y-1 flex-shrink-0">
      {items.map((item) => (
        <span
          key={item.label}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11 }}
        >
          <span style={{ color: item.color, fontSize: 13 }}>{item.icon}</span>
          <Text type="secondary" style={{ fontSize: 11 }}>{item.label}</Text>
        </span>
      ))}
    </div>
  );
}
