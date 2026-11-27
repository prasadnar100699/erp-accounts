import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Col, Input, InputNumber, Modal, Row, Select, Space, Spin,
  Table, Tooltip, Typography, message,
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '@/lib/api';
import CreateCoaAccountModal, {
  type CreatedCoaAccount,
} from '@/components/coa/CreateCoaAccountModal';
import type { AdvanceExpense, ExpenseClaim } from '../types/employeeExpense.types';
import {
  createEmployeePayment,
  mapEmployeeLedger,
} from '../api/employeeExpenseApi';
import { useEmployeeLedger } from '../hooks/useEmployeeLedger';
import { EmployeeLedgerBanner } from './EmployeeLedgerBanner';
import { normalizePaymentMode } from '../utils/employeeExpense.utils';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

const { Text, Title } = Typography;
const { TextArea } = Input;

type Row_ = {
  key: string;
  accountId: string;
  drCr: 'Dr' | 'Cr';
  amount: number;
  locked?: boolean;
};
type AccountOption = {
  id: string;
  name: string;
  code?: string;
  is_group?: boolean;
  allow_posting?: boolean;
  is_default_control?: boolean;
};
type PaymentMode = 'BANK_TRANSFER' | 'CHEQUE' | 'CASH';

interface Props {
  open: boolean;
  kind: 'advance' | 'claim';
  record: AdvanceExpense | ExpenseClaim | null;
  onClose: () => void;
  onSuccess: () => void;
}

const emptyLine = (key: string, drCr: 'Dr' | 'Cr', amount = 0): Row_ => ({
  key, accountId: '', drCr, amount,
});

function findCashInHandLedger(accounts: AccountOption[]) {
  const postingLedgers = accounts.filter(
    (account) => account.allow_posting !== false && !account.is_group,
  );
  const normalizedName = (account: AccountOption) =>
    account.name.toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();

  return (
    postingLedgers.find((account) => normalizedName(account).includes('cash in hand')) ??
    postingLedgers.find(
      (account) => account.is_default_control && normalizedName(account).includes('cash'),
    ) ??
    postingLedgers.find((account) => normalizedName(account).includes('cash')) ??
    null
  );
}

