import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert, Button, Col, Input, InputNumber, message, Modal, Row, Select, Space,
  Spin, Table, Typography,
} from 'antd';
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { useQueryClient } from '@tanstack/react-query';
import api from '../../../../lib/api';
import { createStiGroupPayment, useMergedStiGroupDetail } from '../api/expenseApi';
import { formatCurrency } from '@/lib/currencyFormatting';
import { useFiscalPeriod } from '@/context/FiscalPeriodContext';

const { Text, Title } = Typography;

type Account = { id: string; code: string; name: string; is_group?: boolean; allow_posting?: boolean; is_default_control?: boolean };
type PayLine = { key: string; drCr: 'Dr' | 'Cr'; accountId: string; amount: number; locked?: boolean };
type PaymentMode = 'BANK_TRANSFER' | 'CHEQUE' | 'CASH';

interface Props {
  open: boolean;
  groupId: number | null;
  onClose: () => void;
  onSuccess: () => void;
}

const emptyLine = (key: string, drCr: 'Dr' | 'Cr', amount = 0): PayLine => ({
  key, drCr, accountId: '', amount,
});

const normalize = (a: Account) =>
  a.name.toLowerCase().replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();

function findCashInHandLedger(accounts: Account[]) {
  return (
    accounts.find((a) => normalize(a).includes('cash in hand')) ??
    accounts.find((a) => a.is_default_control && normalize(a).includes('cash')) ??
    accounts.find((a) => normalize(a).includes('cash')) ??
    null
  );
}

