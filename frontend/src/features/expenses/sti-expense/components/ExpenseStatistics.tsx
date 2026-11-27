// src/features/expenses/sti-expense/components/ExpenseStatistics.tsx
import React from 'react';
import { Row, Col, Card, Typography } from 'antd';
import type { ExpenseStatistics as ExpenseStatisticsType } from '../types/expense.types';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';

const { Text } = Typography;

const currency = (v: number) => formatCurrencyFromMaster(v);

interface ExpenseStatisticsProps {
  data?: ExpenseStatisticsType;
}

const KpiCard: React.FC<{ label: string; value: React.ReactNode; color: string }> = ({
  label,
  value,
  color,
}) => (
  <Col xs={12} md={6}>
    <Card
      size="small"
      style={{ borderRadius: 8, borderLeft: `3px solid ${color}` }}
      styles={{ body: { padding: '8px 12px' } }}
    >
      <Text type="secondary" style={{ fontSize: 12 }}>
        {label}
      </Text>
      <div style={{ fontSize: 16, fontWeight: 600 }}>{value}</div>
    </Card>
  </Col>
);

const ExpenseStatistics: React.FC<ExpenseStatisticsProps> = ({ data }) => (
  <Row gutter={8} style={{ marginBottom: 4 }}>
    <KpiCard
      label="Confirmed Payments"
      value={data?.confirmedPayments ?? 0}
      color="#52c41a"
    />
    <KpiCard
      label="Today's Expenses"
      value={data?.todaysExpenses ?? 0}
      color="#722ed1"
    />
    <KpiCard
      label="Total Expense Amount"
      value={currency(data?.totalExpenseAmount ?? 0)}
      color="#1677ff"
    />
    <KpiCard
      label="Pending Accounting"
      value={data?.pendingAccounting ?? 0}
      color="#f5222d"
    />
  </Row>
);

export default ExpenseStatistics;