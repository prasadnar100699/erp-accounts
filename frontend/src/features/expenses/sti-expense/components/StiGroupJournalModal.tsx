import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, DatePicker, Divider, Input, InputNumber, message, Modal,
  Select, Space, Table, Typography,
} from 'antd';
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { useQueryClient } from '@tanstack/react-query';
import api from '../../../../lib/api';
import { bookStiGroup, useMergedStiGroupDetail } from '../api/expenseApi';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';

const { Text } = Typography;

type Account = { id: number; code: string; name: string };
type JournalLine = {
  key: string;
  drCr: 'Dr' | 'Cr';
  accountId?: number;
  amount: number;
  narration?: string;
};

interface Props {
  open: boolean;
  groupId: number | null;
  onClose: () => void;
  onSuccess: () => void;
}

const EMPTY_LINES: JournalLine[] = [
  { key: '1', drCr: 'Dr', amount: 0 },
  { key: '2', drCr: 'Cr', amount: 0 },
];

const StiGroupJournalModal: React.FC<Props> = ({ open, groupId, onClose, onSuccess }) => {
  const qc = useQueryClient();
  const { data: detail, isLoading } = useMergedStiGroupDetail(open ? groupId : null);
  const {
    currentFiscalPeriod,
    allFiscalPeriods,
    switchFiscalPeriod,
    loading: fiscalPeriodLoading,
  } = useFiscalPeriod();
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [accountsLoading, setAccountsLoading] = useState(false);
  const [voucherDate, setVoucherDate] = useState(dayjs(todayYmd()));
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<JournalLine[]>(EMPTY_LINES);
  const [saving, setSaving] = useState(false);
  const [fiscalPeriodId, setFiscalPeriodId] = useState<number | null>(null);

  const openFiscalPeriods = useMemo(
    () => allFiscalPeriods.filter((period) => period.status === 'OPEN' && !period.locked),
    [allFiscalPeriods],
  );

  useEffect(() => {
    const activePeriod =
      openFiscalPeriods.find((period) => period.id === currentFiscalPeriod?.id) ??
      openFiscalPeriods[0] ??
      null;
    setFiscalPeriodId(activePeriod?.id ?? null);
  }, [currentFiscalPeriod?.id, openFiscalPeriods]);

  useEffect(() => {
    if (!open) return;
    setVoucherDate(dayjs(todayYmd()));
    setNarration('');
    setLines(EMPTY_LINES.map((line) => ({ ...line })));
  }, [open, groupId]);

  useEffect(() => {
    if (!open || !fiscalPeriodId) return;
    const load = async () => {
      try {
        setAccountsLoading(true);
        const response = await api.get('/general-ledger/coa/flat', {
          params: { is_active: true, fiscal_period_id: fiscalPeriodId },
        });
        const raw = Array.isArray(response.data) ? response.data : response.data?.data ?? [];
        setAccounts(raw.map((a: any) => ({
          id: Number(a.id),
          code: String(a.code ?? ''),
          name: String(a.name ?? ''),
        })));
      } catch {
        message.error('Unable to load chart of accounts.');
        setAccounts([]);
      } finally {
        setAccountsLoading(false);
      }
    };
    void load();
  }, [open, fiscalPeriodId]);

  const totalDebit = useMemo(
    () => lines.filter((line) => line.drCr === 'Dr').reduce((sum, line) => sum + Number(line.amount || 0), 0),
    [lines],
  );
  const totalCredit = useMemo(
    () => lines.filter((line) => line.drCr === 'Cr').reduce((sum, line) => sum + Number(line.amount || 0), 0),
    [lines],
  );
  const balanced = Math.abs(totalDebit - totalCredit) < 0.005;
  const remaining = Number(detail?.remainingAmount ?? 0);
  const overGroupBalance = totalDebit - remaining > 0.005;

  const updateLine = (key: string, patch: Partial<JournalLine>) => {
    setLines((prev) => prev.map((line) => line.key === key ? { ...line, ...patch } : line));
  };

  const submit = async () => {
    if (!groupId || !detail) return;
    if (remaining <= 0.01) {
      message.warning('This merged STI group is fully accounted for.');
      return;
    }
    if (!balanced || totalDebit <= 0 || overGroupBalance ||
        lines.some((line) => !line.accountId || !Number.isFinite(line.amount) || line.amount <= 0)) {
      message.error(`Enter valid journal lines. Debit and credit must balance, and the JV cannot exceed the group balance of ${formatCurrency(remaining)}.`);
      return;
    }

    if (!fiscalPeriodId) {
      message.error('Select an active fiscal period before creating a JV.');
      return;
    }

    try {
      setSaving(true);
      const result = await bookStiGroup(groupId, {
        voucher_date: voucherDate.format('YYYY-MM-DD'),
        fiscal_period_id: fiscalPeriodId,
        narration: narration.trim(),
        lines: lines.map((line) => ({
          account_id: Number(line.accountId),
          debit: line.drCr === 'Dr' ? Number(line.amount) : 0,
          credit: line.drCr === 'Cr' ? Number(line.amount) : 0,
          line_narration: line.narration || '',
        })),
      });
      message.success(result?.message ?? 'Journal voucher posted successfully.');
      await qc.invalidateQueries({ queryKey: ['expense'] });
      await qc.invalidateQueries({ queryKey: ['cashier'] });
      onSuccess();
    } catch (error: any) {
      message.error(error?.response?.data?.message ?? 'Failed to create journal voucher.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onCancel={onClose}
      width={1100}
      centered
      destroyOnHidden
      maskClosable={false}
      title={detail ? `Create JV — ${detail.groupNo}` : 'Create JV'}
      okText="Post JV"
      confirmLoading={saving}
      onOk={submit}
      okButtonProps={{
        disabled: !detail || remaining <= 0.01 || !fiscalPeriodId || fiscalPeriodLoading,
      }}
    >
      {detail && (
        <>
          <Alert
            type="info"
            showIcon
            message={`Merged STI Group ${detail.groupNo} · ${detail.clientName}`}
            description="This JV is posted against the merged group as a whole. You do not need to select STI invoices or allocate amounts to individual invoices. After the first successful JV, every STI in this group becomes visible in Cashier."
            style={{ marginBottom: 16 }}
          />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 12 }}>
            <div><Text type="secondary">Group Total</Text><div><Text strong>{formatCurrency(Number(detail.totalAmount))}</Text></div></div>
            <div><Text type="secondary">Already Posted through JVs</Text><div><Text strong>{formatCurrency(Number(detail.postedAmount))}</Text></div></div>
            <div><Text type="secondary">Available for this JV</Text><div><Text strong type={remaining > 0 ? 'success' : 'secondary'}>{formatCurrency(remaining)}</Text></div></div>
          </div>
          <Divider />
          <Text strong>Journal Voucher Details</Text>
          <Space wrap style={{ display: 'flex', margin: '12px 0' }}>
            <div>
              <Text type="secondary">Voucher Date</Text>
              <div><DatePicker value={voucherDate} onChange={(value) => value && setVoucherDate(value)} /></div>
            </div>
            <div style={{ flex: 1, minWidth: 280 }}>
              <Text type="secondary">Narration</Text>
              <Input value={narration} onChange={(event) => setNarration(event.target.value)} placeholder="Narration for this JV" />
            </div>
            <div style={{ minWidth: 240 }}>
              <Text type="secondary">Fiscal Period</Text>
              <Select
                style={{ display: 'block', width: '100%' }}
                placeholder="Select an open fiscal period"
                loading={fiscalPeriodLoading}
                value={fiscalPeriodId ?? undefined}
                options={openFiscalPeriods.map((period) => ({
                  value: period.id,
                  label: period.period_name || `${period.year} (${period.start_date} - ${period.end_date})`,
                }))}
                onChange={async (value: number) => {
                  try {
                    await switchFiscalPeriod(value);
                    setFiscalPeriodId(value);
                  } catch (error) {
                    message.error(
                      error instanceof Error ? error.message : 'Unable to select fiscal period.',
                    );
                  }
                }}
              />
            </div>
          </Space>
          {openFiscalPeriods.length === 0 && !fiscalPeriodLoading && (
            <Alert
              type="warning"
              showIcon
              message="No open fiscal period is available."
              description="Create or open a fiscal period in Fiscal Period settings before posting this JV."
              style={{ marginBottom: 12 }}
            />
          )}
          <Table
            rowKey="key"
            size="small"
            pagination={false}
            dataSource={lines}
            columns={[
              {
                title: 'Dr / Cr',
                width: 95,
                render: (_: unknown, line: JournalLine) => (
                  <Select value={line.drCr} style={{ width: 80 }} onChange={(value) => updateLine(line.key, { drCr: value })}>
                    <Select.Option value="Dr">Dr</Select.Option>
                    <Select.Option value="Cr">Cr</Select.Option>
                  </Select>
                ),
              },
              {
                title: 'Ledger',
                render: (_: unknown, line: JournalLine) => (
                  <Select
                    showSearch
                    optionFilterProp="label"
                    loading={accountsLoading}
                    value={line.accountId}
                    placeholder="Select ledger"
                    style={{ width: '100%' }}
                    onChange={(value) => updateLine(line.key, { accountId: value })}
                    options={accounts.map((account) => ({ value: account.id, label: `${account.code} ${account.name}`.trim() }))}
                  />
                ),
              },
              {
                title: 'Amount',
                width: 170,
                align: 'right' as const,
                render: (_: unknown, line: JournalLine) => (
                  <InputNumber
                    min={0}
                    max={remaining}
                    precision={2}
                    value={line.amount}
                    style={{ width: 150 }}
                    onChange={(value) => updateLine(line.key, { amount: Number(value ?? 0) })}
                  />
                ),
              },
              {
                title: 'Line Narration',
                width: 220,
                render: (_: unknown, line: JournalLine) => (
                  <Input value={line.narration} onChange={(event) => updateLine(line.key, { narration: event.target.value })} placeholder="Optional" />
                ),
              },
              {
                title: '',
                width: 55,
                render: (_: unknown, line: JournalLine) => (
                  <Button danger type="text" icon={<DeleteOutlined />} disabled={lines.length <= 2}
                    onClick={() => setLines((prev) => prev.filter((item) => item.key !== line.key))} />
                ),
              },
            ]}
          />
          <Space style={{ marginTop: 8 }}>
            <Button icon={<PlusOutlined />} onClick={() => setLines((prev) => [...prev, {
              key: `${Date.now()}-${prev.length}`, drCr: 'Dr', amount: 0,
            }])}>Add Line</Button>
          </Space>
          <Divider />
          <Space size="large" wrap>
            <Text strong>Total Debit: {formatCurrency(totalDebit)}</Text>
            <Text strong>Total Credit: {formatCurrency(totalCredit)}</Text>
            <Text type={balanced ? 'success' : 'danger'} strong>{balanced ? 'Balanced' : `Difference: ${formatCurrency(Math.abs(totalDebit - totalCredit))}`}</Text>
            <Text type={overGroupBalance ? 'danger' : 'secondary'}>Remaining after this JV: {formatCurrency(Math.max(remaining - totalDebit, 0))}</Text>
          </Space>
          {overGroupBalance && <Alert type="error" showIcon style={{ marginTop: 12 }} message="JV amount exceeds the remaining merged group amount." />}
        </>
      )}
    </Modal>
  );
};

export default StiGroupJournalModal;
