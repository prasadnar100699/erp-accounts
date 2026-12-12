// frontend/src/features/ar/ReceivePaymentModalFinal.tsx

import { useState, useEffect, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Alert, Button, Col, ConfigProvider, DatePicker, Flex, Form, Input, InputNumber,
  Modal, Row, Segmented, Select, Spin, Table, Typography, theme,
} from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import dayjs, { Dayjs } from 'dayjs';
import toast from 'react-hot-toast';
import { ARCustomer } from '../../types/ar.types';
import { formatCurrency } from '../../lib/ar-utils';
import api from '@/lib/api';
import { useCompanyCurrency } from '@/hooks/useCompanyCurrency';
import { formatCurrency as formatCurrencyFromMaster } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';

const { Text } = Typography;

type PaymentType = 'AGAINST_INVOICE' | 'ON_ACCOUNT' | 'ADVANCE';
type ModeKind = 'CASH' | 'CHEQUE' | 'DD' | 'UPI' | 'WALLET' | 'BANK_TRANSFER' | 'OTHER';

interface InvoiceOption {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  outstanding: number;
}

interface PaymentMode {
  id: number;
  name: string;
  code?: string;
  category?: 'CASH' | 'BANK' | 'CHEQUE' | 'WALLET';
}

interface MappedBank {
  bank_id: number;
  bank_name: string;
  ledger_account_id: number;
  ledger_code?: string;
  ledger_name?: string;
  currency?: string;
  balance?: number;
}

interface CashLedger {
  ledger_account_id: number;
  ledger_code: string;
  ledger_name: string;
  currency?: string;
  balance?: number;
  is_default?: boolean;
}

interface FormValues {
  date: Dayjs;
  amount?: number | null;
  mode?: string;
  ledgerAccountId?: number;
  remarks?: string;
}

