import { Typography } from 'antd';
import { EyeOutlined, FileTextOutlined, PlusOutlined, FileDoneOutlined } from '@ant-design/icons';

const { Text } = Typography;

const items = [
  { icon: <EyeOutlined />, label: 'View details', color: '#64748B' },
  { icon: <FileTextOutlined />, label: 'Book expense (disabled once booked)', color: '#722ED1' },
  { icon: <PlusOutlined />, label: 'Create payment voucher directly or after booking', color: '#1677FF' },
  { icon: <FileDoneOutlined />, label: 'Voucher print preview', color: '#13C2C2' },
];

export function EmployeeExpenseActionLegend() {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      {items.map((i) => (
        <span key={i.label} style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <span style={{ color: i.color }}>{i.icon}</span>
          <Text style={{ fontSize: 12 }}>{i.label}</Text>
        </span>
      ))}
    </div>
  );
}