export function EmployeeExpensePaymentModal({ open, kind, record, onClose, onSuccess }: Props) {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [lines, setLines] = useState<Row_[]>([]);
  const [date, setDate] = useState('');
  const [mode, setMode] = useState<PaymentMode>('BANK_TRANSFER');
  const [reference, setReference] = useState('');
  const [narration, setNarration] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [coaOpen, setCoaOpen] = useState(false);
  const [coaLineKey, setCoaLineKey] = useState<string | null>(null);
  const [empCoaOpen, setEmpCoaOpen] = useState(false);

  const fiscalPeriodId = Number(localStorage.getItem('current_fiscal_period_id')) || null;

  const adv = kind === 'advance' ? (record as AdvanceExpense | null) : null;
  const clm = kind === 'claim' ? (record as ExpenseClaim | null) : null;
  const refNo = adv ? adv.advanceId || `ADV-${adv.id}` : clm ? clm.claimNo || `CLM-${clm.id}` : '';
  const employee = (adv ? adv.employeeName : clm?.employeeName) || '';
  const employeeId = (adv ? adv.employeeId : clm?.employeeId) ?? null;
  const employeeName = (adv ? adv.employeeName : clm?.employeeName) ?? null;
  const expected = adv ? Number(adv.approvedAmount ?? 0) : Number(clm?.totalApprovedAmount ?? 0);
  const currency = adv?.currency || getDefaultCurrencyCode();
  const cashPaid = !!record?.cashPaid;
  const cashInHandLedger = useMemo(() => findCashInHandLedger(accounts), [accounts]);
  const { ledger: employeeLedger, loading: ledgerLoading, refresh: refreshLedger } =
    useEmployeeLedger(employeeId, open);

  const isCash = cashPaid || mode === 'CASH';
  const voucherSeries = isCash ? 'CP' : 'BP';
  const voucherTypeLabel = isCash ? 'Cash Payment' : 'Bank Payment';
  const title = `${kind === 'advance' ? 'Advance' : 'Expense Claim'} ${voucherTypeLabel} Voucher`;

  const totalDebit = lines.reduce((s, l) => s + (l.drCr === 'Dr' ? Number(l.amount) : 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (l.drCr === 'Cr' ? Number(l.amount) : 0), 0);
  const difference = totalDebit - totalCredit;
  const isBalanced = Math.abs(difference) < 0.01 && Math.abs(totalDebit - expected) < 0.01;

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const res = await api.get('/general-ledger/coa/flat', {
        params: { is_active: true, fiscal_period_id: fiscalPeriodId || undefined },
      });
      const raw = Array.isArray(res.data) ? res.data : res.data?.data ?? [];
      setAccounts(
        raw
          .filter((a: AccountOption) => a.allow_posting !== false && !a.is_group)
          .map((a: AccountOption) => ({ ...a, id: String(a.id) })),
      );
    } catch {
      setAccounts([]);
      message.error('Failed to load posting ledgers');
    } finally {
      setAccountsLoading(false);
    }
  }, [fiscalPeriodId]);

  useEffect(() => {
    if (!open || !record) return;
    setDate(dayjs().format('YYYY-MM-DD'));
    setMode(cashPaid ? 'CASH' : normalizePaymentMode(record.paymentMode) ?? 'BANK_TRANSFER');
    setReference('');
    setNarration(
      `${kind === 'advance' ? 'Employee advance' : 'Employee expense claim'} payment - ${refNo}${
        employee ? ` / ${employee}` : ''
      }`,
    );
    setLines([emptyLine('1', 'Dr', expected), emptyLine('2', 'Cr', expected)]);
    setError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, record, cashPaid]);

  useEffect(() => {
    if (!open || !employeeLedger) return;
    setLines((cur) =>
      cur.map((l) =>
        l.key === '1'
          ? { ...l, drCr: 'Dr', accountId: String(employeeLedger.id), locked: true }
          : l,
      ),
    );
  }, [open, employeeLedger, record]);

  useEffect(() => {
    if (!open || !cashPaid) return;
    setMode('CASH');
    setLines((cur) =>
      cur.map((line) =>
        line.key === '2'
          ? {
              ...line,
              drCr: 'Cr',
              accountId: cashInHandLedger?.id ?? '',
              locked: true,
            }
          : line,
      ),
    );
  }, [open, cashPaid, cashInHandLedger, record]);

  useEffect(() => {
    if (open) loadAccounts();
  }, [open, loadAccounts]);

  const accountOptions = useMemo(
    () =>
      accounts.map((a) => ({
        value: a.id,
        label: `${a.code ? `${a.code} - ` : ''}${a.name}`,
      })),
    [accounts],
  );

  const updateLine = (key: string, patch: Partial<Row_>) =>
    setLines((cur) => cur.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const handleCoaCreated = async (account: CreatedCoaAccount) => {
    await loadAccounts();
    if (coaLineKey) updateLine(coaLineKey, { accountId: String(account.id) });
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
    if (!fiscalPeriodId) return setError('Select an open fiscal period first.');
    if (!narration.trim()) return setError('Narration is required.');
    if (currency.toUpperCase() !== 'BIF')
      return setError(`Only BIF payments are supported (record is ${currency}).`);
    if (!employeeLedger) return setError('Create the employee ledger first.');
    if (cashPaid && !cashInHandLedger)
      return setError('A posting Cash in Hand ledger is not configured.');
    if (!isBalanced) return setError(`Lines must balance and total ${formatCurrency(expected, { currencyCode: currency })}.`);
    if (lines.some((l) => !l.accountId || Number(l.amount) <= 0))
      return setError('Every line needs a ledger and a positive amount.');

    // The cash/bank ledger is the first credit line (backend checks it is a Cr line)
    const creditLine = lines.find((l) => l.drCr === 'Cr');
    if (!creditLine) return setError('Add a credit line for the cash / bank ledger.');
    if (
      cashPaid &&
      (lines.length !== 2 || creditLine.accountId !== cashInHandLedger?.id)
    ) {
      return setError('Cash-paid expenses must use Cash in Hand as the only credit ledger.');
    }

    setSaving(true);
    setError(null);
    try {
      const res = await createEmployeePayment({
        kind,
        record_id: Number(record.id),
        payment_mode: cashPaid ? 'CASH' : mode,
        ledger_account_id: Number(creditLine.accountId),
        date,
        fiscal_period_id: fiscalPeriodId,
        reference_no: reference.trim() || undefined,
        narration: narration.trim(),
        lines: lines.map((l) => ({
          account_id: Number(l.accountId),
          debit: l.drCr === 'Dr' ? Number(l.amount) : 0,
          credit: l.drCr === 'Cr' ? Number(l.amount) : 0,
          line_narration: '',
        })),
      });

      if (res?.already_exists) {
        message.warning(`Payment already exists (voucher: ${res.voucher_number || res.payment_id})`);
      } else {
        message.success(
          res?.message || `${voucherTypeLabel} voucher posted${res?.voucher_number ? ` · ${res.voucher_number}` : ''}`,
        );
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.message || `Failed to create ${voucherTypeLabel.toLowerCase()} voucher`;
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Modal
        open={open}
        title={
          <div>
            <div>
              {title} - {refNo}
            </div>
            <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              {employee || 'Employee not provided'}
            </Text>
          </div>
        }
        width={920}
        maskClosable={false}
        onCancel={onClose}
        destroyOnClose
        footer={[
          <Button key="cancel" onClick={onClose}>Cancel</Button>,
          <Button
            key="save"
            type="primary"
            loading={saving}
            disabled={
              !isBalanced ||
              accountsLoading ||
              !narration.trim() ||
              !employeeLedger ||
              (cashPaid && !cashInHandLedger)
            }
            onClick={handleSave}
          >
            Create {voucherTypeLabel} Voucher
          </Button>,
        ]}
      >
        {!fiscalPeriodId && (
          <Alert type="warning" showIcon message="No fiscal period is selected." style={{ marginBottom: 12 }} />
        )}
        {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
        {cashPaid && (
          <Alert
            type="info"
            showIcon
            message="Cash was already paid by Cashier."
            description={
              cashInHandLedger
                ? `Cash in Hand (${cashInHandLedger.name}) is locked as the credit ledger.`
                : 'A posting Cash in Hand ledger must be configured before this voucher can be created.'
            }
            style={{ marginBottom: 12 }}
          />
        )}

        <EmployeeLedgerBanner
          employeeName={employeeName}
          ledger={employeeLedger}
          loading={ledgerLoading}
          side="Dr"
          onCreate={() => setEmpCoaOpen(true)}
        />

        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <div>
            <Text type="secondary">Employee: </Text>
            <Text strong>{employee || '—'}</Text>
            <Text type="secondary" style={{ marginLeft: 16 }}>Expected: </Text>
            <Text strong>
              {formatCurrency(expected, { currencyCode: currency })}
            </Text>
          </div>

          <Row gutter={16}>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>Date</Text>
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>Payment Mode</Text>
              <Select
                style={{ width: '100%' }}
                value={cashPaid ? 'CASH' : mode}
                onChange={(v) => setMode(v)}
                disabled={cashPaid}
                options={[
                  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
                  { value: 'CHEQUE', label: 'Cheque' },
                  { value: 'CASH', label: 'Cash' },
                ]}
              />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>Voucher No.</Text>
              <Input value={`${voucherSeries}-XXXX`} readOnly style={{ background: '#fafafa' }} />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
                {mode === 'CHEQUE' && !cashPaid ? 'Cheque No' : 'Reference'}
              </Text>
              <Input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder={mode === 'CHEQUE' && !cashPaid ? 'Cheque number' : 'Txn / reference'}
              />
            </Col>
          </Row>

          <div>
            <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
              Narration <Text type="danger">*</Text>
            </Text>
            <TextArea rows={2} value={narration} onChange={(e) => setNarration(e.target.value)} />
          </div>

          {!isBalanced && totalDebit > 0 && (
            <Alert
              type="error"
              showIcon
              message="Out of balance"
              description={
                <div>
                  Debit: {formatCurrency(totalDebit, { currencyCode: currency })} · Credit: {formatCurrency(totalCredit, { currencyCode: currency })} · Diff:{' '}
                  {formatCurrency(Math.abs(difference), { currencyCode: currency })}
                  <br />
                  Expected total: {formatCurrency(expected, { currencyCode: currency })}
                </div>
              }
            />
          )}

          <Title level={5} style={{ margin: '4px 0 0' }}>Journal Lines</Title>
          <Text type="secondary" style={{ fontSize: 12 }}>
            {kind === 'claim'
              ? 'Dr Employee Payable / Cr Bank or Cash ledger.'
              : 'Dr Employee Advance / Cr Bank or Cash ledger.'}
          </Text>

          {accountsLoading ? (
            <Spin />
          ) : (
            <Table<Row_>
              size="small"
              pagination={false}
              rowKey="key"
              dataSource={lines}
              columns={[
                {
                  title: 'Dr / Cr',
                  width: 100,
                  render: (_, l) => (
                    <Select
                      value={l.drCr}
                      options={[{ value: 'Dr' }, { value: 'Cr' }]}
                      disabled={l.locked}
                      onChange={(v) => updateLine(l.key, { drCr: v })}
                    />
                  ),
                },
                {
                  title: 'Ledger',
                  render: (_, l) => (
                    <Space.Compact style={{ width: '100%' }}>
                      <Select
                        showSearch
                        optionFilterProp="label"
                        style={{ width: 'calc(100% - 36px)' }}
                        value={l.accountId || undefined}
                        options={accountOptions}
                        placeholder="Select posting ledger"
                        disabled={l.locked}
                        onChange={(v) => updateLine(l.key, { accountId: v })}
                      />
                      <Tooltip title="Create COA account">
                        <Button
                          icon={<PlusOutlined />}
                          disabled={l.locked}
                          onClick={() => {
                            setCoaLineKey(l.key);
                            setCoaOpen(true);
                          }}
                        />
                      </Tooltip>
                    </Space.Compact>
                  ),
                },
                {
                  title: 'Debit',
                  width: 120,
                  align: 'right',
                  render: (_, l) => (
                    <InputNumber
                      min={0}
                      precision={2}
                      disabled={l.drCr !== 'Dr'}
                      value={l.drCr === 'Dr' ? l.amount : 0}
                      onChange={(v) => l.drCr === 'Dr' && updateLine(l.key, { amount: Number(v ?? 0) })}
                      style={{ width: '100%' }}
                    />
                  ),
                },
                {
                  title: 'Credit',
                  width: 120,
                  align: 'right',
                  render: (_, l) => (
                    <InputNumber
                      min={0}
                      precision={2}
                      disabled={l.drCr !== 'Cr'}
                      value={l.drCr === 'Cr' ? l.amount : 0}
                      onChange={(v) => l.drCr === 'Cr' && updateLine(l.key, { amount: Number(v ?? 0) })}
                      style={{ width: '100%' }}
                    />
                  ),
                },
                {
                  title: '',
                  width: 45,
                  render: (_, l) => (
                    <Button
                      type="text"
                      icon={<DeleteOutlined />}
                      disabled={lines.length <= 2 || l.locked}
                      onClick={() => setLines((cur) => cur.filter((x) => x.key !== l.key))}
                    />
                  ),
                },
              ]}
            />
          )}

          {!cashPaid && (
            <Button
              icon={<PlusOutlined />}
              onClick={() => setLines((cur) => [...cur, emptyLine(String(Date.now()), 'Dr')])}
            >
              Add line
            </Button>
          )}

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 24,
              paddingTop: 12,
              borderTop: '1px solid #f0f0f0',
            }}
          >
            {[
              ['Debit', formatCurrency(totalDebit, { currencyCode: currency }), '#52c41a'],
              ['Credit', formatCurrency(totalCredit, { currencyCode: currency }), '#f5222d'],
              ['Difference', formatCurrency(difference, { currencyCode: currency }), Math.abs(difference) < 0.01 ? '#52c41a' : '#ff4d4f'],
            ].map(([label, value, color]) => (
              <div key={label}>
                <Text type="secondary" style={{ fontSize: 12 }}>{label}</Text>
                <div style={{ fontWeight: 600, color }}>{value}</div>
              </div>
            ))}
          </div>
        </Space>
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