interface Props {
  customer: ARCustomer | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

/** Single source of truth for mode type (used by UI, validation and payload). */
const getModeKind = (mode?: PaymentMode): ModeKind => {
  if (mode?.category === 'CASH') return 'CASH';
  if (mode?.category === 'CHEQUE') return 'CHEQUE';
  if (mode?.category === 'WALLET') return 'WALLET';
  if (mode?.category === 'BANK') {
    const code = (mode.code || mode.name).toUpperCase();
    if (code === 'OV' || code.includes('ORDRE') || code.includes('VIREMENT')) return 'BANK_TRANSFER';
    return 'BANK_TRANSFER';
  }
  const m = (mode?.name || '').toLowerCase().trim();
  if (/cheque|check|chq/.test(m)) return 'CHEQUE';
  if (m.includes('demand draft') || /\bdd\b/.test(m)) return 'DD';
  if (m.includes('upi')) return 'UPI';
  if (/\bcash\b/.test(m)) return 'CASH';
  if (/transfer|neft|rtgs|imps/.test(m)) return 'BANK_TRANSFER';
  return 'OTHER';
};

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const formatDate = (value: string) => {
  const d = dayjs(value);
  return d.isValid() ? d.format('DD/MM/YYYY') : '—';
};

const formatBalance = (acc: { balance?: number; currency?: string }) => {
  const bal = acc.balance ?? 0;
  return `${bal < 0 ? '-' : ''}${formatCurrencyFromMaster(Math.abs(bal), {
    currencyCode: acc.currency,
  })}`;
};

export const ReceivePaymentModalFinal: React.FC<Props> = (props) => {
  if (!props.isOpen || !props.customer) return null;
  // Remounts per open / customer, so no stale form state is carried over
  return (
    <ConfigProvider theme={{ algorithm: theme.compactAlgorithm }}>
      <ReceiptForm key={props.customer.id} {...props} customer={props.customer} />
    </ConfigProvider>
  );
};

const ReceiptForm: React.FC<Props & { customer: ARCustomer }> = ({
  customer,
  onClose,
  onSuccess,
}) => {
  const queryClient = useQueryClient();
  const { symbol } = useCompanyCurrency();
  const [form] = Form.useForm<FormValues>();

  const [paymentType, setPaymentType] = useState<PaymentType>('AGAINST_INVOICE');
  const [amountTouched, setAmountTouched] = useState(false);
  const [paymentModes, setPaymentModes] = useState<PaymentMode[]>([]);
  const [banks, setBanks] = useState<MappedBank[]>([]);
  const [cashLedgers, setCashLedgers] = useState<CashLedger[]>([]);
  const [invoices, setInvoices] = useState<InvoiceOption[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [applied, setApplied] = useState<Record<string, number>>({});
  const [invoiceError, setInvoiceError] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const mode = Form.useWatch('mode', form);
  const amount = Number(Form.useWatch('amount', form) || 0);
  const ledgerAccountId = Form.useWatch('ledgerAccountId', form);

  const selectedPaymentMode = paymentModes.find((m) => m.name === mode);
  const kind = getModeKind(selectedPaymentMode);
  const isCash = kind === 'CASH';
  const selectedBank = !isCash
    ? banks.find((b) => b.ledger_account_id === ledgerAccountId)
    : undefined;
  const selectedCash = isCash
    ? cashLedgers.find((l) => l.ledger_account_id === ledgerAccountId)
    : undefined;
  const selectedLedger = selectedCash ?? selectedBank;

  // ── Load master data + invoices ────────────────────────────────
  useEffect(() => {
    let mounted = true;

    const load = async <T,>(url: string, errorMsg: string): Promise<T | null> => {
      try {
        return (await api.get(url)).data as T;
      } catch (err) {
        console.error(errorMsg, err);
        if (mounted) toast.error(errorMsg);
        return null;
      }
    };

    (async () => {
      const [modes, bankList, cashList, cust] = await Promise.all([
        load<PaymentMode[]>('/payment-modes', 'Failed to load payment modes'),
        load<MappedBank[]>('/ar/banks/mapped', 'Could not load bank accounts'),
        load<CashLedger[]>('/ar/cash-ledgers', 'Could not load cash ledgers'),
        load<any>(`/ar/customers/${customer.id}`, 'Failed to load customer invoices'),
      ]);
      if (!mounted) return;

      const invs: InvoiceOption[] = (cust?.invoices || [])
        .filter((i: any) => Number(i.outstanding_amount || 0) > 0.01)
        .map((i: any) => ({
          id: String(i.invoice_state_id || i.id || i.sales_inv_id),
          invoiceNo: i.sales_inv_no || i.invoice_no || 'N/A',
          invoiceDate: i.invoice_date?.split('T')[0] || '',
          dueDate: i.due_date?.split('T')[0] || '',
          outstanding: Number(i.outstanding_amount || 0),
        }));

      setPaymentModes(modes || []);
      setBanks(bankList || []);
      setCashLedgers(cashList || []);
      setInvoices(invs);
      if (cust && invs.length === 0) setPaymentType('ON_ACCOUNT');

      const defaultCash =
        cashList?.find((l) => /cash in hand/i.test(l.ledger_name)) ??
        cashList?.find((l) => l.is_default) ??
        cashList?.[0];
      // Keep a non-cash mode as the default, unless only Cash is configured.
      const defaultMode = modes?.find((m) => getModeKind(m) !== 'CASH') ?? modes?.[0];
      const defaultIsCash = getModeKind(defaultMode) === 'CASH';
      form.setFieldsValue({
        mode: defaultMode?.name,
        ledgerAccountId: defaultIsCash
          ? defaultCash?.ledger_account_id
          : bankList?.[0]?.ledger_account_id,
      });
      setLoading(false);
    })();

    return () => {
      mounted = false;
    };
  }, [customer.id, form]);

  // ── Allocation ─────────────────────────────────────────────────
  // Until the user types an amount, received = sum of selected invoices
  useEffect(() => {
    if (paymentType !== 'AGAINST_INVOICE' || amountTouched) return;
    const sum = selectedIds.reduce(
      (s, id) => s + (invoices.find((i) => i.id === id)?.outstanding || 0),
      0,
    );
    form.setFieldValue('amount', sum > 0 ? round2(sum) : null);
  }, [selectedIds, invoices, amountTouched, paymentType, form]);

  // Distribute received amount across selected invoices, oldest due first
  useEffect(() => {
    let remaining = amount;
    const next: Record<string, number> = {};
    invoices
      .filter((i) => selectedIds.includes(i.id))
      .sort((a, b) =>
        (a.dueDate || a.invoiceDate).localeCompare(b.dueDate || b.invoiceDate),
      )
      .forEach((inv) => {
        const value = round2(Math.max(0, Math.min(inv.outstanding, remaining)));
        next[inv.id] = value;
        remaining = round2(remaining - value);
      });
    setApplied(next);
  }, [amount, selectedIds, invoices]);

  const totalApplied = useMemo(
    () => round2(selectedIds.reduce((s, id) => s + (applied[id] || 0), 0)),
    [selectedIds, applied],
  );
  const unallocated = Math.max(0, round2(amount - totalApplied));

  const updateApplied = (inv: InvoiceOption, value: number | null) => {
    const others = totalApplied - (applied[inv.id] || 0);
    const next = Math.max(0, Math.min(value || 0, inv.outstanding, amount - others));
    setApplied((p) => ({ ...p, [inv.id]: round2(next) }));
    setInvoiceError('');
  };

  const filteredInvoices = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return invoices;
    return invoices.filter(
      (i) =>
        i.invoiceNo.toLowerCase().includes(term) ||
        formatDate(i.dueDate).includes(term) ||
        String(i.outstanding).includes(term),
    );
  }, [invoices, search]);

