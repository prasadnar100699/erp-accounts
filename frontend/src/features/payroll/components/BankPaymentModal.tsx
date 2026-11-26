// src/features/payroll/components/BankPaymentModal.tsx
import React, { useEffect, useState } from 'react';
import {
  Modal, Form, Input, Select, InputNumber, Button, Table, Space,
  Alert, Spin, Row, Col, Typography, message,
} from 'antd';
import {
  SaveOutlined, BankOutlined, PlusOutlined, DeleteOutlined,
} from '@ant-design/icons';
import api from '@/lib/api';
import { bankPayrollApi } from '../api/bankPayrollApi';
import type { BankPayrollRow, BankPaymentLine } from '../types/bankPayroll.types';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';

const { Title, Text } = Typography;

interface AccountOption {
  id: string;
  code: string;
  name: string;
  allow_posting?: boolean;
  is_group?: boolean;
  balance?: number;
  currency?: string;
}

interface BankPaymentModalProps {
  open: boolean;
  row: BankPayrollRow | null;
  onClose: () => void;
  onSuccess?: () => void;
}

const money = (v: number) => formatCurrency(v);

const BankPaymentModal: React.FC<BankPaymentModalProps> = ({
  open,
  row,
  onClose,
  onSuccess,
}) => {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [accountsLoading, setAccountsLoading] = useState(true);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [lines, setLines] = useState<BankPaymentLine[]>([]);

  // Load COA
  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        setAccountsLoading(true);
        const fiscalPeriodId = Number(localStorage.getItem('current_fiscal_period_id'));
        const res = await api.get('/general-ledger/coa/flat', {
          params: { is_active: true, fiscal_period_id: fiscalPeriodId || undefined },
        });
        const list = (Array.isArray(res.data) ? res.data : res.data?.data || []).map(
          (a: any) => ({
            ...a,
            id: String(a.id),
            balance: Number(a.balance || 0),
          }),
        );
        setAccounts(list);
      } catch {
        message.error('Failed to load accounts');
        setAccounts([]);
      } finally {
        setAccountsLoading(false);
      }
    })();
  }, [open]);

  // Pre-fill form + lines when row opens and accounts are loaded.
  useEffect(() => {
    if (!open || accountsLoading || !row) return;

    const amount = Number(row.bank_amount || 0);
    const period = `${row.salary_month}/${row.salary_year}`;
    const narration = `Bank salary payment — ${row.employee_name} (${period})`;

    form.setFieldsValue({
      date: todayYmd(),
      reference: `SALBANK-${row.employee_code}-${row.salary_month}-${row.salary_year}`,
      narration,
    });

    const employeeCoaId = row.employee_coa_id
      ? String(row.employee_coa_id)
      : '';
    const payableAcc = employeeCoaId
      ? accounts.find((a) => a.id === employeeCoaId)
      : accounts.find(
          (a) =>
            a.name?.toLowerCase().includes('salary payable') &&
            a.name?.toLowerCase().includes(
              (row.employee_name || '').toLowerCase().split(' ')[0],
            ),
        );
    const drAccountId = payableAcc?.id || employeeCoaId || '';
    const drAccountCode = payableAcc?.code || '';
    const drAccountName =
      payableAcc?.name ||
      (drAccountId ? `Salary Payable — ${row.employee_name}` : '');

    setLines([
      {
        key: '1',
        drCr: 'Dr',
        accountId: drAccountId,
        accountName: drAccountName,
        accountCode: drAccountCode,
        amount,
        narration: `Salary payable — ${row.employee_name}`,
      },
      {
        key: '2',
        drCr: 'Cr',
        accountId: '',
        accountName: '',
        accountCode: '',
        amount,
        narration: 'Bank transfer',
      },
    ]);
  }, [open, row, accounts, accountsLoading, form]);

  const totalDebit = lines.reduce((s, l) => s + (l.drCr === 'Dr' ? l.amount : 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (l.drCr === 'Cr' ? l.amount : 0), 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

  const updateLine = (key: string, field: keyof BankPaymentLine, value: any) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
  };

  const handleAccountSelect = (key: string, accountId: string) => {
    const acc = accounts.find((a) => a.id === accountId);
    if (!acc) return;
    setLines((prev) =>
      prev.map((l) =>
        l.key === key
          ? {
              ...l,
              accountId: acc.id,
              accountCode: acc.code || '',
              accountName: acc.name || '',
            }
          : l,
      ),
    );
  };

  const addLine = () => {
    const newKey = String(Math.max(...lines.map((l) => Number(l.key) || 0)) + 1);
    setLines((prev) => [
      ...prev,
      {
        key: newKey,
        drCr: 'Dr',
        accountId: '',
        accountName: '',
        accountCode: '',
        amount: 0,
        narration: '',
      },
    ]);
  };

  const removeLine = (key: string) => {
    if (lines.length <= 2) {
      message.warning('At least 2 lines are required');
      return;
    }
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleSave = async () => {
    if (!row) {
      message.error('No employee selected for bank payment');
      return;
    }

    try {
      await form.validateFields();

      if (!isBalanced) {
        message.error('Debit and Credit must be equal');
        return;
      }

      if (lines.some((l) => !l.accountId || l.amount <= 0)) {
        message.error('Every journal line needs an account and amount greater than 0');
        return;
      }

      setLoading(true);

      const values = form.getFieldsValue();

      const bankLine = lines.find(
        (l) => l.drCr === 'Cr' && l.accountId,
      );

      if (!bankLine) {
        message.error('Please select the bank account');
        return;
      }

      const bankAccountId = Number(bankLine.accountId);

      const payload = {
        bankAccountId,
        amount: totalDebit,
        narration: values.narration?.trim() || '',
        date: values.date,
        lines: lines.map((l) => ({
          account_id: Number(l.accountId),
          debit: l.drCr === 'Dr' ? Number(l.amount) : 0,
          credit: l.drCr === 'Cr' ? Number(l.amount) : 0,
          line_narration: l.narration?.trim() || '',
        })),
      };

      console.log('[BankPaymentModal] Posting bank payment:', {
        salaryId: row.salary_id,
        payload,
      });

      const res = await bankPayrollApi.pay(
        row.salary_id,
        payload,
      );

      if (res.status === 'SUCCESS') {
        message.success(
          `Bank payment posted — Voucher ${
            res.voucherNumber || res.journalEntryId
          }`,
        );

        onSuccess?.();
        onClose();
      } else {
        message.error(
          (res as any).error || 'Bank payment failed',
        );
      }
    } catch (err: any) {
      console.error('[BankPaymentModal] Payment error:', err);

      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.detail ||
        err?.message ||
        'Bank payment failed';

      message.error(
        typeof msg === 'object'
          ? JSON.stringify(msg)
          : msg,
      );
    } finally {
      setLoading(false);
    }
  };

  const columns = [
    {
      title: 'Sr.',
      width: 50,
      render: (_: any, __: any, i: number) => i + 1,
    },
    {
      title: 'Dr/Cr',
      width: 80,
      render: (_: any, record: BankPaymentLine) => (
        <Select
          value={record.drCr}
          onChange={(v) => updateLine(record.key, 'drCr', v)}
          style={{ width: '100%' }}
        >
          <Select.Option value="Dr">Dr</Select.Option>
          <Select.Option value="Cr">Cr</Select.Option>
        </Select>
      ),
    },
    {
      title: 'Particulars (Account)',
      width: 380,
      render: (_: any, record: BankPaymentLine) => (
        <Select
          showSearch
          value={record.accountId || undefined}
          onChange={(v) => handleAccountSelect(record.key, v)}
          placeholder="Select account"
          filterOption={(input, option) =>
            String(option?.label ?? '').toLowerCase().includes(input.toLowerCase())
          }
          style={{ width: '100%' }}
          options={accounts
            .filter((a) => a.allow_posting && !a.is_group)
            .map((a) => ({
              value: a.id,
              label: `${a.code || ''} - ${a.name}`,
            }))}
        />
      ),
    },
    {
      title: 'Debit',
      width: 130,
      align: 'right' as const,
      render: (_: any, record: BankPaymentLine) => (
        <InputNumber
          min={0}
          precision={2}
          value={record.drCr === 'Dr' ? record.amount : 0}
          disabled={record.drCr !== 'Dr'}
          onChange={(v) => {
            if (record.drCr === 'Dr') updateLine(record.key, 'amount', Number(v) || 0);
          }}
          style={{ width: '100%' }}
        />
      ),
    },
    {
      title: 'Credit',
      width: 130,
      align: 'right' as const,
      render: (_: any, record: BankPaymentLine) => (
        <InputNumber
          min={0}
          precision={2}
          value={record.drCr === 'Cr' ? record.amount : 0}
          disabled={record.drCr !== 'Cr'}
          onChange={(v) => {
            if (record.drCr === 'Cr') updateLine(record.key, 'amount', Number(v) || 0);
          }}
          style={{ width: '100%' }}
        />
      ),
    },
    {
      title: 'Narration',
      render: (_: any, record: BankPaymentLine) => (
        <Input
          value={record.narration}
          onChange={(e) => updateLine(record.key, 'narration', e.target.value)}
          placeholder="Line narration"
        />
      ),
    },
    {
      title: '',
      width: 48,
      render: (_: any, record: BankPaymentLine) =>
        lines.length > 2 ? (
          <Button
            type="text"
            danger
            icon={<DeleteOutlined />}
            onClick={() => removeLine(record.key)}
          />
        ) : null,
    },
  ];

  const canSave =
    !loading &&
    !accountsLoading &&
    !!row &&
    isBalanced &&
    lines.length >= 2 &&
    lines.every(
      (l) => l.accountId && l.amount > 0,
    );

  if (!open || !row) return null;

  return (
    <Modal
      title={
        <Space>
          <BankOutlined />
          <span>
            Bank Payment — {row.employee_name} ({row.employee_code})
          </span>
        </Space>
      }
      open={open}
      onCancel={onClose}
      width={1100}
      footer={[
        <Button key="cancel" onClick={onClose}>
          Cancel
        </Button>,
        <Button
          key="save"
          type="primary"
          icon={<SaveOutlined />}
          loading={loading}
          disabled={!canSave}
          onClick={handleSave}
        >
          Post Bank Payment
        </Button>,
      ]}
      maskClosable={false}
      destroyOnClose
    >
      <Spin spinning={accountsLoading || loading}>
        <Form form={form} layout="vertical">
          <Row gutter={16}>
            <Col span={6}>
              <Form.Item
                label="Date"
                name="date"
                rules={[{ required: true, message: 'Date is required' }]}
              >
                <Input type="date" />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Employee">
                <Input
                  value={`${row.employee_name} (${row.employee_code})`}
                  readOnly
                  style={{ background: '#fafafa' }}
                />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Period">
                <Input
                  value={`${row.salary_month}/${row.salary_year}`}
                  readOnly
                  style={{ background: '#fafafa' }}
                />
              </Form.Item>
            </Col>
            <Col span={6}>
              <Form.Item label="Bank Amount">
                <Input
                  value={money(row.bank_amount)}
                  readOnly
                  style={{ background: '#fafafa', fontWeight: 600 }}
                />
              </Form.Item>
            </Col>
          </Row>

          <Form.Item label="Reference" name="reference">
            <Input placeholder="Reference" />
          </Form.Item>

          <Form.Item
            label="Narration"
            name="narration"
            rules={[{ required: true, message: 'Narration is required' }]}
          >
            <Input.TextArea rows={2} />
          </Form.Item>

          {!isBalanced && totalDebit > 0 && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 12 }}
              message="Out of balance"
              description={
                <div>
                  Debit: {money(totalDebit)} | Credit: {money(totalCredit)} | Diff:{' '}
                  {money(Math.abs(totalDebit - totalCredit))}
                </div>
              }
            />
          )}

          <Title level={5} style={{ margin: '8px 0 12px' }}>
            Journal Lines
          </Title>

          <Table
            columns={columns}
            dataSource={lines}
            pagination={false}
            size="middle"
            rowKey="key"
            scroll={{ x: true }}
          />

          <div style={{ marginTop: 16, textAlign: 'right' }}>
            <Space size="large">
              <div>
                <Text strong>Total Debit</Text>
                <div style={{ fontSize: 20, color: '#52c41a', fontWeight: 600 }}>
                  {money(totalDebit)}
                </div>
              </div>
              <div>
                <Text strong>Total Credit</Text>
                <div style={{ fontSize: 20, color: '#f5222d', fontWeight: 600 }}>
                  {money(totalCredit)}
                </div>
              </div>
            </Space>
          </div>

          <div style={{ marginTop: 16, textAlign: 'right' }}>
            <Button type="dashed" icon={<PlusOutlined />} onClick={addLine}>
              Add Line
            </Button>
          </div>
        </Form>
      </Spin>
    </Modal>
  );
};

export default BankPaymentModal;