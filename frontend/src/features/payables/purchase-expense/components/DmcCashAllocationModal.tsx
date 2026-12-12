import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Button,
  Input,
  InputNumber,
  Modal,
  Select,
  Space,
  Spin,
  Table,
  Tooltip,
  Typography,
  Row,
  Col,
  message,
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import api from '@/lib/api';
import type { Dmc } from '../types/dmc.types';
import { allocateDmcCash } from '../api/dmcApi';
import { isDmcCash } from '../utils/dmc.utils';
import CreateCoaAccountModal, {
  type CreatedCoaAccount,
} from '@/components/coa/CreateCoaAccountModal';
import { formatAmount } from '../utils/formatters';

const { Text, Title } = Typography;
const { TextArea } = Input;

type AllocationRow = {
  key: string;
  accountId: string;
  accountName: string;
  drCr: 'Dr' | 'Cr';
  amount: number;
};

type AccountOption = {
  id: string;
  name: string;
  code?: string;
  is_group?: boolean;
  allow_posting?: boolean;
};

interface Props {
  open: boolean;
  dmc: Dmc | null;
  fiscalPeriodId: number | null;
  onClose: () => void;
  onSuccess: () => void;
}

const emptyLine = (key: string, drCr: 'Dr' | 'Cr'): AllocationRow => ({
  key,
  accountId: '',
  accountName: '',
  drCr,
  amount: 0,
});

