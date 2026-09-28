import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Form,
  Input,
  Select,
  InputNumber,
  Button,
  Table,
  Space,
  Alert,
  Spin,
  Tooltip,
  Row,
  Col,
  Typography,
  message,
} from 'antd';
import {
  SaveOutlined,
  CalendarOutlined,
  PlusOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '@/lib/api';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import CreateCoaAccountModal, {
  type CreatedCoaAccount,
} from '@/components/coa/CreateCoaAccountModal';

const { Title, Text } = Typography;

const formatBalance = (balance: number, currency: string) => {
  const absValue = Math.abs(balance);
  return `${balance < 0 ? '-' : ''}${currency} ${absValue.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

type JournalLine = {
  key: string;
  drCr: 'Dr' | 'Cr';
  accountId: string;
  accountName: string;
  accountCode: string;
  amount: number;
  narration: string;
};

type AccountOption = {
  id: string;
  code: string;
  name: string;
  type: string;
  currency?: string;
  allow_posting?: boolean;
  is_group?: boolean;
  balance?: number;
};

interface Props {
  open: boolean;
  expense: PurchaseExpense | null;
  onClose: () => void;
  onSuccess?: () => void;
}

const emptyLine = (key: string, drCr: 'Dr' | 'Cr', amount = 0): JournalLine => ({
  key,
  drCr,
  accountId: '',
  accountName: '',
  accountCode: '',
  amount,
  narration: '',
});

export default function PurchaseExpenseBookPaymentModal({
  open,
  expense,
  onClose,
  onSuccess,
}: Props) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [lines, setLines] = useState<JournalLine[]>([
    emptyLine('1', 'Dr'),
    emptyLine('2', 'Cr'),
  ]);
  const inputRefs = useRef<any[]>([]);

  // Create COA
  const [coaOpen, setCoaOpen] = useState(false);
  const [coaLineKey, setCoaLineKey] = useState<string | null>(null);

  const expected = Number(
    expense?.outstandingAmountLocal ??
      expense?.amountLocal ??
      expense?.outstandingAmount ??
      expense?.amount ??
      0,
  );
  const localCurrency = expense?.localCurrency || 'BIF';

  const totalDebit = lines.reduce(
    (sum, l) => sum + (l.drCr === 'Dr' ? Number(l.amount) : 0),
    0,
  );
  const totalCredit = lines.reduce(
    (sum, l) => sum + (l.drCr === 'Cr' ? Number(l.amount) : 0),
    0,
  );
  const difference = totalDebit - totalCredit;
  const isBalanced =
    Math.abs(difference) < 0.01 && Math.abs(totalDebit - expected) < 0.01;

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    setAccountsError(null);
    try {
      const fiscalPeriodId = Number(
        localStorage.getItem('current_fiscal_period_id'),
      );
      const res = await api.get('/general-ledger/coa/flat', {
        params: {
          is_active: true,
          fiscal_period_id: fiscalPeriodId || undefined,
        },
      });
      const raw = Array.isArray(res.data) ? res.data : res.data?.data ?? [];
      setAccounts(
        raw
          .filter(
            (a: AccountOption) => a.allow_posting !== false && !a.is_group,
          )
          .map((a: any) => ({
            ...a,
            id: String(a.id),
            balance: Number(a.balance || 0),
            currency: a.currency || localCurrency,
          })),
      );
    } catch {
      setAccounts([]);
      setAccountsError('Failed to load accounts');
      message.error('Failed to load posting ledgers');
    } finally {
      setAccountsLoading(false);
    }
  }, [localCurrency]);

  // Init when modal opens
  useEffect(() => {
    if (!open || !expense) return;

    const amt = expected;
    form.setFieldsValue({
      date: expense.date
        ? dayjs(expense.date).format('YYYY-MM-DD')
        : dayjs().format('YYYY-MM-DD'),
      voucherNo: 'PE-PAY-XXXX',
      reference: expense.invoiceNumber || expense.invoiceOrVoucherNumber || '',
      narration: `Purchase Expense payment - ${
        expense.invoiceNumber || expense.expenseId
      }${expense.supportingAccountName ? ` / ${expense.supportingAccountName}` : ''}`,
    });

    setLines([emptyLine('1', 'Dr', amt), emptyLine('2', 'Cr', amt)]);
  }, [open, expense]);

  // Load COA
  useEffect(() => {
    if (!open) return;
    loadAccounts();
  }, [open, loadAccounts]);

  const updateLine = (key: string, patch: Partial<JournalLine>) => {
    setLines((prev) =>
      prev.map((l) => (l.key === key ? { ...l, ...patch } : l)),
    );
  };

  const addLine = () => {
    const newKey = String(Date.now());
    setLines((prev) => [...prev, emptyLine(newKey, 'Dr')]);
  };

  const removeLine = (key: string) => {
    if (lines.length <= 2) {
      message.warning('At least 2 lines are required');
      return;
    }
    setLines((prev) => prev.filter((l) => l.key !== key));
  };

  const handleAccountSelect = (key: string, accountId: string) => {
    const acc = accounts.find((a) => a.id === accountId);
    updateLine(key, {
      accountId,
      accountName: acc?.name || '',
      accountCode: acc?.code || '',
    });
  };

  const openCreateCoa = (lineKey: string) => {
    setCoaLineKey(lineKey);
    setCoaOpen(true);
  };

  const handleCoaCreated = async (account: CreatedCoaAccount) => {
    await loadAccounts();
    if (coaLineKey) {
      updateLine(coaLineKey, {
        accountId: String(account.id),
        accountName: account.name,
        accountCode: account.code,
      });
    }
    setCoaLineKey(null);
  };

  const handleSave = async () => {
    if (!expense) return;

    try {
      await form.validateFields();
    } catch {
      return;
    }

    if (!isBalanced) {
      message.error(
        `Lines must balance and total ${expected.toFixed(2)} ${localCurrency}`,
      );
      return;
    }
    if (lines.some((l) => !l.accountId || Number(l.amount) <= 0)) {
      message.error('Every line needs a ledger and amount > 0');
      return;
    }

    const fiscalPeriodId = Number(
      localStorage.getItem('current_fiscal_period_id'),
    );
    if (!fiscalPeriodId) {
      message.error('Select an open fiscal period first');
      return;
    }

    const values = form.getFieldsValue();
    setLoading(true);

    try {
      const creditLine = lines.find((l) => l.drCr === 'Cr') || lines[1];
      const userId =
        Number(JSON.parse(localStorage.getItem('user') || '{}').id) || 1;

      const paymentMode = (expense.paymentMethod || 'BANK')
        .toUpperCase()
        .includes('CHEQUE')
        ? 'CHEQUE'
        : 'BANK_TRANSFER';

      const paymentPayload = {
        expense_id: Number(expense.expenseId),
        payment_mode: paymentMode,
        ledger_account_id: Number(creditLine.accountId),
        reference_no: values.reference || undefined,
        narration: values.narration,
        fiscal_period_id: fiscalPeriodId,
        created_by: userId,
        lines: lines.map((l) => ({
          account_id: Number(l.accountId),
          debit: l.drCr === 'Dr' ? Number(l.amount) : 0,
          credit: l.drCr === 'Cr' ? Number(l.amount) : 0,
          line_narration: l.narration || values.narration || '',
        })),
      };

      const payRes = await api.post(
        '/purchase-expense-payments',
        paymentPayload,
      );
      const paymentId = payRes.data?.payment_id ?? payRes.data?.id ?? null;

      if (payRes.data?.success === false && payRes.data?.already_exists) {
        message.warning(
          `Payment already exists (ID: ${payRes.data.payment_id})`,
        );
        onSuccess?.();
        onClose();
        return;
      }

      message.success(
        payRes.data?.message ||
          'Purchase expense payment booked and posted successfully',
      );

      onSuccess?.();
      onClose();
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        'Failed to book payment';
      message.error(typeof msg === 'object' ? JSON.stringify(msg) : msg);
    } finally {
      setLoading(false);
    }
  };

  const canSave =
    !loading &&
    !accountsLoading &&
    !accountsError &&
    lines.length >= 2 &&
    isBalanced &&
    lines.every((l) => l.accountId && Number(l.amount) > 0);

  const columns = [
    {
      title: 'Sr.',
      width: 48,
      render: (_: any, __: any, i: number) => i + 1,
    },
    {
      title: 'Dr/Cr',
      width: 90,
      render: (_: any, record: JournalLine) => (
        <Select
          value={record.drCr}
          onChange={(v) => updateLine(record.key, { drCr: v })}
          style={{ width: '100%' }}
          options={[
            { value: 'Dr', label: 'Dr' },
            { value: 'Cr', label: 'Cr' },
          ]}
        />
      ),
    },
    {
      title: 'Particulars',
      width: 380,
      render: (_: any, record: JournalLine) => (
        <Space.Compact style={{ width: '100%' }}>
          <Select
            showSearch
            value={record.accountId || undefined}
            placeholder="Select account"
            optionFilterProp="label"
            style={{ width: 'calc(100% - 36px)' }}
            onChange={(v) => handleAccountSelect(record.key, v)}
            options={accounts.map((a) => ({
              value: a.id,
              label: `${a.code ? `${a.code} - ` : ''}${a.name}`,
            }))}
            optionRender={(option) => {
              const a = accounts.find((x) => x.id === option.value);
              if (!a) return option.label;
              return (
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    width: '100%',
                    gap: 12,
                  }}
                >
                  <span>
                    {a.code ? `${a.code} - ` : ''}
                    {a.name}
                  </span>
                  <span
                    style={{
                      color: (a.balance || 0) < 0 ? '#ff4d4f' : '#52c41a',
                      fontWeight: 600,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {formatBalance(
                      a.balance || 0,
                      a.currency || localCurrency,
                    )}
                  </span>
                </div>
              );
            }}
          />
          <Tooltip title="Create COA account">
            <Button
              icon={<PlusOutlined />}
              onClick={() => openCreateCoa(record.key)}
            />
          </Tooltip>
        </Space.Compact>
      ),
    },
    {
      title: 'Debit',
      width: 130,
      align: 'right' as const,
      render: (_: any, record: JournalLine) => (
        <InputNumber
          min={0}
          precision={2}
          disabled={record.drCr !== 'Dr'}
          value={record.drCr === 'Dr' ? record.amount : 0}
          onChange={(v) =>
            record.drCr === 'Dr' &&
            updateLine(record.key, { amount: Number(v ?? 0) })
          }
          style={{ width: '100%' }}
        />
      ),
    },
    {
      title: 'Credit',
      width: 130,
      align: 'right' as const,
      render: (_: any, record: JournalLine) => (
        <InputNumber
          min={0}
          precision={2}
          disabled={record.drCr !== 'Cr'}
          value={record.drCr === 'Cr' ? record.amount : 0}
          onChange={(v) =>
            record.drCr === 'Cr' &&
            updateLine(record.key, { amount: Number(v ?? 0) })
          }
          style={{ width: '100%' }}
        />
      ),
    },
    {
      title: '',
      width: 48,
      render: (_: any, record: JournalLine) =>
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

  if (!expense) return null;

  return (
    <>
      <Modal
        title={
          <Space>
            <CalendarOutlined />
            <span>
              Book Payment –{' '}
              {expense.invoiceNumber || `PE-${expense.expenseId}`}
            </span>
          </Space>
        }
        open={open}
        onCancel={onClose}
        width={1100}
        maskClosable={false}
        destroyOnClose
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
            Save Voucher
          </Button>,
        ]}
      >
        <Spin spinning={accountsLoading || loading}>
          {accountsError && (
            <Alert
              type="error"
              showIcon
              message={accountsError}
              style={{ marginBottom: 12 }}
            />
          )}

          <div style={{ marginBottom: 12 }}>
            <Text type="secondary">Payee: </Text>
            <Text strong>{expense.supportingAccountName || '—'}</Text>
            <Text type="secondary" style={{ marginLeft: 16 }}>
              Expected:{' '}
            </Text>
            <Text strong>
              {localCurrency}{' '}
              {expected.toLocaleString(undefined, {
                minimumFractionDigits: 2,
              })}
            </Text>
          </div>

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
                <Form.Item label="Voucher No." name="voucherNo">
                  <Input readOnly placeholder="Auto" />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="Voucher Type">
                  <Input
                    value="PE Payment"
                    readOnly
                    style={{ background: '#fafafa', fontWeight: 500 }}
                  />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="Reference" name="reference">
                  <Input placeholder="Invoice / Cheque No" />
                </Form.Item>
              </Col>
            </Row>

            <Form.Item
              label="Narration"
              name="narration"
              rules={[{ required: true, message: 'Narration is required' }]}
            >
              <Input.TextArea rows={2} />
            </Form.Item>
          </Form>

          {!isBalanced && totalDebit > 0 && (
            <Alert
              type="error"
              showIcon
              style={{ marginBottom: 12 }}
              message="Out of balance"
              description={
                <div>
                  Debit: {totalDebit.toFixed(2)} · Credit:{' '}
                  {totalCredit.toFixed(2)} · Diff:{' '}
                  {Math.abs(difference).toFixed(2)}
                  <br />
                  Expected total: {expected.toFixed(2)} {localCurrency}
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
            scroll={{ x: true, y: 320 }}
          />

          <div
            style={{
              marginTop: 16,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
            }}
          >
            <Button type="dashed" icon={<PlusOutlined />} onClick={addLine}>
              Add Line
            </Button>
            <Space size="large">
              <div>
                <Text type="secondary">Debit</Text>
                <div
                  style={{ fontSize: 18, color: '#52c41a', fontWeight: 600 }}
                >
                  {totalDebit.toFixed(2)}
                </div>
              </div>
              <div>
                <Text type="secondary">Credit</Text>
                <div
                  style={{ fontSize: 18, color: '#f5222d', fontWeight: 600 }}
                >
                  {totalCredit.toFixed(2)}
                </div>
              </div>
              <div>
                <Text type="secondary">Difference</Text>
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: 600,
                    color:
                      Math.abs(difference) < 0.01 ? '#52c41a' : '#ff4d4f',
                  }}
                >
                  {difference.toFixed(2)}
                </div>
              </div>
            </Space>
          </div>
        </Spin>
      </Modal>

      <CreateCoaAccountModal
        open={coaOpen}
        onClose={() => {
          setCoaOpen(false);
          setCoaLineKey(null);
        }}
        onSuccess={handleCoaCreated}
        defaultAccountType="EXPENSE"
        forceLedger
        title="Create posting account"
      />
    </>
  );
}