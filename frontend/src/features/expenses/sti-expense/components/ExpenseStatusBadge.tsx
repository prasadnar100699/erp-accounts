// src/features/expense/components/ExpenseStatusBadge.tsx
import React from 'react';
import { Tag } from 'antd';
import type { PaymentStatus } from '../types/expense.types';

const STATUS_COLOR: Record<PaymentStatus, string> = {
  PAID: 'green',
  PENDING: 'orange',
  CANCELLED: 'red',
};

interface ExpenseStatusBadgeProps {
  status: PaymentStatus;
}

const ExpenseStatusBadge: React.FC<ExpenseStatusBadgeProps> = ({ status }) => (
  <Tag color={STATUS_COLOR[status]}>{status}</Tag>
);

export default ExpenseStatusBadge;