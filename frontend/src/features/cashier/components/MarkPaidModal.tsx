// src/features/cashier/components/MarkPaidModal.tsx
import React from 'react';
import { Modal, Descriptions, Button, Space, Typography } from 'antd';
import { CheckCircleOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import type { SIExpense } from '../types/cashier.types';

const { Text } = Typography;

interface MarkPaidModalProps {
  open: boolean;
  expense: SIExpense | null;
  paymentDate: dayjs.Dayjs;
  remarks: string;
  loading?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const currency = (v: number) =>
  v.toLocaleString('en-AE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const MarkPaidModal: React.FC<MarkPaidModalProps> = ({
  open,
  expense,
  paymentDate,
  remarks,
  loading,
  onCancel,
  onConfirm,
}) => {
  if (!expense) return null;

  return (
    <Modal
      title={
        <Space size={8}>
          <CheckCircleOutlined style={{ color: '#52c41a' }} />
          Confirm Payment
        </Space>
      }
      open={open}
      onCancel={onCancel}
      width={480}
      footer={[
        <Button key="cancel" onClick={onCancel} disabled={loading}>
          Cancel
        </Button>,
        <Button key="confirm" type="primary" loading={loading} onClick={onConfirm}>
          Confirm Payment
        </Button>,
      ]}
    >
      <Text type="secondary" style={{ display: 'block', marginBottom: 16 }}>
        Please review the details before confirming this payment. This action cannot be undone.
      </Text>
      <Descriptions column={1} size="small" bordered>
        <Descriptions.Item label="Expense No">{expense.expenseNo}</Descriptions.Item>
        <Descriptions.Item label="Sales Invoice">{expense.salesInvoice}</Descriptions.Item>
        <Descriptions.Item label="Client">{expense.client}</Descriptions.Item>
        <Descriptions.Item label="Expense Amount">
          <Text strong>AED {currency(expense.expenseAmount)}</Text>
        </Descriptions.Item>
        <Descriptions.Item label="Payment Date">
          {paymentDate ? paymentDate.format('DD-MMM-YYYY') : '—'}
        </Descriptions.Item>
        <Descriptions.Item label="Remarks">{remarks || '—'}</Descriptions.Item>
      </Descriptions>
    </Modal>
  );
};

export default MarkPaidModal;
