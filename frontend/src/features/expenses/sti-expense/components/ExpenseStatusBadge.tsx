// src/features/expenses/sti-expense/components/ExpenseStatusBadge.tsx
import React from 'react';
import { Tag } from 'antd';
import type { PaymentStatus } from '../types/expense.types';

const STATUS_COLOR: Record<PaymentStatus, string> = {
  PAID: 'green',
  PENDING: 'orange',
  CANCELLED: 'red',
};

const TAG_STYLE: React.CSSProperties = {
  margin: 0,
  fontSize: 11,
  lineHeight: '18px',
  padding: '0 6px',
  fontWeight: 500,
};

interface ExpenseStatusBadgeProps {
  status: PaymentStatus;
}

const ExpenseStatusBadge: React.FC<ExpenseStatusBadgeProps> = ({ status }) => (
  <Tag color={STATUS_COLOR[status]} style={TAG_STYLE}>
    {status}
  </Tag>
);

export default ExpenseStatusBadge;