export default function DmcCashAllocationModal({
  open,
  dmc,
  fiscalPeriodId,
  onClose,
  onSuccess,
}: Props) {
  const [accounts, setAccounts] = useState<AccountOption[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [lines, setLines] = useState<AllocationRow[]>([]);
  const [date, setDate] = useState('');
  const [narration, setNarration] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [coaOpen, setCoaOpen] = useState(false);
  const [coaLineKey, setCoaLineKey] = useState<string | null>(null);

  const expected = Number(dmc?.totalAmount ?? 0);

  // BP for bank/cheque DMCs, CP for cash DMCs (series chosen on server from mode_of_payment)
  const isCash = dmc ? isDmcCash(dmc) : false;
  const voucherLabel = isCash ? 'Cash Payment Voucher' : 'Bank Payment Voucher';
  const voucherTypeLabel = isCash ? 'Cash Payment' : 'Bank Payment';
  const voucherSeries = isCash ? 'CP' : 'BP';

  const totalDebit = lines.reduce(
    (sum, line) => sum + (line.drCr === 'Dr' ? Number(line.amount) : 0),
    0,
  );
  const totalCredit = lines.reduce(
    (sum, line) => sum + (line.drCr === 'Cr' ? Number(line.amount) : 0),
    0,
  );
  const difference = totalDebit - totalCredit;
  const isBalanced =
    Math.abs(difference) < 0.01 && Math.abs(totalDebit - expected) < 0.01;

  const loadAccounts = useCallback(async () => {
    setAccountsLoading(true);
    try {
      const response = await api.get('/general-ledger/coa/flat', {
        params: {
          is_active: true,
          fiscal_period_id:
            fiscalPeriodId ??
            Number(localStorage.getItem('current_fiscal_period_id')),
        },
      });
      const raw = Array.isArray(response.data)
        ? response.data
        : response.data?.data ?? [];
      setAccounts(
        raw
          .filter(
            (account: AccountOption) =>
              account.allow_posting !== false && !account.is_group,
          )
          .map((account: AccountOption) => ({
            ...account,
            id: String(account.id),
          })),
      );
    } catch {
      setAccounts([]);
      message.error('Failed to load posting ledgers');
    } finally {
      setAccountsLoading(false);
    }
  }, [fiscalPeriodId]);

  useEffect(() => {
    if (!open || !dmc) return;
    const amount = Number(dmc.totalAmount ?? 0);
    const cash = isDmcCash(dmc);
    const typeLabel = cash ? 'Cash Payment' : 'Bank Payment';

    setDate(
      dmc.dmcDate
        ? dayjs(dmc.dmcDate).format('YYYY-MM-DD')
        : todayYmd(),
    );
    setNarration(
      `${typeLabel} - DMC ${dmc.dmcNumber || dmc.dmcId}${
        dmc.paymentPurpose ? ` / ${dmc.paymentPurpose}` : ''
      }`,
    );
    setLines([
      { ...emptyLine('1', 'Dr'), amount },
      { ...emptyLine('2', 'Cr'), amount },
    ]);
    setError(null);
  }, [open, dmc]);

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

  const updateLine = (key: string, patch: Partial<AllocationRow>) => {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    );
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
    if (!dmc || !fiscalPeriodId) {
      setError('Select an open fiscal period before creating this payment voucher.');
      return;
    }
    if (!narration.trim()) {
      setError('Narration is required.');
      return;
    }
    if (!isBalanced) {
      setError(`Lines must balance and total ${formatAmount(expected)}.`);
      return;
    }
    if (lines.some((line) => !line.accountId || Number(line.amount) <= 0)) {
      setError('Every line needs a posting ledger and a positive amount.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await allocateDmcCash({
        dmc_id: dmc.dmcId,
        date,
        fiscal_period_id: fiscalPeriodId,
        narration: narration.trim(),
        lines: lines.map((line) => ({
          account_id: Number(line.accountId),
          debit: line.drCr === 'Dr' ? Number(line.amount) : 0,
          credit: line.drCr === 'Cr' ? Number(line.amount) : 0,
          line_narration: '',
        })),
      });
      message.success(`DMC ${voucherTypeLabel} voucher posted`);
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(
        err?.response?.data?.message ||
          `Failed to create ${voucherLabel.toLowerCase()}`,
      );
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
              {isCash ? 'Create Cash Payment Voucher' : 'Bank Payment Voucher'}{' '}
              - DMC {dmc?.dmcNumber || dmc?.dmcId || ''}
            </div>
            <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
              {dmc?.paymentPurpose || 'Purpose not provided'}
            </Text>
          </div>
        }
        width={920}
        onCancel={onClose}
        destroyOnClose
        footer={[
          <Button key="cancel" onClick={onClose}>
            Cancel
          </Button>,
          <Button
            key="accept"
            type="primary"
            loading={saving}
            disabled={!isBalanced || accountsLoading || !narration.trim()}
            onClick={handleSave}
          >
            Create {voucherLabel}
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
            <Text type="secondary">Purpose: </Text>
            <Text strong>{dmc?.paymentPurpose || '—'}</Text>
            <Text type="secondary" style={{ marginLeft: 16 }}>
              Expected:{' '}
            </Text>
            <Text strong>
              {formatAmount(expected)}
            </Text>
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
                value={`${voucherSeries}-XXXX`}
                readOnly
                style={{ background: '#fafafa' }}
              />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
                Voucher Type
              </Text>
              <Input
                value={voucherTypeLabel}
                readOnly
                style={{ background: '#fafafa', fontWeight: 500 }}
              />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
                DMC No
              </Text>
              <Input
                value={dmc?.dmcNumber || `DMC-${dmc?.dmcId || ''}`}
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

          {!isBalanced && totalDebit > 0 && (
            <Alert
              type="error"
              showIcon
              message="Out of balance"
              description={
                <div>
                  Debit: {formatAmount(totalDebit)} · Credit:{' '}
                  {formatAmount(totalCredit)} · Diff:{' '}
                  {formatAmount(Math.abs(difference))}
                  <br />
                  Expected total: {formatAmount(expected)}
                </div>
              }
            />
          )}

          <Title level={5} style={{ margin: '4px 0 0' }}>
            Journal Lines
          </Title>

          {accountsLoading ? (
            <Spin />
          ) : (
            <Table<AllocationRow>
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
                        options={accountOptions}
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
                {formatAmount(totalDebit)}
              </div>
            </div>
            <div>
              <Text type="secondary" style={{ fontSize: 12 }}>
                Credit
              </Text>
              <div style={{ fontWeight: 600, color: '#f5222d' }}>
                {formatAmount(totalCredit)}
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
                {formatAmount(difference)}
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