  // ── Handlers ───────────────────────────────────────────────────
  const handleValuesChange = (changed: Partial<FormValues>) => {
    if ('amount' in changed) {
      setAmountTouched(changed.amount !== null && changed.amount !== undefined);
      setInvoiceError('');
    }
    // Don't carry a cheque no / UTR / UPI ID across to another mode
    if ('mode' in changed) {
      const nextMode = paymentModes.find((item) => item.name === changed.mode);
      if (getModeKind(nextMode) === 'CASH') {
        const cashDefault =
          cashLedgers.find((ledger) => /cash in hand/i.test(ledger.ledger_name)) ??
          cashLedgers.find((ledger) => ledger.is_default) ??
          cashLedgers[0];
        form.setFieldValue('ledgerAccountId', cashDefault?.ledger_account_id);
      } else {
        form.setFieldValue('ledgerAccountId', banks[0]?.ledger_account_id);
      }
    }
  };

  const changePaymentType = (type: PaymentType) => {
    setPaymentType(type);
    setInvoiceError('');
    if (type !== 'AGAINST_INVOICE') {
      setSelectedIds([]);
      setAmountTouched(amount > 0);
    }
  };

  const handleFinish = async (values: FormValues) => {
    if (paymentType === 'AGAINST_INVOICE') {
      if (selectedIds.length === 0) return setInvoiceError('Select at least one invoice');
      if (totalApplied <= 0) return setInvoiceError('Total applied must be greater than 0');
      if (totalApplied > Number(values.amount) + 0.001) {
        return setInvoiceError('Applied amount exceeds received amount');
      }
    }

    const user = JSON.parse(localStorage.getItem('user') || '{}');
    const against = paymentType === 'AGAINST_INVOICE';
    const receiptModeCode =
      selectedPaymentMode?.code?.trim().toUpperCase() ||
      (kind === 'OTHER' ? values.mode!.trim().toUpperCase() : kind);

    const payload = {
      client_id: Number(customer.id),
      company_key: user.company?.company_key,
      receipt_date: values.date.format('YYYY-MM-DD'),
      receipt_amount: Number(values.amount),
      receipt_mode: isCash ? 'CASH' : receiptModeCode,
      payment_type: paymentType,
      // Ledger selection controls the GL debit account for every payment channel.
      ledger_account_id: values.ledgerAccountId,
      bank_id: isCash ? undefined : selectedBank?.bank_id,
      bank_name: isCash ? undefined : selectedBank?.bank_name,
      invoice_ids: against ? selectedIds.map(Number) : undefined,
      allocations: against
        ? selectedIds
            .map((id) => ({ invoice_id: Number(id), allocated_amount: applied[id] || 0 }))
            .filter((a) => a.allocated_amount > 0)
        : undefined,
      created_by: user.email || user.username || 'system',
      created_by_id: user.id,
      remarks: values.remarks?.trim() || undefined,
    };

    setSubmitting(true);
    try {
      const res = await api.post('/ar/receipts', payload);
      await Promise.all(
        [['journals'], ['receipts'], ['general-ledger'], ['ar', 'customers']].map(
          (queryKey) => queryClient.refetchQueries({ queryKey }),
        ),
      );
      toast.success(`Payment recorded! Receipt: ${res.data.receipt_no || 'N/A'}`);
      onSuccess?.();
      onClose();
    } catch (err: any) {
      const data = err.response?.data;
      const raw = data?.detail || data?.message || 'Failed to record payment';
      toast.error(Array.isArray(raw) ? raw[0] : raw);
      console.error('Receipt submission error:', data);
      setSubmitting(false);
    }
  };

