// frontend/src/features/payroll/components/PayrollExpensePaymentModal.tsx
import React, { useCallback, useEffect, useState } from 'react';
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
  PlusOutlined,
  DeleteOutlined,
  BankOutlined,
} from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '@/lib/api';
import { payrollApi } from '../api/payrollApi';
import type { BankPaymentPreview } from '../types/payroll.types';
import CreateCoaAccountModal, {
  type CreatedCoaAccount,
} from '@/components/coa/CreateCoaAccountModal';

const { Title, Text } = Typography;

const MONTH_NAMES = [
  '',
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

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
  year: number;
  month: number;
  readyCount?: number;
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

export default function PayrollExpensePaymentModal({
  open,
  year,
  month,
  readyCount,
  onClose,
  onSuccess,
}: Props) {
  const [form] = Form.useForm();
  const [loading, setLoading] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsError, setAccountsError] = useState<string | null>(null);
  const [lines, setLines] = useState<JournalLine[]>([
    emptyLine('1', 'Dr'),
    emptyLine('2', 'Cr'),
  ]);
  const [expected, setExpected] = useState(0);
  const [preview, setPreview] = useState<BankPaymentPreview | null>(null);

  const [coaOpen, setCoaOpen] = useState(false);
  const [coaLineKey, setCoaLineKey] = useState<string | null>(null);

  const localCurrency = 'BIF';

  const totalDebit = lines.reduce(
    (sum, l) => sum + (l.drCr === 'Dr' ? Number(l.amount) : 0),
    0,
  );
  const totalCredit = lines.reduce(
    (sum, l) => sum + (l.drCr === 'Cr' ? Number(l.amount) : 0),
    0,
  );
  const difference = totalDebit - totalCredit;
  // Balance only — expected is informational (bank total)
  const isBalanced = Math.abs(difference) < 0.01;

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    setAccountsError(null);
    try {
      const fiscalPeriodId = Number(localStorage.getItem('current_fiscal_period_id'));
      const res = await api.get('/general-ledger/coa/flat', {
        params: {
          is_active: true,
          fiscal_period_id: fiscalPeriodId || undefined,
        },
      });
      const raw = Array.isArray(res.data) ? res.data : res.data?.data ?? [];
      setAccounts(
        raw
          .filter((a: AccountOption) => a.allow_posting !== false && !a.is_group)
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
  }, []);

  useEffect(() => {
    if (!open) return;
    loadAccounts();
  }, [open, loadAccounts]);

  useEffect(() => {
    if (!open || !year || !month) return;

    setPreviewLoading(true);
    setPreview(null);
    form.setFieldsValue({
      date: dayjs().format('YYYY-MM-DD'),
      voucherNo: 'BP-XXXXXX',
      reference: `SALBANK-${year}-${String(month).padStart(2, '0')}`,
      narration: `Salary Bank Payment Voucher — ${MONTH_NAMES[month]} ${year}`,
    });

    payrollApi
      .getBankPaymentPreview(year, month)
      .then((data) => {
        setPreview(data);
        const exp = Number(data.totals?.totalDebit ?? 0);
        setExpected(exp);

        if (!data.employeeCount) {
          message.info(
            (data as any).message || 'No bank entries ready for Bank Payment Voucher',
          );
        }

        if (data.summary?.length) {
          const ordered = [...data.summary].sort((a, b) => {
            // CREDIT first, then DEBIT
            if (a.entry_type === b.entry_type) return 0;
            return a.entry_type === 'CREDIT' ? -1 : 1;
          });

          setLines(
            ordered.map((line, i) => ({
              key: String(i + 1),
              drCr: line.entry_type === 'DEBIT' ? ('Dr' as const) : ('Cr' as const),
              accountId: line.account_id != null ? String(line.account_id) : '',
              accountName: line.account || '',
              accountCode: line.account_code || '',
              amount: Number(line.amount || 0),
              narration: line.description || '',
            })),
          );
        } else {
          // empty state: credit first
          setLines([emptyLine('1', 'Cr', exp), emptyLine('2', 'Dr', exp)]);
        }
      })
      .catch((err: any) => {
        message.error(
          err?.response?.data?.message || 'Failed to load Bank Payment Voucher preview',
        );
        onClose();
      })
      .finally(() => setPreviewLoading(false));
  }, [open, year, month, form, onClose]);

  // Resolve missing accountId by id → code → name once COA loads
  useEffect(() => {
    if (!accounts.length || !lines.length) return;

    setLines((prev) =>
      prev.map((l) => {
        if (l.accountId) {
          const byId = accounts.find((a) => a.id === l.accountId);
          if (byId) {
            return {
              ...l,
              accountName: byId.name,
              accountCode: byId.code,
            };
          }
          return l;
        }

        if (l.accountCode) {
          const byCode = accounts.find(
            (a) => String(a.code).trim() === String(l.accountCode).trim(),
          );
          if (byCode) {
            return {
              ...l,
              accountId: byCode.id,
              accountName: byCode.name,
              accountCode: byCode.code,
            };
          }
        }

        if (l.accountName) {
          const name = l.accountName.toLowerCase().trim();
          const byName =
            accounts.find((a) => a.name.toLowerCase().trim() === name) ||
            accounts.find((a) => a.name.toLowerCase().includes(name));
          if (byName) {
            return {
              ...l,
              accountId: byName.id,
              accountName: byName.name,
              accountCode: byName.code,
            };
          }
        }

        return l; // bank credit may still be empty until user picks
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accounts]);

  const updateLine = (key: string, patch: Partial<JournalLine>) => {
    setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  };

  const addLine = () => {
    setLines((prev) => [...prev, emptyLine(String(Date.now()), 'Dr')]);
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
    try {
      await form.validateFields();
    } catch {
      return;
    }

    if (!isBalanced) {
      message.error('Lines must balance (Debit = Credit)');
      return;
    }
    if (lines.some((l) => !l.accountId || Number(l.amount) <= 0)) {
      message.error('Every line needs a ledger and amount > 0');
      return;
    }

    const fiscalPeriodId = Number(localStorage.getItem('current_fiscal_period_id'));
    if (!fiscalPeriodId) {
      message.error('Select an open fiscal period first');
      return;
    }

    // Prefer credit line whose name looks like bank; else first credit line
    const creditLines = lines.filter((l) => l.drCr === 'Cr');
    const bankCredit =
      creditLines.find((l) =>
        (l.accountName || '').toLowerCase().includes('bank'),
      ) || creditLines[0];

    if (!bankCredit?.accountId) {
      message.error('Select a bank ledger on the credit side');
      return;
    }

    const values = form.getFieldsValue();
    setLoading(true);
    try {
      const result = await payrollApi.payBankPeriod(year, month, {
        bankAccountId: Number(bankCredit.accountId),
        narration: values.narration,
      });
      message.success(
        `Bank Payment Voucher posted for ${result.success} of ${result.total} entries` +
          (result.failed ? ` (${result.failed} failed)` : '') +
          ((result as any).voucherNumber ? ` — ${(result as any).voucherNumber}` : ''),
      );
      onSuccess?.();
      onClose();
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        'Failed to post Bank Payment Voucher';
      message.error(typeof msg === 'object' ? JSON.stringify(msg) : msg);
    } finally {
      setLoading(false);
    }
  };

  const canSave =
    !loading &&
    !previewLoading &&
    !accountsLoading &&
    !accountsError &&
    lines.length >= 2 &&
    isBalanced &&
    lines.every((l) => l.accountId && Number(l.amount) > 0) &&
    (preview?.employeeCount ?? 0) > 0;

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
                    {formatBalance(a.balance || 0, a.currency || localCurrency)}
                  </span>
                </div>
              );
            }}
          />
          <Tooltip title="Create COA account">
            <Button icon={<PlusOutlined />} onClick={() => openCreateCoa(record.key)} />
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
            record.drCr === 'Dr' && updateLine(record.key, { amount: Number(v ?? 0) })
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
            record.drCr === 'Cr' && updateLine(record.key, { amount: Number(v ?? 0) })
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

  return (
    <>
      <Modal
        title={
          <Space>
            <BankOutlined />
            <span>
              Bank Payment Voucher — {MONTH_NAMES[month]} {year}
              {readyCount != null ? ` · ${readyCount} ready` : ''}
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
            Create Bank Payment Voucher
          </Button>,
        ]}
      >
        <Spin spinning={accountsLoading || loading || previewLoading}>
          {accountsError && (
            <Alert
              type="error"
              showIcon
              message={accountsError}
              style={{ marginBottom: 12 }}
            />
          )}

          <Alert
            type="info"
            showIcon
            style={{ marginBottom: 12 }}
            message="Bank salary Bank Payment Voucher"
            description={
              preview
                ? `${preview.employeeCount} employees · Total ${expected.toLocaleString(
                    'en-IN',
                    { minimumFractionDigits: 2 },
                  )} ${localCurrency}. Debits = employee salary payable; Credit = bank ledger.`
                : 'Loading preview…'
            }
          />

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
                    value="Salary Bank Payment Voucher"
                    readOnly
                    style={{ background: '#fafafa', fontWeight: 500 }}
                  />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="Reference" name="reference">
                  <Input placeholder="Reference" />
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
                  Debit: {totalDebit.toFixed(2)} · Credit: {totalCredit.toFixed(2)} · Diff:{' '}
                  {Math.abs(difference).toFixed(2)}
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
                <div style={{ fontSize: 18, color: '#52c41a', fontWeight: 600 }}>
                  {totalDebit.toFixed(2)}
                </div>
              </div>
              <div>
                <Text type="secondary">Credit</Text>
                <div style={{ fontSize: 18, color: '#f5222d', fontWeight: 600 }}>
                  {totalCredit.toFixed(2)}
                </div>
              </div>
              <div>
                <Text type="secondary">Difference</Text>
                <div
                  style={{
                    fontSize: 18,
                    fontWeight: 600,
                    color: Math.abs(difference) < 0.01 ? '#52c41a' : '#ff4d4f',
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
        defaultAccountType="ASSET"
        forceLedger
        title="Create posting account"
      />
    </>
  );
}