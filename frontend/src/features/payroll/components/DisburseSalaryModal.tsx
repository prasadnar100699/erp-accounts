import React, { useState } from 'react';
import { Modal, Space, Typography, message, Alert } from 'antd';
import { DollarOutlined } from '@ant-design/icons';
import { payrollApi } from '../api/payrollApi';
import type { PendingSalaryRow } from '../types/payroll.types';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;

interface Props {
  open: boolean;
  record: PendingSalaryRow | null;
  onClose: () => void;
  onSuccess: () => void;
}

const DisburseSalaryModal: React.FC<Props> = ({ open, record, onClose, onSuccess }) => {
  const [loading, setLoading] = useState(false);

  const handleOk = async () => {
    if (!record) return;
    setLoading(true);
    try {
      const res = await payrollApi.pay(record.salary_id);
      if (res.status === 'SUCCESS') {
        message.success(
          `Salary disbursed — Voucher ${res.voucherNumber || res.journalEntryId}`,
        );
        onSuccess();
        onClose();
      } else {
        message.error(res.error || 'Payment posting failed');
      }
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to post salary payment');
    } finally {
      setLoading(false);
    }
  };

  if (!record) return null;

  const net = Number(record.net_salary || 0);

  return (
    <Modal
      title={
        <Space>
          <DollarOutlined />
          Disburse Salary
        </Space>
      }
      open={open}
      onCancel={onClose}
      onOk={handleOk}
      okText="Post Payment"
      confirmLoading={loading}
      destroyOnClose
      width={480}
    >
      <Alert
        type="info"
        showIcon
        style={{ marginBottom: 16 }}
        message="This will create the payment journal (Dr Salary Payable → Cr Bank)"
      />

      <div style={{ marginBottom: 16 }}>
        <Text strong>{record.employee_name}</Text>
        <br />
        <Text type="secondary">
          {record.employee_code} · {record.salary_month}/{record.salary_year}
        </Text>
      </div>

      <div style={{ marginBottom: 16 }}>
        <Text type="secondary">Net Payable</Text>
        <div style={{ fontSize: 22, fontWeight: 700 }}>
          {formatCurrency(net)}
        </div>
      </div>

      <div>
        <Text type="secondary">Payment Mode</Text>
        <div style={{ marginTop: 4 }}>
          <Text strong>Bank Transfer</Text>
        </div>
      </div>
    </Modal>
  );
};

export default DisburseSalaryModal;