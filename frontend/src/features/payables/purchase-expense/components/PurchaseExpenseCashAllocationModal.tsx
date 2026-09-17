import React, { useEffect, useMemo, useState } from 'react';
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
  Typography,
  message,
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import api from '@/lib/api';

const { Text } = Typography;

type AllocationRow = {
  key: string;
  accountId: string;
  accountName: string;
  drCr: 'Dr' | 'Cr';
  amount: number;
  narration: string;
};

export type PendingAllocation = {
  paymentId: number;
  expenseId: number;
  invoiceNumber?: string | null;
  paymentDate?: string | null;
  payeeName?: string | null;
  amount: number;
  localAmount: number;
  currencyCode?: string | null;
  localCurrency?: string | null;
  cashLedgerId?: number | null;
  narration?: string | null;
};

type AccountOption = { id: string; name: string; code?: string; is_group?: boolean; allow_posting?: boolean };

interface Props {
  open: boolean;
  row: PendingAllocation | null;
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
  narration: '',
});

export default function PurchaseExpenseCashAllocationModal({
  open,
  row,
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

  const expected = Number(row?.localAmount ?? row?.amount ?? 0);
  const totalDebit = lines.reduce((sum, line) => sum + (line.drCr === 'Dr' ? Number(line.amount) : 0), 0);
  const totalCredit = lines.reduce((sum, line) => sum + (line.drCr === 'Cr' ? Number(line.amount) : 0), 0);
  const difference = totalDebit - totalCredit;
  const isBalanced = Math.abs(difference) < 0.01 && Math.abs(totalDebit - expected) < 0.01;

  useEffect(() => {
    if (!open || !row) return;
    const amount = Number(row.localAmount ?? row.amount ?? 0);
    setDate(row.paymentDate ? dayjs(row.paymentDate).format('YYYY-MM-DD') : dayjs().format('YYYY-MM-DD'));
    setNarration(row.narration || `Cash allocation - PE ${row.invoiceNumber || row.expenseId}`);
    setLines([
      { ...emptyLine('1', 'Dr'), amount },
      { ...emptyLine('2', 'Cr'), accountId: row.cashLedgerId ? String(row.cashLedgerId) : '', amount },
    ]);
    setError(null);
  }, [open, row]);

  useEffect(() => {
    if (!open) return;
    const loadAccounts = async () => {
      setAccountsLoading(true);
      try {
        const response = await api.get('/general-ledger/coa/flat', {
          params: {
            is_active: true,
            fiscal_period_id: fiscalPeriodId ?? Number(localStorage.getItem('current_fiscal_period_id')),
          },
        });
        const raw = Array.isArray(response.data) ? response.data : response.data?.data ?? [];
        setAccounts(raw.filter((account: AccountOption) => account.allow_posting !== false && !account.is_group).map((account: AccountOption) => ({
          ...account,
          id: String(account.id),
        })));
      } catch {
        setAccounts([]);
        message.error('Failed to load posting ledgers');
      } finally {
        setAccountsLoading(false);
      }
    };
    loadAccounts();
  }, [open, fiscalPeriodId]);

  const accountOptions = useMemo(
    () => accounts.map((account) => ({
      value: account.id,
      label: `${account.code ? `${account.code} - ` : ''}${account.name}`,
    })),
    [accounts],
  );

  const updateLine = (key: string, patch: Partial<AllocationRow>) => {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  };

  const handleSave = async () => {
    if (!row || !fiscalPeriodId) {
      setError('Select an open fiscal period before allocating this payment.');
      return;
    }
    if (!isBalanced) {
      setError(`Lines must balance and total ${expected.toFixed(2)} ${row.localCurrency || ''}.`);
      return;
    }
    if (lines.some((line) => !line.accountId || Number(line.amount) <= 0)) {
      setError('Every line needs a posting ledger and a positive amount.');
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await api.post(`/purchase-expense-payments/${row.paymentId}/allocate`, {
        date,
        fiscal_period_id: fiscalPeriodId,
        narration,
        lines: lines.map((line) => ({
          account_id: Number(line.accountId),
          debit: line.drCr === 'Dr' ? Number(line.amount) : 0,
          credit: line.drCr === 'Cr' ? Number(line.amount) : 0,
          line_narration: line.narration || '',
        })),
      });
      message.success('Cash allocation posted');
      onSuccess();
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.message || 'Failed to post cash allocation');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      title={
        <div>
          <div>Add Entries - Invoice {row?.invoiceNumber || row?.expenseId || ''}</div>
          <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
            {row?.payeeName || 'Payee not provided'}
          </Text>
        </div>
      }
      width={900}
      onCancel={onClose}
      destroyOnClose
      footer={[
        <Button key="cancel" onClick={onClose}>Cancel</Button>,
        <Button
          key="accept"
          type="primary"
          loading={saving}
          disabled={!isBalanced || accountsLoading}
          onClick={handleSave}
        >
          Accept
        </Button>,
      ]}
    >
      {!fiscalPeriodId && <Alert type="warning" showIcon message="No fiscal period is selected." style={{ marginBottom: 12 }} />}
      {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
      <Space direction="vertical" style={{ width: '100%' }} size={12}>
        <Space wrap>
          <label>
            <Text type="secondary">Date</Text>
            <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          </label>
          <label style={{ minWidth: 360 }}>
            <Text type="secondary">Narration</Text>
            <Input value={narration} onChange={(event) => setNarration(event.target.value)} />
          </label>
          <Text strong>
            Expected: {row?.localCurrency || ''} {expected.toLocaleString(undefined, { minimumFractionDigits: 2 })}
          </Text>
        </Space>

        {accountsLoading ? <Spin /> : (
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
                  <Select value={line.drCr} options={[{ value: 'Dr' }, { value: 'Cr' }]} onChange={(value) => updateLine(line.key, { drCr: value })} />
                ),
              },
              {
                title: 'Ledger',
                render: (_, line) => (
                  <Select
                    showSearch
                    optionFilterProp="label"
                    style={{ width: '100%' }}
                    value={line.accountId || undefined}
                    options={accountOptions}
                    placeholder="Select posting ledger"
                    onChange={(value) => {
                      const account = accounts.find((item) => item.id === value);
                      updateLine(line.key, { accountId: value, accountName: account?.name || '' });
                    }}
                  />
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
                    onChange={(value) => line.drCr === 'Dr' && updateLine(line.key, { amount: Number(value ?? 0) })}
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
                    onChange={(value) => line.drCr === 'Cr' && updateLine(line.key, { amount: Number(value ?? 0) })}
                    style={{ width: '100%' }}
                  />
                ),
              },
              {
                title: 'Narration',
                width: 220,
                render: (_, line) => <Input value={line.narration} onChange={(event) => updateLine(line.key, { narration: event.target.value })} />,
              },
              {
                title: '',
                width: 45,
                render: (_, line) => <Button type="text" icon={<DeleteOutlined />} disabled={lines.length <= 2} onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))} />,
              },
            ]}
          />
        )}

        <Button icon={<PlusOutlined />} onClick={() => setLines((current) => [...current, emptyLine(String(Date.now()), 'Dr')])}>Add line</Button>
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
            <Text type="secondary" style={{ fontSize: 12 }}>Debit</Text>
            <div style={{ fontWeight: 600, color: '#52c41a' }}>{totalDebit.toFixed(2)}</div>
          </div>
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>Credit</Text>
            <div style={{ fontWeight: 600, color: '#f5222d' }}>{totalCredit.toFixed(2)}</div>
          </div>
          <div>
            <Text type="secondary" style={{ fontSize: 12 }}>Difference</Text>
            <div style={{ fontWeight: 600, color: Math.abs(difference) < 0.01 ? '#52c41a' : '#ff4d4f' }}>
              {difference.toFixed(2)}
            </div>
          </div>
        </div>
      </Space>
    </Modal>
  );
}
