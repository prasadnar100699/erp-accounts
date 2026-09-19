// src/features/payroll/components/PeriodDetailsModal.tsx
import React from 'react';
import { Modal, Descriptions, Tag, Typography } from 'antd';
import type { BankPeriodSummary } from '../api/bankPayrollApi';

const { Text } = Typography;

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const money = (v?: number) =>
  (v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

interface Props {
  open: boolean;
  period: BankPeriodSummary | null;
  onClose: () => void;
}

/**
 * Read-only "View Totals" modal for a payroll period.
 * Replaces the old wide period table (Base / Allowances / Deductions /
 * Net / Cash / Bank columns) with grouped Descriptions.
 */
const PeriodDetailsModal: React.FC<Props> = ({ open, period, onClose }) => {
  if (!period) return null;

  const title = `${MONTH_NAMES[period.salary_month]} ${period.salary_year} — Totals`;

  return (
    <Modal
      title={title}
      open={open}
      onCancel={onClose}
      footer={null}
      width={760}
      destroyOnClose
    >
      <div style={{ marginBottom: 16, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <Tag>{period.entries} employees</Tag>
        <Tag color="warning">{period.pending} pending</Tag>
        <Tag color="processing">{period.ready} ready to pay</Tag>
        <Tag color="success">{period.paid} paid</Tag>
      </div>

      <Descriptions
        title="Earnings"
        size="small"
        column={2}
        bordered
        style={{ marginBottom: 16 }}
      >
        <Descriptions.Item label="Base Salary">{money(period.base_salary)}</Descriptions.Item>
        <Descriptions.Item label="Payable Base">{money(period.payable_base_salary)}</Descriptions.Item>
        <Descriptions.Item label="Transport Allowance">{money(period.transport_allowance)}</Descriptions.Item>
        <Descriptions.Item label="Payable Transport">{money(period.payable_transport_allowance)}</Descriptions.Item>
        <Descriptions.Item label="Family Allowance">{money(period.family_allowance)}</Descriptions.Item>
        <Descriptions.Item label="Payable Family">{money(period.payable_family_allowance)}</Descriptions.Item>
        <Descriptions.Item label="Housing Allowance">{money(period.housing_allowance)}</Descriptions.Item>
        <Descriptions.Item label="Payable Housing">{money(period.payable_housing_allowance)}</Descriptions.Item>
        <Descriptions.Item label="Overtime Amount">{money(period.overtime_amount)}</Descriptions.Item>
        <Descriptions.Item label="Gross Salary">
          <Text strong>{money(period.gross_salary)}</Text>
        </Descriptions.Item>
      </Descriptions>

      <Descriptions
        title="Deductions"
        size="small"
        column={2}
        bordered
        style={{ marginBottom: 16 }}
      >
        <Descriptions.Item label="Pension">{money(period.pension)}</Descriptions.Item>
        <Descriptions.Item label="Taxable Salary">{money(period.taxable_salary)}</Descriptions.Item>
        <Descriptions.Item label="Employee Social Security (INSSQT)">
          {money(period.employee_social_security)}
        </Descriptions.Item>
        <Descriptions.Item label="Employer Social Security (INSSQP)">
          {money(period.employer_social_security)}
        </Descriptions.Item>
        <Descriptions.Item label="IPR Tax">{money(period.ipr_tax)}</Descriptions.Item>
        <Descriptions.Item label="Monthly Recovery">
          {money(period.monthly_recovery_amount)}
        </Descriptions.Item>
      </Descriptions>

      <Descriptions title="Net & Payment" size="small" column={2} bordered>
        <Descriptions.Item label="Net Salary">{money(period.net_salary)}</Descriptions.Item>
        <Descriptions.Item label="Rounded Salary">
          <Text strong>{money(period.rounded_salary)}</Text>
        </Descriptions.Item>
        <Descriptions.Item label="Cash Payment">{money(period.cash_payment)}</Descriptions.Item>
        <Descriptions.Item label="Bank Transfer">{money(period.bank_transfer)}</Descriptions.Item>
        <Descriptions.Item label="Bank Amount" span={2}>
          <Text strong>{money(period.bank_amount)}</Text>
        </Descriptions.Item>
      </Descriptions>
    </Modal>
  );
};

export default PeriodDetailsModal;