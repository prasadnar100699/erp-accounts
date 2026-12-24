// frontend/src/features/expenses/sti-expense/components/CashierStiVoucherModal.tsx
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Col,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Table,
  Tooltip,
  Typography,
  message,
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import api from '@/lib/api';
import CreateCoaAccountModal, {
  type CreatedCoaAccount,
} from '@/components/coa/CreateCoaAccountModal';
import { formatCurrency } from '@/lib/currencyFormatting';
import {
  useCreateCashierStiVoucher,
  type MergedStiGroup,
} from '../api/expenseApi';

const { Text, Title } = Typography;
const { TextArea } = Input;

// Normalize punctuation and spacing so names such as 'Cash - in - Hand'
// and 'Cash in Hand' resolve to the same configured control ledger.
const isCashInHandLedger = (name: string | undefined) =>
  String(name ?? '').toLowerCase().replace(/[^a-z]/g, '').includes('cashinhand');

type AccountOption = {
  id: string;
  code?: string;
  name: string;
  account_type?: string;
  type?: string;
  is_group?: boolean;
  allow_posting?: boolean;
};

type VoucherLine = {
  key: string;
  accountId: string;
  accountName: string;
  drCr: 'Dr' | 'Cr';
  amount: number;
};

interface Props {
  open: boolean;
  group: MergedStiGroup | null;
  onClose: () => void;
  onSuccess: () => void;
}

const emptyLine = (key: string, drCr: 'Dr' | 'Cr', amount = 0): VoucherLine => ({
  key,
  accountId: '',
  accountName: '',
  drCr,
  amount,
});

