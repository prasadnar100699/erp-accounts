import React, { useState } from 'react';
import { Modal, Radio, Space, Typography, message, Alert } from 'antd';
import { DollarOutlined } from '@ant-design/icons';
import { payrollApi } from '../api/payrollApi';
import type { PendingSalaryRow } from '../types/payroll.types';

const { Text } = Typography;

interface Props {
  open: boolean;
  record: PendingSalaryRow | null;
  onClose: () => void;
  onSuccess: () => void;
}

const DisburseSalaryModal: React.FC<Props> = ({ open, record, onClose, onSuccess }) => {
  const [paymentMode, setPaymentMode] = useState<'BANK' | 'CASH'>('BANK');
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
        message="This will create the payment journal (Dr Salary Payable → Cr Bank/Cash)"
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
          {net.toLocaleString('en-IN', { minimumFractionDigits: 2 })}
        </div>
      </div>

      <div>
        <Text strong style={{ display: 'block', marginBottom: 8 }}>
          Payment Mode
        </Text>
        <Radio.Group
          value={paymentMode}
          onChange={(e) => setPaymentMode(e.target.value)}
          optionType="button"
          buttonStyle="solid"
        >
          <Radio.Button value="BANK">Bank Transfer</Radio.Button>
          <Radio.Button value="CASH">Cash</Radio.Button>
        </Radio.Group>
      </div>
    </Modal>
  );
};

export default DisburseSalaryModal;