  // ── Accounting preview ─────────────────────────────────────────
  const debitLedger = selectedLedger
    ? `${selectedLedger.ledger_code || ''} – ${selectedLedger.ledger_name || selectedBank?.bank_name || 'Selected ledger'}`
    : undefined;
  const balanceAccount = selectedLedger;
  const balanceHint = balanceAccount?.currency ? (
    <Text type={(balanceAccount.balance ?? 0) < 0 ? 'danger' : 'success'}>
      Balance: {formatBalance(balanceAccount)}
    </Text>
  ) : undefined;

  const col = { xs: 24, sm: 12, md: 6 };

  return (
    <Modal
      open
      centered
      width={760}
      maskClosable={false}
      onCancel={onClose}
      title={
        <Flex gap={8} align="baseline" wrap>
          Receipt Voucher
          <Text type="secondary" style={{ fontWeight: 400, fontSize: 12 }}>
            {customer.name} • Outstanding: {formatCurrency(customer.totalOutstanding || 0)}
          </Text>
        </Flex>
      }
      styles={{ body: { maxHeight: '72vh', overflowY: 'auto', overflowX: 'hidden' } }}
      footer={
        <Flex justify="space-between" align="center">
          <Text strong>{amount > 0 && `Received: ${formatCurrency(amount)}`}</Text>
          <Flex gap={8}>
            <Button onClick={onClose}>Cancel</Button>
            <Button
              type="primary"
              loading={submitting}
              disabled={loading || amount <= 0}
              onClick={() => form.submit()}
            >
              Record Payment
            </Button>
          </Flex>
        </Flex>
      }
    >
      <Spin spinning={loading}>
        <Segmented
          block
          value={paymentType}
          onChange={(v) => changePaymentType(v as PaymentType)}
          options={[
            { label: 'Against Invoice', value: 'AGAINST_INVOICE' },
            { label: 'On Account', value: 'ON_ACCOUNT' },
            { label: 'Advance', value: 'ADVANCE' },
          ]}
          style={{ marginBottom: 8 }}
        />

        <Form<FormValues>
          form={form}
          layout="vertical"
          requiredMark
          initialValues={{ date: dayjs(todayYmd()) }}
          onValuesChange={handleValuesChange}
          onFinish={handleFinish}
          scrollToFirstError
        >
          <Row gutter={8}>
            <Col {...col}>
              <Form.Item
                name="date"
                label="Date"
                dependencies={['mode']}
                rules={[
                  { required: true, message: 'Date is required' },
                  {
                    validator: (_, v?: Dayjs) =>
                      isCash && v?.isAfter(dayjs(todayYmd()), 'day')
                        ? Promise.reject(new Error('Cash receipt cannot be future-dated'))
                        : Promise.resolve(),
                  },
                ]}
              >
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>

            <Col {...col}>
              <Form.Item
                name="amount"
                label="Received Amount"
                rules={[
                  { required: true, message: 'Amount is required' },
                  { type: 'number', min: 0.01, message: 'Amount must be greater than 0' },
                ]}
              >
                <InputNumber<number> prefix={symbol} precision={2} controls={false} style={{ width: '100%' }} />
              </Form.Item>
            </Col>

            <Col {...col}>
              <Form.Item
                name="mode"
                label="Mode"
                rules={[{ required: true, message: 'Payment mode is required' }]}
              >
                <Select
                  placeholder="Select payment mode"
                  options={paymentModes.map((m) => ({ label: m.name, value: m.name }))}
                />
              </Form.Item>
            </Col>

            {isCash ? (
              <Col {...col}>
                <Form.Item
                  name="ledgerAccountId"
                  label="Cash In Hand Ledger"
                  extra={balanceHint}
                  rules={[{ required: true, message: 'Cash In Hand ledger is required' }]}
                >
                  <Select
                    showSearch
                    optionFilterProp="label"
                    placeholder="Select Cash In Hand ledger"
                    options={cashLedgers.map((ledger) => ({
                      value: ledger.ledger_account_id,
                      label: `${ledger.ledger_code} — ${ledger.ledger_name}`,
                    }))}
                  />
                </Form.Item>
              </Col>
            ) : (
              <Col {...col}>
                <Form.Item
                  name="ledgerAccountId"
                  label="Bank Ledger"
                  extra={balanceHint}
                  rules={[{ required: true, message: 'Select a bank ledger' }]}
                >
                  <Select
                    showSearch
                    optionFilterProp="label"
                    placeholder="Select bank ledger"
                    options={banks.map((bank) => ({
                      value: bank.ledger_account_id,
                      label: `${bank.ledger_code || ''} — ${bank.ledger_name || bank.bank_name}`,
                    }))}
                  />
                </Form.Item>
              </Col>
            )}

            <Col span={24}>
              <Form.Item name="remarks" label="Narration">
                <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} />
              </Form.Item>
            </Col>
          </Row>
        </Form>

