// src/features/payables/purchase-expense/components/PurchaseExpenseActionLegend.tsx
import { Typography } from 'antd';
import {
  EyeOutlined,
  PlusOutlined,
  FileTextOutlined,
  FileDoneOutlined,
} from '@ant-design/icons';

const { Text } = Typography;

const ACTION_ITEMS = [
  { icon: <EyeOutlined />, label: 'View Details', color: '#64748B' },
  { icon: <FileTextOutlined />, label: 'Book Expense', color: '#722ED1' },
  { icon: <PlusOutlined />, label: 'Book Payment', color: '#1677FF' },
  { icon: <FileDoneOutlined />, label: 'Voucher Print Preview', color: '#13C2C2' },
];

const STATUS_ITEMS = [
  { label: 'Completed', color: '#52C41A' },
  { label: 'In Progress', color: '#1677FF' },
  { label: 'Not Started', color: '#D9D9D9' },
  { label: 'Cancelled', color: '#FF4D4F' },
];

export function PurchaseExpenseActionLegend() {
  return (
    <div className="bg-white border-b border-slate-200 px-5 py-1.5 flex items-center flex-wrap gap-x-6 gap-y-1 flex-shrink-0">
      {/* Actions */}
      {ACTION_ITEMS.map((item) => (
        <span
          key={item.label}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 11,
          }}
        >
          <span
            style={{
              color: item.color,
              fontSize: 13,
              display: 'inline-flex',
              alignItems: 'center',
            }}
          >
            {item.icon}
          </span>

          <Text type="secondary" style={{ fontSize: 11 }}>
            {item.label}
          </Text>
        </span>
      ))}

      {/* Divider */}
      <span
        style={{
          width: 1,
          height: 16,
          background: '#E2E8F0',
          display: 'inline-block',
        }}
      />

      {/* Status Colors */}
      <span
        style={{
          fontSize: 11,
          fontWeight: 500,
          color: '#475569',
          whiteSpace: 'nowrap',
        }}
      >
        Status:
      </span>

      {STATUS_ITEMS.map((item) => (
        <span
          key={item.label}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 4,
            fontSize: 11,
            whiteSpace: 'nowrap',
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: '50%',
              display: 'inline-block',
              background: item.color,
              flexShrink: 0,
            }}
          />

          <Text type="secondary" style={{ fontSize: 11 }}>
            {item.label}
          </Text>
        </span>
      ))}
    </div>
  );
}