const StiGroupPaymentModal: React.FC<Props> = ({ open, groupId, onClose, onSuccess }) => {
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
  const [lines, setLines] = useState<PayLine[]>([]);
  const [date, setDate] = useState(todayYmd());
  const [mode, setMode] = useState<PaymentMode>('CASH');
  const [reference, setReference] = useState('');
  const [narration, setNarration] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [fiscalPeriodId, setFiscalPeriodId] = useState<number | null>(null);
  const openFiscalPeriods = useMemo(
    () => allFiscalPeriods.filter((period) => period.status === 'OPEN' && !period.locked),
    [allFiscalPeriods],
  );
  const expected = Number(detail?.totalAmount ?? 0);
  const cashInHand = useMemo(() => findCashInHandLedger(accounts), [accounts]);
  const isCash = mode === 'CASH';
  const voucherTypeLabel = isCash ? 'Cash Payment' : 'Bank Payment';

  const totalDebit = lines.reduce((s, l) => s + (l.drCr === 'Dr' ? Number(l.amount) : 0), 0);
  const totalCredit = lines.reduce((s, l) => s + (l.drCr === 'Cr' ? Number(l.amount) : 0), 0);
  const difference = totalDebit - totalCredit;
  const isBalanced = Math.abs(difference) < 0.01 && Math.abs(totalDebit - expected) < 0.01;

  useEffect(() => {
    const activePeriod =
      openFiscalPeriods.find((period) => period.id === currentFiscalPeriod?.id) ??
      openFiscalPeriods[0] ??
      null;
    setFiscalPeriodId(activePeriod?.id ?? null);
  }, [currentFiscalPeriod?.id, openFiscalPeriods]);

  // load COA
  useEffect(() => {
    if (!open) return;
    (async () => {
      try {
        setAccountsLoading(true);
        const res = await api.get('/general-ledger/coa/flat', {
          params: { is_active: true, fiscal_period_id: fiscalPeriodId || undefined },
        });
        const raw = Array.isArray(res.data) ? res.data : res.data?.data ?? [];
        setAccounts(
          raw
            .filter((a: Account) => a.allow_posting !== false && !a.is_group)
            .map((a: any) => ({ ...a, id: String(a.id), code: String(a.code ?? ''), name: String(a.name ?? '') })),
        );
      } catch {
        setAccounts([]);
        message.error('Failed to load posting ledgers');
      } finally {
        setAccountsLoading(false);
      }
    })();
  }, [open, fiscalPeriodId]);

  // initialise when detail arrives
  useEffect(() => {
    if (!open || !detail) return;
    setDate(todayYmd());
    setMode('CASH');
    setReference('');
    setNarration(`STI merged group payment - ${detail.groupNo} / ${detail.clientName}`);
    setLines([emptyLine('1', 'Dr', detail.totalAmount), emptyLine('2', 'Cr', detail.totalAmount)]);
    setError(null);
  }, [open, detail]);

  // lock Cash in Hand as the credit ledger in CASH mode
  useEffect(() => {
    if (!open) return;
    setLines((cur) =>
      cur.map((l) => {
        if (l.key !== '2') return l;
        return isCash
          ? { ...l, drCr: 'Cr', accountId: cashInHand?.id ?? '', locked: true }
          : { ...l, accountId: l.locked ? '' : l.accountId, locked: false };
      }),
    );
  }, [open, isCash, cashInHand]);

  const options = useMemo(
    () => accounts.map((a) => ({ value: a.id, label: `${a.code ? `${a.code} - ` : ''}${a.name}` })),
    [accounts],
  );

  const updateLine = (key: string, patch: Partial<PayLine>) =>
    setLines((cur) => cur.map((l) => (l.key === key ? { ...l, ...patch } : l)));

  const handleSave = async () => {
    if (!groupId || !detail) return;
    if (!fiscalPeriodId) return setError('Select an open fiscal period first.');
    if (!narration.trim()) return setError('Narration is required.');
    if (isCash && !cashInHand) return setError('A posting Cash in Hand ledger is not configured.');
    if (!isBalanced)
      return setError(`Lines must balance and total ${formatCurrency(expected)}.`);
    if (lines.some((l) => !l.accountId || Number(l.amount) <= 0))
      return setError('Every line needs a ledger and a positive amount.');
    const creditLine = lines.find((l) => l.drCr === 'Cr');
    if (!creditLine) return setError('Add a credit line for the cash / bank ledger.');

    setSaving(true);
    setError(null);
    try {
      const res = await createStiGroupPayment(groupId, {
        payment_mode: mode,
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
        message.warning(`Payment already exists (voucher: ${res.voucher_number ?? ''})`);
      } else {
        message.success(
          res?.message ||
            `${voucherTypeLabel} voucher posted${res?.voucher_number ? ` · ${res.voucher_number}` : ''}`,
        );
      }
      await qc.invalidateQueries({ queryKey: ['expense'] });
      onSuccess();
    } catch (err: any) {
      const msg = err?.response?.data?.message || `Failed to create ${voucherTypeLabel.toLowerCase()} voucher`;
      setError(Array.isArray(msg) ? msg.join(', ') : String(msg));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      width={920}
      centered
      maskClosable={false}
      destroyOnHidden
      onCancel={onClose}
      title={
        <div>
          <div>{`STI Group ${voucherTypeLabel} Voucher${detail ? ` - ${detail.groupNo}` : ''}`}</div>
          <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
            {detail?.clientName ?? ''}
          </Text>
        </div>
      }
      footer={[
        <Button key="cancel" onClick={onClose}>Cancel</Button>,
        <Button
          key="save"
          type="primary"
          loading={saving}
          disabled={
            !isBalanced || accountsLoading || !narration.trim() ||
            (isCash && !cashInHand) || !fiscalPeriodId || fiscalPeriodLoading
          }
          onClick={handleSave}
        >
          Create {voucherTypeLabel} Voucher
        </Button>,
      ]}
    >
      <Spin spinning={isLoading}>
        {error && <Alert type="error" showIcon message={error} style={{ marginBottom: 12 }} />}
        {openFiscalPeriods.length === 0 && !fiscalPeriodLoading && (
          <Alert
            type="warning"
            showIcon
            message="No open fiscal period is available."
            description="Create or open a fiscal period in Fiscal Period settings before creating this payment voucher."
            style={{ marginBottom: 12 }}
          />
        )}

        <Space direction="vertical" style={{ width: '100%' }} size={12}>
          <div>
            <Text type="secondary">Client: </Text>
            <Text strong>{detail?.clientName || '—'}</Text>
            <Text type="secondary" style={{ marginLeft: 16 }}>Group total: </Text>
            <Text strong>{formatCurrency(expected)}</Text>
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
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'CASH', label: 'Cash' },
                  { value: 'BANK_TRANSFER', label: 'Bank Transfer' },
                  { value: 'CHEQUE', label: 'Cheque' },
                ]}
              />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>Voucher No.</Text>
              <Input value={isCash ? 'CP-XXXX' : 'BP-XXXX'} readOnly style={{ background: '#fafafa' }} />
            </Col>
            <Col span={6}>
              <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
                {mode === 'CHEQUE' ? 'Cheque No' : 'Reference'}
              </Text>
              <Input
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder={mode === 'CHEQUE' ? 'Cheque number' : 'Txn / reference'}
              />
            </Col>
          </Row>

          <div style={{ maxWidth: 360 }}>
            <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>Fiscal Period</Text>
            <Select
              style={{ width: '100%' }}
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
                } catch (selectionError) {
                  setError(
                    selectionError instanceof Error
                      ? selectionError.message
                      : 'Unable to select fiscal period.',
                  );
                }
              }}
            />
          </div>

          <div>
            <Text type="secondary" style={{ display: 'block', marginBottom: 4 }}>
              Narration <Text type="danger">*</Text>
            </Text>
            <Input.TextArea rows={2} value={narration} onChange={(e) => setNarration(e.target.value)} />
          </div>

          {!isBalanced && totalDebit > 0 && (
            <Alert
              type="error"
              showIcon
              message="Out of balance"
              description={`Debit ${formatCurrency(totalDebit)} · Credit ${formatCurrency(totalCredit)} · Expected ${formatCurrency(expected)}`}
            />
          )}

          <Title level={5} style={{ margin: '4px 0 0' }}>Journal Lines</Title>
          <Table<PayLine>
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
                    disabled={l.locked}
                    options={[{ value: 'Dr' }, { value: 'Cr' }]}
                    onChange={(v) => updateLine(l.key, { drCr: v })}
                  />
                ),
              },
              {
                title: 'Ledger',
                render: (_, l) => (
                  <Select
                    showSearch
                    optionFilterProp="label"
                    style={{ width: '100%' }}
                    loading={accountsLoading}
                    value={l.accountId || undefined}
                    options={options}
                    disabled={l.locked}
                    placeholder="Select posting ledger"
                    onChange={(v) => updateLine(l.key, { accountId: v })}
                  />
                ),
              },
              {
                title: 'Debit',
                width: 130,
                align: 'right',
                render: (_, l) => (
                  <InputNumber
                    min={0} precision={2} style={{ width: '100%' }}
                    disabled={l.drCr !== 'Dr'}
                    value={l.drCr === 'Dr' ? l.amount : 0}
                    onChange={(v) => l.drCr === 'Dr' && updateLine(l.key, { amount: Number(v ?? 0) })}
                  />
                ),
              },
              {
                title: 'Credit',
                width: 130,
                align: 'right',
                render: (_, l) => (
                  <InputNumber
                    min={0} precision={2} style={{ width: '100%' }}
                    disabled={l.drCr !== 'Cr'}
                    value={l.drCr === 'Cr' ? l.amount : 0}
                    onChange={(v) => l.drCr === 'Cr' && updateLine(l.key, { amount: Number(v ?? 0) })}
                  />
                ),
              },
              {
                title: '',
                width: 45,
                render: (_, l) => (
                  <Button
                    type="text" danger icon={<DeleteOutlined />}
                    disabled={lines.length <= 2 || l.locked}
                    onClick={() => setLines((cur) => cur.filter((x) => x.key !== l.key))}
                  />
                ),
              },
            ]}
          />

          {!isCash && (
            <Button
              icon={<PlusOutlined />}
              onClick={() => setLines((cur) => [...cur, emptyLine(String(Date.now()), 'Dr')])}
            >
              Add line
            </Button>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 24, paddingTop: 12, borderTop: '1px solid #f0f0f0' }}>
            {([
              ['Debit', formatCurrency(totalDebit), '#52c41a'],
              ['Credit', formatCurrency(totalCredit), '#f5222d'],
              ['Difference', formatCurrency(difference), Math.abs(difference) < 0.01 ? '#52c41a' : '#ff4d4f'],
            ] as const).map(([label, value, color]) => (
              <div key={label}>
                <Text type="secondary" style={{ fontSize: 12 }}>{label}</Text>
                <div style={{ fontWeight: 600, color }}>{value}</div>
              </div>
            ))}
          </div>
        </Space>
      </Spin>
    </Modal>
  );
};

export default StiGroupPaymentModal;