// src/features/expense/components/ExpenseStatistics.tsx
import React from 'react';
import { Row, Col, Card, Space, Typography } from 'antd';
import { CheckCircleOutlined, CalendarOutlined, DollarOutlined, ClockCircleOutlined } from '@ant-design/icons';
import type { ExpenseStatistics as ExpenseStatisticsType } from '../types/expense.types';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

const { Text } = Typography;

const currency = (v: number) =>
  formatCurrencyFromMaster(v);

interface ExpenseStatisticsProps {
  data?: ExpenseStatisticsType;
}

const StatCard: React.FC<{ icon: React.ReactNode; label: string; value: React.ReactNode }> = ({
  icon,
  label,
  value,
}) => (
  <Card size="small" style={{ borderRadius: 8 }} styles={{ body: { padding: '8px 12px' } }}>
    <Space size={8} align="center">
      {icon}
      <div>
        <Text type="secondary" style={{ fontSize: 12 }}>{label}</Text>
        <div style={{ fontSize: 16, fontWeight: 600, lineHeight: 1.2 }}>{value}</div>
      </div>
    </Space>
  </Card>
);

const ExpenseStatistics: React.FC<ExpenseStatisticsProps> = ({ data }) => (
  <Row gutter={8} style={{ marginBottom: 8 }}>
    <Col span={6}>
      <StatCard
        icon={<CheckCircleOutlined style={{ color: '#52c41a', fontSize: 16 }} />}
        label="Confirmed Payments"
        value={data?.confirmedPayments ?? 0}
      />
    </Col>
    <Col span={6}>
      <StatCard
        icon={<CalendarOutlined style={{ color: '#1677ff', fontSize: 16 }} />}
        label="Today's Expenses"
        value={data?.todaysExpenses ?? 0}
      />
    </Col>
    <Col span={6}>
      <StatCard
        icon={<DollarOutlined style={{ color: '#1677ff', fontSize: 16 }} />}
        label="Total Expense Amount"
        value={currency(data?.totalExpenseAmount ?? 0)}
      />
    </Col>
    <Col span={6}>
      <StatCard
        icon={<ClockCircleOutlined style={{ color: '#fa8c16', fontSize: 16 }} />}
        label="Pending Accounting"
        value={data?.pendingAccounting ?? 0}
      />
    </Col>
  </Row>
);

export default ExpenseStatistics;