        {isCash && !loading && cashLedgers.length === 0 && (
          <Alert type="error" showIcon message="No cash ledger found in Chart of Accounts" style={{ marginBottom: 8 }} />
        )}
        {!isCash && !loading && banks.length === 0 && (
          <Alert type="warning" showIcon message="No bank accounts mapped to a ledger" style={{ marginBottom: 8 }} />
        )}

        {paymentType === 'AGAINST_INVOICE' && (
          <>
            <Flex justify="space-between" align="center" gap={8} style={{ marginBottom: 4 }}>
              <Text strong>Apply to Invoices ({selectedIds.length})</Text>
              <Input
                allowClear
                prefix={<SearchOutlined />}
                placeholder="Invoice no, date, amount"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ maxWidth: 240 }}
              />
            </Flex>
            {invoiceError && (
              <Alert type="error" showIcon message={invoiceError} style={{ marginBottom: 4 }} />
            )}
            <Table<InvoiceOption>
              size="small"
              bordered
              rowKey="id"
              pagination={false}
              scroll={{ y: 180 }}
              dataSource={filteredInvoices}
              rowSelection={{
                selectedRowKeys: selectedIds,
                preserveSelectedRowKeys: true,
                onChange: (keys) => {
                  setSelectedIds(keys.map(String));
                  setInvoiceError('');
                },
              }}
              columns={[
                { title: 'Invoice No', dataIndex: 'invoiceNo', ellipsis: true },
                { title: 'Due Date', dataIndex: 'dueDate', width: 100, render: formatDate },
                {
                  title: 'Outstanding',
                  dataIndex: 'outstanding',
                  width: 130,
                  align: 'right',
                  render: (v: number) => formatCurrency(v),
                },
                {
                  title: 'Apply',
                  width: 130,
                  render: (_, inv) => (
                    <InputNumber<number>
                      size="small"
                      min={0}
                      precision={2}
                      controls={false}
                      disabled={!selectedIds.includes(inv.id)}
                      value={applied[inv.id] ?? 0}
                      onChange={(v) => updateApplied(inv, v)}
                      style={{ width: '100%' }}
                    />
                  ),
                },
              ]}
            />
          </>
        )}

        {/* Accounting preview */}
        <Table
          size="small"
          bordered
          pagination={false}
          style={{ marginTop: 8 }}
          dataSource={[
            { key: 'dr', type: 'Dr', ledger: debitLedger || 'Bank / Cash' },
            { key: 'cr', type: 'Cr', ledger: customer.name },
          ]}
          columns={[
            { title: 'Dr/Cr', dataIndex: 'type', width: 60 },
            { title: 'Ledger', dataIndex: 'ledger' },
            { title: 'Amount', width: 140, align: 'right', render: () => formatCurrency(amount) },
          ]}
        />
        <Text type="secondary" style={{ fontSize: 12 }}>
          Allocated: {formatCurrency(totalApplied)} • On Account / Advance:{' '}
          {formatCurrency(unallocated)}
        </Text>
      </Spin>
    </Modal>
  );
};
