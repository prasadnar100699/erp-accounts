// src/features/expense/components/stiExpenseAccountingDrawer.tsx
//
// Phase 1: component scaffold only. Not wired to any button yet -- Prepare
// Accounting stays disabled on STIExpenses.tsx. Future phases will use this
// drawer to create Voucher / Journal / GL Entry from a confirmed expense.

import React from 'react';
import { Drawer, Typography, Space, Button, Empty } from 'antd';
import type { SIExpense } from '../types/expense.types';

const { Title, Text } = Typography;

interface ExpenseAccountingDrawerProps {
  open: boolean;
  expense: SIExpense | null;
  onClose: () => void;
}

const ExpenseAccountingDrawer: React.FC<ExpenseAccountingDrawerProps> = ({ open, expense, onClose }) => {
  if (!expense) return null;

  return (
    <Drawer
      title={
        <Space direction="vertical" size={2}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            Prepare Accounting
          </Text>
          <Title level={5} style={{ margin: 0 }}>
            {expense.expenseNo}
          </Title>
        </Space>
      }
      width={700}
      open={open}
      onClose={onClose}
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>Close</Button>
        </Space>
      }
    >
      <Empty description="Available in next release" />
    </Drawer>
  );
};

export default ExpenseAccountingDrawer;