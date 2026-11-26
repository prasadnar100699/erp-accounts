// src/features/expenses/employee-expense/components/EmployeeExpenseBookExpenseModal.tsx
import { useCallback, useEffect, useRef, useState } from 'react';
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
import type { AdvanceExpense, ExpenseClaim } from '../types/employeeExpense.types';
import CreateCoaAccountModal, {
  type CreatedCoaAccount,
} from '@/components/coa/CreateCoaAccountModal';
import { bookEmployeeExpense, mapEmployeeLedger } from '../api/employeeExpenseApi';
import { useEmployeeLedger } from '../hooks/useEmployeeLedger';
import { EmployeeLedgerBanner } from './EmployeeLedgerBanner';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

const { Title, Text } = Typography;

type JournalLine = {
  key: string;
  drCr: 'Dr' | 'Cr';
  accountId: string;
  accountName: string;
  accountCode: string;
  amount: number;
  narration: string;
  locked?: boolean;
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
  kind: 'advance' | 'claim';
  record: AdvanceExpense | ExpenseClaim | null;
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

export function EmployeeExpenseBookExpenseModal({
  open,
  kind,
  record,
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

  const [coaOpen, setCoaOpen] = useState(false);
  const [coaLineKey, setCoaLineKey] = useState<string | null>(null);

  const adv = kind === 'advance' ? (record as AdvanceExpense | null) : null;
  const clm = kind === 'claim' ? (record as ExpenseClaim | null) : null;
  const refNo = adv
    ? adv.advanceId || `ADV-${adv.id}`
    : clm
      ? clm.claimNo || `CLM-${clm.id}`
      : '';
  const purposeText = (adv ? adv.purpose : clm?.purpose) || '';
  const expected = adv
    ? Number(adv.approvedAmount ?? 0)
    : Number(clm?.totalApprovedAmount ?? 0);
  const employeeId = (adv ? adv.employeeId : clm?.employeeId) ?? null;
  const employeeName = (adv ? adv.employeeName : clm?.employeeName) ?? null;
  const { ledger: employeeLedger, loading: ledgerLoading, refresh: refreshLedger } =
    useEmployeeLedger(employeeId, open);
  const [empCoaOpen, setEmpCoaOpen] = useState(false);
  const localCurrency = getDefaultCurrencyCode();

  const journalVoucherLabel =
    kind === 'advance'
      ? 'Advance Expense Journal Voucher'
      : 'Expense Claim Journal Voucher';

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

  useEffect(() => {
    if (!open || !record) return;

    const rawDate = adv ? adv.approvalDate : clm?.approvedDate || clm?.claimDate;
    form.setFieldsValue({
      date: rawDate ? dayjs(rawDate).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD'),
      reference: refNo,
      narration: `${
        kind === 'advance' ? 'Employee advance expense booking' : 'Employee expense claim booking'
      } - ${refNo}${purposeText ? ` / ${purposeText}` : ''}`,
    });

    setLines([emptyLine('1', 'Dr', expected), emptyLine('2', 'Cr', expected)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, expected, form, kind]);

  useEffect(() => {
    if (!open || !employeeLedger) return;
    setLines((prev) =>
      prev.map((l) =>
        l.key === '2'
          ? {
              ...l,
              drCr: 'Cr',
              accountId: String(employeeLedger.id),
              accountName: employeeLedger.name || '',
              accountCode: employeeLedger.code || '',
              locked: true,
            }
          : l,
      ),
    );
  }, [open, employeeLedger, record]);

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

  const handleEmployeeCoaCreated = async (account: CreatedCoaAccount) => {
    try {
      if (!employeeId) throw new Error('Employee missing');
      await mapEmployeeLedger(employeeId, Number(account.id));
      message.success('Employee ledger created and mapped');
      await loadAccounts();
      await refreshLedger();
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Failed to map employee ledger');
    }
  };

  const handleSave = async () => {
    if (!record) return;

    try {
      await form.validateFields();
    } catch {
      return;
    }

    if (!employeeLedger) {
      message.error('Create the employee ledger first');
      return;
    }

    if (!isBalanced) {
      message.error(
        `Lines must balance and total ${formatCurrency(expected, { currencyCode: localCurrency })}`,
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
      const res = await bookEmployeeExpense({
        kind,
        record_id: Number(record.id),
        date: values.date,
        fiscal_period_id: fiscalPeriodId,
        narration: values.narration,
        reference: values.reference || undefined,
        lines: lines.map((l) => ({
          account_id: Number(l.accountId),
          debit: l.drCr === 'Dr' ? Number(l.amount) : 0,
          credit: l.drCr === 'Cr' ? Number(l.amount) : 0,
          line_narration: l.narration || values.narration || '',
        })),
      });

      if (res?.already_booked) {
        message.warning(
          res.message ||
            `${journalVoucherLabel} already posted (voucher: ${res.voucher_number})`,
        );
        onSuccess?.();
        onClose();
        return;
      }

      message.success(
        res?.message ||
          `${journalVoucherLabel} posted${
            res?.voucher_number ? ` · ${res.voucher_number}` : ''
          }`,
      );
      onSuccess?.();
      onClose();
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.response?.data?.message ||
        `Failed to create ${journalVoucherLabel}`;
      message.error(typeof msg === 'object' ? JSON.stringify(msg) : msg);
    } finally {
      setLoading(false);
    }
  };

  const canSave =
    !loading &&
    !accountsLoading &&
    !accountsError &&
    !!employeeLedger &&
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
          disabled={record.locked}
          style={{ width: '100%' }}
          options={[
            { value: 'Dr', label: 'Dr' },
            { value: 'Cr', label: 'Cr' },
          ]}
        />
      ),
    },
    {
      title: 'Account',
      width: 280,
      render: (_: any, record: JournalLine) => (
        <Space.Compact style={{ width: '100%' }}>
          <Select
            showSearch
            value={record.accountId || undefined}
            placeholder="Select ledger"
            disabled={record.locked}
            optionFilterProp="label"
            style={{ width: '100%' }}
            loading={accountsLoading}
            onChange={(v) => handleAccountSelect(record.key, v)}
            options={accounts.map((a) => ({
              value: a.id,
              label: `${a.code || ''} ${a.name}`.trim(),
            }))}
            dropdownRender={(menu) => (
              <>
                {menu}
                <div style={{ padding: 8, borderTop: '1px solid #f0f0f0' }}>
                  <Button
                    type="link"
                    size="small"
                    icon={<PlusOutlined />}
                    onClick={() => openCreateCoa(record.key)}
                  >
                    Create account
                  </Button>
                </div>
              </>
            )}
          />
        </Space.Compact>
      ),
    },
    {
      title: 'Amount',
      width: 140,
      render: (_: any, record: JournalLine, index: number) => (
        <InputNumber
          ref={(el) => {
            inputRefs.current[index] = el;
          }}
          min={0}
          precision={2}
          style={{ width: '100%' }}
          value={record.amount}
          onChange={(v) => updateLine(record.key, { amount: Number(v || 0) })}
        />
      ),
    },
    {
      title: '',
      width: 48,
      render: (_: any, record: JournalLine) => (
        <Tooltip title="Remove line">
          <Button
            type="text"
            danger
            size="small"
            icon={<DeleteOutlined />}
            disabled={lines.length <= 2 || record.locked}
            onClick={() => removeLine(record.key)}
          />
        </Tooltip>
      ),
    },
  ];

  return (
    <>
      <Modal
        title={
          <Space>
            <Title level={5} style={{ margin: 0 }}>
              {journalVoucherLabel}
            </Title>
            {record && (
              <Text type="secondary" style={{ fontSize: 13 }}>
                {refNo}
                {purposeText ? ` · ${purposeText}` : ''}
              </Text>
            )}
          </Space>
        }
        open={open}
        onCancel={onClose}
        width={900}
        destroyOnHidden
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
            Post Journal Voucher
          </Button>,
        ]}
      >
        <Spin spinning={loading || accountsLoading}>
          {accountsError && (
            <Alert
              type="error"
              message={accountsError}
              showIcon
              style={{ marginBottom: 12 }}
            />
          )}

          {/* <Alert
            type="info"
            showIcon
            style={{ marginBottom: 16 }}
            message={journalVoucherLabel}
            description={`Book the approved ${
              kind === 'advance' ? 'advance' : 'expense claim'
            }: debit expense ledger(s), credit the employee payable / advance account. Total must equal ${formatCurrency(
              expected,
              { currencyCode: localCurrency },
            )}.`}
          /> */}

          <EmployeeLedgerBanner
            employeeName={employeeName}
            ledger={employeeLedger}
            loading={ledgerLoading}
            side="Cr"
            onCreate={() => setEmpCoaOpen(true)}
          />

          <Form form={form} layout="vertical">
            <Row gutter={16}>
              <Col span={6}>
                <Form.Item
                  name="date"
                  label="Date"
                  rules={[{ required: true, message: 'Date required' }]}
                >
                  <Input prefix={<CalendarOutlined />} type="date" />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="Voucher No.">
                  <Input
                    value="JV-XXXXX-XXXX"
                    readOnly
                    style={{ background: '#fafafa' }}
                  />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item label="Voucher Type">
                  <Input
                    value="Journal Voucher"
                    readOnly
                    style={{ background: '#fafafa', fontWeight: 500 }}
                  />
                </Form.Item>
              </Col>
              <Col span={6}>
                <Form.Item name="reference" label="Reference">
                  <Input placeholder="Advance / claim no" />
                </Form.Item>
              </Col>
            </Row>
            <Form.Item
              name="narration"
              label="Narration"
              rules={[{ required: true, message: 'Narration required' }]}
            >
              <Input.TextArea rows={2} />
            </Form.Item>
          </Form>

          <div style={{ margin: '12px 0 8px' }}>
            <Title level={5} style={{ margin: 0 }}>
              Journal Lines
            </Title>
          </div>

          <Table
            columns={columns}
            dataSource={lines}
            pagination={false}
            size="middle"
            rowKey="key"
            scroll={{ x: true, y: 280 }}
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
                  {formatCurrency(totalDebit, { currencyCode: localCurrency })}
                </div>
              </div>
              <div>
                <Text type="secondary">Credit</Text>
                <div style={{ fontSize: 18, color: '#f5222d', fontWeight: 600 }}>
                  {formatCurrency(totalCredit, { currencyCode: localCurrency })}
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
                  {formatCurrency(difference, { currencyCode: localCurrency })}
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
      <CreateCoaAccountModal
        open={empCoaOpen}
        onClose={() => setEmpCoaOpen(false)}
        onSuccess={handleEmployeeCoaCreated}
        defaultAccountType={kind === 'claim' ? 'LIABILITY' : 'ASSET'}
        forceLedger
        title={`Create employee ledger${employeeName ? ` - ${employeeName}` : ''}`}
      />
    </>
  );
}