export default function CashierStiVoucherModal({
  open,
  group,
  onClose,
  onSuccess,
}: Props) {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [lines, setLines] = useState<VoucherLine[]>([]);
  const [date, setDate] = useState('');
  const [narration, setNarration] = useState('');
  const [error, setError] = useState<string | null>(null);

  const [coaOpen, setCoaOpen] = useState(false);
  const [coaLineKey, setCoaLineKey] = useState<string | null>(null);

  const mutation = useCreateCashierStiVoucher();
  const fiscalPeriodId =
    Number(localStorage.getItem('current_fiscal_period_id')) || null;

  const expected = Number(group?.remainingAmount ?? group?.totalAmount ?? 0);

  const totalDebit = lines.reduce(
    (sum, line) => sum + (line.drCr === 'Dr' ? Number(line.amount) : 0),
    0,
  );
  const totalCredit = lines.reduce(
    (sum, line) => sum + (line.drCr === 'Cr' ? Number(line.amount) : 0),
    0,
  );
  const difference = totalDebit - totalCredit;
  // Each voucher may settle only part of the group's outstanding balance.
  // Journal balance is independent of the full expense amount.
  const isJournalBalanced = Math.abs(difference) < 0.01;
  const isWithinRemaining = totalDebit > 0 && totalDebit <= expected + 0.01;
  const isBalanced = isJournalBalanced && isWithinRemaining;

  const cashBankAccounts = useMemo(
    () =>
      accounts.filter((account) => isCashInHandLedger(account.name)),
    [accounts],
  );

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const response = await api.get('/general-ledger/coa/flat', {
        params: {
          is_active: true,
          fiscal_period_id: fiscalPeriodId || undefined,
        },
      });
      const raw = Array.isArray(response.data)
        ? response.data
        : response.data?.data ?? [];
      const mapped: AccountOption[] = raw
        .filter((account: AccountOption) => account.allow_posting !== false && !account.is_group)
        .map((account: AccountOption) => ({ ...account, id: String(account.id) }));
      setAccounts(mapped);
      const cashInHand = mapped.find((account) =>
        isCashInHandLedger(account.name),
      );
      if (cashInHand) {
        setLines((current) => current.map((line) => line.drCr === 'Cr'
          ? { ...line, accountId: cashInHand.id, accountName: cashInHand.name, amount: expected }
          : line));
      }
    } catch {
      setAccounts([]);
      message.error('Failed to load posting ledgers');
    } finally {
      setAccountsLoading(false);
    }
  }, [fiscalPeriodId, expected]);

  useEffect(() => {
    if (!open || !group) return;
    const amount = Number(group.remainingAmount ?? group.totalAmount ?? 0);
    setDate(
      group.paymentDate
        ? dayjs(group.paymentDate).format('YYYY-MM-DD')
        : todayYmd(),
    );
    const defaultNarration = `Expense Payment - ${group.groupNo}${group.clientName ? ` / ${group.clientName}` : ''}`;
    const accountNarration = String(group.narration || defaultNarration)
      .replace(/^\s*STI\s+(?=Expense\b)/i, '')
      .trim();
    setNarration(accountNarration || defaultNarration);
    setLines([emptyLine('1', 'Dr', amount), emptyLine('2', 'Cr', amount)]);
    setError(null);
  }, [open, group]);

  useEffect(() => {
    if (!open) return;
    loadAccounts();
  }, [open, loadAccounts]);

  const accountOptions = useMemo(
    () =>
      accounts.map((account) => ({
        value: account.id,
        label: `${account.code ? `${account.code} - ` : ''}${account.name}`,
      })),
    [accounts],
  );

  const updateLine = (key: string, patch: Partial<VoucherLine>) => {
    setLines((current) => {
      const updated = current.map((line) =>
        line.key === key ? { ...line, ...patch } : line,
      );
      // Keep the single Cash-in-Hand credit line equal to this instalment's
      // debit total, rather than forcing the entire remaining balance.
      if (patch.amount !== undefined) {
        const changedLine = updated.find((line) => line.key === key);
        if (changedLine?.drCr === 'Dr') {
          const installmentTotal = updated.reduce(
            (sum, line) => sum + (line.drCr === 'Dr' ? Number(line.amount) : 0),
            0,
          );
          return updated.map((line) =>
            line.drCr === 'Cr' ? { ...line, amount: installmentTotal } : line,
          );
        }
      }
      return updated;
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
      });
    }
    setCoaLineKey(null);
  };

  const handleSave = async () => {
    if (!group || !fiscalPeriodId) {
      setError('Select an open fiscal period before creating this voucher.');
      return;
    }
    if (!date || !narration.trim()) {
      setError('Date and narration are required.');
      return;
    }
    if (lines.some((line) => !line.accountId || Number(line.amount) <= 0)) {
      setError('Every line needs a posting ledger and a positive amount.');
      return;
    }

    const debits = lines.filter((line) => line.drCr === 'Dr');
    const credits = lines.filter((line) => line.drCr === 'Cr');

    if (!debits.length || credits.length !== 1) {
      setError(
        'Use one or more expense debit lines and exactly one locked Cash in Hand credit line.',
      );
      return;
    }
    if (!isJournalBalanced) {
      setError('Total debit must equal total credit for this payment voucher.');
      return;
    }
    if (!isWithinRemaining) {
      setError(`Enter a payment greater than zero and no more than the remaining amount of ${formatCurrency(expected)}.`);
      return;
    }

    const creditAccount = accounts.find((a) => a.id === credits[0].accountId);
    if (
      !creditAccount ||
      !cashBankAccounts.some((a) => a.id === creditAccount.id)
    ) {
      setError('Cash in Hand must be selected on the Credit side.');
      return;
    }

    setError(null);
    try {
      const result: any = await mutation.mutateAsync({
        groupId: group.id,
        payload: {
          voucher_date: date,
          fiscal_period_id: fiscalPeriodId,
          narration: narration.trim(),
          lines: lines.map((line) => ({
            account_id: Number(line.accountId),
            debit: line.drCr === 'Dr' ? Number(line.amount) : 0,
            credit: line.drCr === 'Cr' ? Number(line.amount) : 0,
            line_narration: narration.trim(),
          })),
        },
      });
      message.success(result?.message || 'Cash Payment Voucher posted.');
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message || 'Could not post Cash Payment Voucher.',
      );
    }
  };

  return (
    <>
      <Modal
        open={open}
        title={
          <div>
            <div>Cash Payment Voucher - {group?.groupNo || ''}</div>
            <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              {group?.clientName || 'Client not provided'}
            </Text>
          </div>
        }
        width={920}
        centered
        maskClosable={false}
        onCancel={onClose}
        destroyOnHidden
        footer={[
          <Button key="cancel" onClick={onClose}>
            Cancel
          </Button>,
          <Button
            key="save"
            type="primary"
            loading={mutation.isPending}
            disabled={
              !isBalanced ||
              accountsLoading ||
              !narration.trim() ||
              !fiscalPeriodId
            }
            onClick={handleSave}
          >
            Create Payment Voucher
          </Button>,
        ]}
      >
        {!fiscalPeriodId && (
          <Alert
            type="warning"
            showIcon
            message="No fiscal period is selected."
            style={{ marginBottom: 12 }}
          />
        )}
        {error && (
          <Alert
            type="error"
            showIcon
            message={error}
            style={{ marginBottom: 12 }}
          />
        )}

        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <div style={{ marginBottom: 4 }}>
            <Text type="secondary">Client: </Text>
            <Text strong>{group?.clientName || '—'}</Text>
            <Text type="secondary" style={{ marginLeft: 16 }}>
              Invoices:{' '}
            </Text>
            <Text strong>{group?.count ?? 0}</Text>
            <Text type="secondary" style={{ marginLeft: 16 }}>
              Expected:{' '}
            </Text>
            <Text strong>{formatCurrency(expected)}</Text>
          </div>

          <Row gutter={16}>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
                Date
              </Text>
              <Input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
                Voucher No.
              </Text>
              <Input
                value="CP-XXXX"
                readOnly
                style={{ background: '#fafafa' }}
              />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
                Voucher Type
              </Text>
              <Input
                value="Cash Payment"
                readOnly
                style={{ background: '#fafafa', fontWeight: 500 }}
              />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
                Group No
              </Text>
              <Input
                value={group?.groupNo || ''}
                readOnly
                style={{ background: '#fafafa' }}
              />
            </Col>
          </Row>

          <div>
            <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
              Narration <Text type="danger">*</Text>
            </Text>
            <TextArea
              rows={2}
              value={narration}
              onChange={(event) => setNarration(event.target.value)}
              placeholder="Auto-generated narration"
            />
          </div>

          {totalDebit > 0 && (!isJournalBalanced || !isWithinRemaining) && (
            <Alert
              type="error"
              showIcon
              message={!isJournalBalanced ? 'Payment voucher is out of balance' : 'Payment exceeds remaining amount'}
              description={
                <div>
                  Debit: {formatCurrency(totalDebit)} · Credit: {formatCurrency(totalCredit)} · Difference: {formatCurrency(Math.abs(difference))}
                  <br />
                  Remaining amount to account: {formatCurrency(expected)}
                </div>
              }
            />
          )}
          {isBalanced && totalDebit < expected - 0.01 && (
            <Alert
              type="info"
              showIcon
              message="Partial payment"
              description={`This voucher will post ${formatCurrency(totalDebit)}. Remaining after posting: ${formatCurrency(expected - totalDebit)}. You can create additional payment vouchers for this expense until the remaining amount reaches zero.`}
            />
          )}

          <Title level={5} style={{ margin: '4px 0 0' }}>
            Journal Lines
          </Title>

          {accountsLoading ? (
            <Spin />
          ) : (
            <Table<VoucherLine>
              size="small"
              pagination={false}
              rowKey="key"
              dataSource={lines}
              columns={[
                {
                  title: 'Dr / Cr',
                  width: 100,
                  render: (_, line) => (
                    <Select
                      value={line.drCr}
                      options={[{ value: 'Dr' }, { value: 'Cr' }]}
                      disabled={line.drCr === 'Cr'}
                      onChange={(value) => updateLine(line.key, { drCr: value })}
                    />
                  ),
                },
                {
                  title: 'Ledger',
                  render: (_, line) => (
                    <Space.Compact style={{ width: '100%' }}>
                      <Select
                        showSearch
                        optionFilterProp="label"
                        style={{ width: 'calc(100% - 36px)' }}
                        value={line.accountId || undefined}
                        disabled={line.drCr === 'Cr'}
                        options={line.drCr === 'Cr' ? accountOptions.filter((option) => { const a = accounts.find((x) => x.id === option.value); return !!a && isCashInHandLedger(a.name); }) : accountOptions}
                        placeholder="Select posting ledger"
                        onChange={(value) => {
                          const account = accounts.find(
                            (item) => item.id === value,
                          );
                          updateLine(line.key, {
                            accountId: value,
                            accountName: account?.name || '',
                          });
                        }}
                      />
                      <Tooltip title="Create COA account">
                        <Button
                          icon={<PlusOutlined />}
                          disabled={line.drCr === 'Cr'}
                          onClick={() => openCreateCoa(line.key)}
                        />
                      </Tooltip>
                    </Space.Compact>
                  ),
                },
                {
                  title: 'Debit',
                  width: 120,
                  align: 'right',
                  render: (_, line) => (
                    <InputNumber
                      min={0}
                      precision={2}
                      disabled={line.drCr !== 'Dr'}
                      value={line.drCr === 'Dr' ? line.amount : 0}
                      onChange={(value) =>
                        line.drCr === 'Dr' &&
                        updateLine(line.key, { amount: Number(value ?? 0) })
                      }
                      style={{ width: '100%' }}
                    />
                  ),
                },
                {
                  title: 'Credit',
                  width: 120,
                  align: 'right',
                  render: (_, line) => (
                    <InputNumber
                      min={0}
                      precision={2}
                      disabled={line.drCr !== 'Cr'}
                      value={line.drCr === 'Cr' ? line.amount : 0}
                      onChange={(value) =>
                        line.drCr === 'Cr' &&
                        updateLine(line.key, { amount: Number(value ?? 0) })
                      }
                      style={{ width: '100%' }}
                    />
                  ),
                },
                {
                  title: '',
                  width: 45,
                  render: (_, line) => (
                    <Button
                      type="text"
                      icon={<DeleteOutlined />}
                      disabled={lines.length <= 2}
                      onClick={() =>
                        setLines((current) =>
                          current.filter((item) => item.key !== line.key),
                        )
                      }
                    />
                  ),
                },
              ]}
            />
          )}

          <Button
            icon={<PlusOutlined />}
            onClick={() =>
              setLines((current) => [
                ...current,
                emptyLine(String(Date.now()), 'Dr'),
              ])
            }
          >
            Add line
          </Button>

          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 24,
              padding: '12px 0 0',
              borderTop: '1px solid #f0f0f0',
            }}
          >
            <div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Debit
              </Text>
              <div style={{ fontWeight: 600, color: '#52c41a' }}>
                {formatCurrency(totalDebit)}
              </div>
            </div>
            <div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Credit
              </Text>
              <div style={{ fontWeight: 600, color: '#f5222d' }}>
                {formatCurrency(totalCredit)}
              </div>
            </div>
            <div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Difference
              </Text>
              <div
                style={{
                  fontWeight: 600,
                  color: Math.abs(difference) < 0.01 ? '#52c41a' : '#ff4d4f',
                }}
              >
                {formatCurrency(difference)}
              </div>
            </div>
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
    </>
  );
}
