// src/features/expense/components/ExpenseDetailsDrawer.tsx
import React from 'react';
import { Drawer, Descriptions, Typography, Space, Button, Divider } from 'antd';
import dayjs from 'dayjs';
import ExpenseStatusBadge from './ExpenseStatusBadge';
import type { SIExpense } from '../types/expense.types';

const { Title, Text } = Typography;

const currency = (v: number) =>
  v.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface ExpenseDetailsDrawerProps {
  open: boolean;
  expense: SIExpense | null;
  onClose: () => void;
}

const ExpenseDetailsDrawer: React.FC<ExpenseDetailsDrawerProps> = ({ open, expense, onClose }) => {
  if (!expense) return null;

  return (
    <Drawer
      title={
        <Space direction="vertical" size={2}>
          <Text type="secondary" style={{ fontSize: 12 }}>
            SI Expense
          </Text>
          <Title level={5} style={{ margin: 0 }}>
            {expense.expenseNo}
          </Title>
        </Space>
      }
      width={700}
      open={open}
      onClose={onClose}
      extra={<ExpenseStatusBadge status={expense.paymentStatus} />}
      footer={
        <Space style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <Button onClick={onClose}>Close</Button>
        </Space>
      }
    >
      <Title level={5}>General Information</Title>
      <Descriptions column={2} size="small" bordered style={{ marginBottom: 24 }}>
        <Descriptions.Item label="Expense Number" span={1}>{expense.expenseNo}</Descriptions.Item>
        <Descriptions.Item label="Sales Invoice" span={1}>{expense.salesInvoiceNo}</Descriptions.Item>
        <Descriptions.Item label="Client" span={1}>{expense.clientName}</Descriptions.Item>
        <Descriptions.Item label="Contact Person" span={1}>{expense.contactPerson}</Descriptions.Item>
        <Descriptions.Item label="Expense Amount" span={1}>
          <Text strong>AED {currency(expense.expenseAmount)}</Text>
        </Descriptions.Item>
        <Descriptions.Item label="Expense Type" span={1}>{expense.expenseType || '—'}</Descriptions.Item>
        <Descriptions.Item label="Company" span={2}>{expense.sourceSystem || '—'}</Descriptions.Item>
      </Descriptions>

      <Divider style={{ margin: '16px 0' }} />

      <Title level={5}>Payment Information</Title>
      <Descriptions column={2} size="small" bordered style={{ marginBottom: 24 }}>
        <Descriptions.Item label="Payment Date" span={1}>
          {expense.paymentDate ? dayjs(expense.paymentDate).format('DD-MMM-YYYY') : '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Confirmed By" span={1}>{expense.paidByName || '—'}</Descriptions.Item>
        <Descriptions.Item label="Receipt Number" span={1}>{expense.receiptNo || '—'}</Descriptions.Item>
        <Descriptions.Item label="Remarks" span={1}>{expense.remarks || '—'}</Descriptions.Item>
      </Descriptions>

      <Divider style={{ margin: '16px 0' }} />

      <Title level={5}>System Information</Title>
      <Descriptions column={2} size="small" bordered>
        <Descriptions.Item label="Created At" span={1}>
          {expense.createdAt ? dayjs(expense.createdAt).format('DD-MMM-YYYY HH:mm') : '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Updated At" span={1}>
          {expense.updatedAt ? dayjs(expense.updatedAt).format('DD-MMM-YYYY HH:mm') : '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Source System" span={2}>{expense.sourceSystem || '—'}</Descriptions.Item>
      </Descriptions>
    </Drawer>
  );
};

export default ExpenseDetailsDrawer;