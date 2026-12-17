// Credit Client Payment: modal form based on ReceivePaymentModalFinal
//   Client -> its credit sales invoices -> amount received -> payment mode -> ledger
import React, { useEffect, useMemo, useState } from 'react';

import {
  Alert, Button, Card, Col, DatePicker, Flex, Form, Input, InputNumber, Modal, Row,
  Segmented, Select, Spin, Table, Typography, message,
} from 'antd';
import { SearchOutlined } from '@ant-design/icons';
import dayjs, { type Dayjs } from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';

import { useCompany } from '@/context/CompanyContext';
import { formatCurrency } from '@/lib/currencyFormatting';
import {
  useCashLedgers,
  useReceiptModes,
  type CreditPaymentType,
  type CustomerReceiptPayload,
} from '../api/cashierReceiptApi';
import {
  useBankLedgers,
  useClientCreditSalesInvoices,
  useCreateCreditClientPayment,
  useCreditClients,
  type CreditSalesInvoice,
} from './creditClientPaymentApi';

const { Text } = Typography;

interface FormValues {
  clientId?: number;
  date: Dayjs;
  amount?: number | null;
  paymentModeId?: number;
  ledgerAccountId?: number;
  receivedFrom?: string;
  referenceNo?: string;
  bankName?: string;
  chequeNo?: string;
  chequeDate?: Dayjs;
  narration?: string;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const fmtDate = (v?: string) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');
const money = (n?: number, currency?: string) =>
  formatCurrency(Math.abs(n ?? 0), { currencyCode: currency });
const MODE_FIELDS: (keyof FormValues)[] = ['ledgerAccountId', 'referenceNo', 'bankName', 'chequeNo', 'chequeDate'];

interface CreditClientPaymentFormPageProps {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

const CreditClientPaymentFormPage: React.FC<CreditClientPaymentFormPageProps> = ({ open, onClose, onSuccess }) => {
  const company = useCompany();
  const [form] = Form.useForm<FormValues>();

  const [clientSearch, setClientSearch] = useState('');
  const [debouncedClientSearch, setDebouncedClientSearch] = useState('');
  type CreditClientFormPaymentType = Exclude<CreditPaymentType, 'ADVANCE'>;

  const [paymentType, setPaymentType] = useState<CreditClientFormPaymentType>('AGAINST_INVOICE');
  const [amountTouched, setAmountTouched] = useState(false);
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [applied, setApplied] = useState<Record<number, number>>({});
  const [invoiceError, setInvoiceError] = useState('');
  const [invoiceSearch, setInvoiceSearch] = useState('');

  // Start with a clean form every time the popup is opened.
  useEffect(() => {
    if (!open) return;
    form.resetFields();
    setClientSearch('');
    setDebouncedClientSearch('');
    setPaymentType('AGAINST_INVOICE');
    setAmountTouched(false);
    setSelectedIds([]);
    setApplied({});
    setInvoiceError('');
    setInvoiceSearch('');
  }, [open, form]);

  const clientId = Form.useWatch('clientId', form);
  const modeId = Form.useWatch('paymentModeId', form);
  const amount = Number(Form.useWatch('amount', form) ?? 0);
  const ledgerAccountId = Form.useWatch('ledgerAccountId', form);

  const clientsQ = useCreditClients(debouncedClientSearch);
  const invoicesQ = useClientCreditSalesInvoices(clientId);
  const modesQ = useReceiptModes('CREDIT');
  const banksQ = useBankLedgers();
  const cashQ = useCashLedgers();
  const createM = useCreateCreditClientPayment();

  const selectedClient = useMemo(
    () => (clientsQ.data ?? []).find((c) => c.id === clientId),
    [clientsQ.data, clientId],
  );

  const info = useMemo(() => {
    if (!clientId) return undefined;
    const outstanding =
      invoicesQ.data?.summary.outstandingAmount ?? selectedClient?.totalOutstanding ?? 0;
    return {
      name: selectedClient?.name ?? '',
      creditLimit: selectedClient?.creditLimit ?? 0,
      creditDays: 0,
      outstanding,
      onAccount: 0,
      advance: 0,
    };
  }, [clientId, selectedClient, invoicesQ.data?.summary.outstandingAmount]);

  const invoices = invoicesQ.data?.invoices ?? [];
  const modes = modesQ.data ?? [];
  const banks = banksQ.data ?? [];
  const cashLedgers = cashQ.data ?? [];
  const mode = modes.find((m) => m.id === modeId);
  // Treat the payment mode category as the source of truth. Never show bank ledgers for CASH.
  const modeCategory = String(mode?.category ?? '').trim().toUpperCase();
  const isCash = mode?.category === 'CASH';
  const against = paymentType === 'AGAINST_INVOICE';

  const selectedLedger = isCash
    ? cashLedgers.find((l) => l.ledger_account_id === ledgerAccountId)
    : banks.find((b) => b.ledger_account_id === ledgerAccountId);

  // ── client picker ──────────────────────────────────────────────────────
  useEffect(() => {
    const t = setTimeout(() => setDebouncedClientSearch(clientSearch.trim()), 300);
    return () => clearTimeout(t);
  }, [clientSearch]);

  const clientOptions = useMemo(() => {
    const opts = (clientsQ.data ?? []).map((c) => ({
      value: c.id,
      label: `${c.name} (${c.code})`,
    }));
    if (clientId && info?.name && !opts.some((o) => o.value === clientId)) {
      opts.unshift({ value: clientId, label: info.name });
    }
    return opts;
  }, [clientsQ.data, clientId, info?.name]);

  // Fill "received from" once the client is known.
  useEffect(() => {
    if (info?.name && !form.getFieldValue('receivedFrom')) form.setFieldValue('receivedFrom', info.name);
  }, [info?.name, form]);

  // ── defaults ───────────────────────────────────────────────────────────
  useEffect(() => {
    if (!modes.length || form.getFieldValue('paymentModeId')) return;
    form.setFieldValue('paymentModeId', (modes.find((m) => m.category === 'CASH') ?? modes[0]).id);
  }, [modes, form]);

  useEffect(() => {
    if (!mode) return;
    if (isCash) {
      if (cashQ.isLoading || cashLedgers.length === 0) return;
      const current = form.getFieldValue('ledgerAccountId');
      const currentIsCashLedger = cashLedgers.some((l) => l.ledger_account_id === current);
      if (currentIsCashLedger) return;
      const cashInHand = cashLedgers.find((l) => /cash\s*in\s*hand/i.test(l.ledger_name ?? ''));
      const preferred = cashInHand ?? cashLedgers.find((l) => l.is_default) ?? cashLedgers[0];
      form.setFieldValue('ledgerAccountId', preferred.ledger_account_id);
    } else {
      if (banksQ.isLoading) return;
      const current = form.getFieldValue('ledgerAccountId');
      const currentIsBankLedger = banks.some((b) => b.ledger_account_id === current);
      if (currentIsBankLedger) return;
      form.setFieldValue('ledgerAccountId', banks.length === 1 ? banks[0].ledger_account_id : undefined);
    }
  }, [mode, isCash, cashLedgers, banks, cashQ.isLoading, banksQ.isLoading, form]);

  // Client with nothing open can only pay on account.
  useEffect(() => {
    if (clientId && invoicesQ.isSuccess && invoices.length === 0 && paymentType === 'AGAINST_INVOICE') {
      setPaymentType('ON_ACCOUNT');
    }
  }, [clientId, invoicesQ.isSuccess, invoices.length, paymentType]);

  // ── allocation ─────────────────────────────────────────────────────────
  // Until an amount is typed, received = sum of ticked invoices.
  useEffect(() => {
    if (!against || amountTouched) return;
    const sum = selectedIds.reduce((s, id) => s + (invoices.find((i) => i.id === id)?.outstanding ?? 0), 0);
    form.setFieldValue('amount', sum > 0 ? round2(sum) : undefined);
  }, [against, amountTouched, selectedIds, invoices, form]);

  // Spread the amount over ticked invoices, oldest due date first.
  useEffect(() => {
    let remaining = amount;
    const next: Record<number, number> = {};
    invoices
      .filter((i) => selectedIds.includes(i.id))
      .sort((a, b) => (a.dueDate || a.invoiceDate).localeCompare(b.dueDate || b.invoiceDate))
      .forEach((inv) => {
        const v = round2(Math.max(0, Math.min(inv.outstanding, remaining)));
        next[inv.id] = v;
        remaining = round2(remaining - v);
      });
    setApplied(next);
  }, [amount, selectedIds, invoices]);

  const totalApplied = useMemo(
    () => round2(selectedIds.reduce((s, id) => s + (applied[id] ?? 0), 0)),
    [selectedIds, applied],
  );
  const leftOver = Math.max(0, round2(amount - totalApplied));

  const updateApplied = (inv: CreditSalesInvoice, value: number | null) => {
    const others = totalApplied - (applied[inv.id] ?? 0);
    const next = Math.max(0, Math.min(value ?? 0, inv.outstanding, amount - others));
    setApplied((p) => ({ ...p, [inv.id]: round2(next) }));
    setInvoiceError('');
  };

  const filteredInvoices = useMemo(() => {
    const t = invoiceSearch.trim().toLowerCase();
    if (!t) return invoices;
    return invoices.filter(
      (i) => i.invoiceNo.toLowerCase().includes(t) || fmtDate(i.dueDate).includes(t) || String(i.outstanding).includes(t),
    );
  }, [invoices, invoiceSearch]);

  const overLimit = !!info && info.creditLimit > 0 && info.outstanding > info.creditLimit;

  // ── handlers ───────────────────────────────────────────────────────────
  const handleValuesChange = (changed: Partial<FormValues>) => {
    if ('clientId' in changed) {
      setSelectedIds([]);
      setApplied({});
      setAmountTouched(false);
      setInvoiceError('');
      setPaymentType('AGAINST_INVOICE');
      form.setFieldsValue({ amount: undefined, receivedFrom: undefined });
    }
    if ('amount' in changed) {
      setAmountTouched(changed.amount != null);
      setInvoiceError('');
    }
    if ('paymentModeId' in changed) {
      form.setFieldsValue(Object.fromEntries(MODE_FIELDS.map((f) => [f, undefined])));
    }
  };

  const changePaymentType = (t: CreditClientFormPaymentType) => {
    setPaymentType(t);
    setInvoiceError('');
    if (t !== 'AGAINST_INVOICE') {
      setSelectedIds([]);
      setAmountTouched(amount > 0);
    }
  };

  const onFinish = async (v: FormValues) => {
    if (!mode || !v.clientId) return;
    if (against) {
      if (!selectedIds.length) return setInvoiceError('Tick at least one credit sales invoice');
      if (totalApplied <= 0) return setInvoiceError('Applied amount must be greater than 0');
      if (totalApplied > Number(v.amount) + 0.001) return setInvoiceError('Applied amount is more than the amount received');
    }

    const cat = mode.category;
    const bank = !isCash ? banks.find((b) => b.ledger_account_id === v.ledgerAccountId) : undefined;
    const payload: CustomerReceiptPayload = {
      clientId: v.clientId,
      paymentModeId: mode.id,
      amount: Number(v.amount),
      receiptDate: v.date.format('YYYY-MM-DD'),
      receivedFrom: (v.receivedFrom ?? '').trim(),
      paymentType,
      companyKey: company?.company_key ?? undefined,
      allocations: against
        ? selectedIds.map((id) => ({ invoiceId: id, amount: applied[id] ?? 0 })).filter((a) => a.amount > 0)
        : undefined,
      ledgerAccountId: v.ledgerAccountId,
      bankId: bank?.bank_id,
      referenceNo: cat === 'BANK' || cat === 'WALLET' ? v.referenceNo?.trim() : undefined,
      bankName: cat === 'CHEQUE' ? v.bankName?.trim() : bank?.bank_name,
      chequeNo: cat === 'CHEQUE' ? v.chequeNo?.trim() : undefined,
      chequeDate: cat === 'CHEQUE' ? v.chequeDate?.format('YYYY-MM-DD') : undefined,
      narration: v.narration?.trim() || undefined,
    };

    try {
      const res = await createM.mutateAsync(payload);
      message.success(
        mode.autoPost
          ? `Payment ${res.data?.receipt_no ?? ''} recorded and posted to the ledger`
          : `Payment ${res.data?.receipt_no ?? ''} recorded. It stays pending until Accounts approves it.`,
      );
      onSuccess?.();
      onClose();
    } catch (e: any) {
      const raw = e?.response?.data?.message;
      message.error(Array.isArray(raw) ? raw[0] : raw || 'Failed to record the payment');
    }
  };

  const balanceHint = selectedLedger?.currency ? (
    <Text type={(selectedLedger.balance ?? 0) < 0 ? 'danger' : 'success'}>
      Balance: {(selectedLedger.balance ?? 0) < 0 ? '-' : ''}{money(selectedLedger.balance, selectedLedger.currency)}
    </Text>
  ) : undefined;

  const col = { xs: 24, sm: 12, md: 6 };
  const ready = !!clientId && !!mode;

  return (
    <Modal
      title="Add Credit Client Receipt"
      open={open}
      onCancel={onClose}
      footer={null}
      centered
      width={1100}
      destroyOnHidden
      maskClosable={false}
      styles={{ body: { maxHeight: '78vh', overflowY: 'auto', paddingTop: 12 } }}
    >
      <Card size="small" style={{ borderRadius: 8 }}>
        <Spin spinning={modesQ.isLoading || cashQ.isLoading}>
          {modesQ.isError && <Alert type="error" showIcon style={{ marginBottom: 8 }} message="Could not load payment modes." />}
          {!modesQ.isLoading && !modesQ.isError && modes.length === 0 && (
            <Alert type="error" showIcon style={{ marginBottom: 8 }} message="No payment mode is enabled for credit clients." />
          )}

          <Segmented
            block
            value={paymentType}
            onChange={(v) => changePaymentType(v as CreditClientFormPaymentType)}
            options={[
              { label: 'Against Invoice', value: 'AGAINST_INVOICE', disabled: !!clientId && invoices.length === 0 },
              { label: 'On Account', value: 'ON_ACCOUNT' },
                          ]}
            style={{ marginBottom: 8 }}
          />

          <Form<FormValues>
            form={form}
            layout="vertical"
            requiredMark
            initialValues={{ date: dayjs(todayYmd()) }}
            onValuesChange={handleValuesChange}
            onFinish={onFinish}
            scrollToFirstError
          >
            <Row gutter={8}>
              <Col xs={24} md={12}>
                <Form.Item
                  name="clientId"
                  label="Client"
                  rules={[{ required: true, message: 'Select the client' }]}
                  extra={
                    info && (
                      <Text type={overLimit ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>
                        Outstanding {formatCurrency(info.outstanding)}
                        {info.creditLimit > 0 && ` · Limit ${formatCurrency(info.creditLimit)}`}
                        {info.creditDays > 0 && ` · ${info.creditDays} credit days`}
                        {info.onAccount > 0 && ` · On account ${formatCurrency(info.onAccount)}`}
                        {info.advance > 0 && ` · Advance ${formatCurrency(info.advance)}`}
                      </Text>
                    )
                  }
                >
                  <Select
                    showSearch
                    filterOption={false}
                    loading={clientsQ.isFetching}
                    placeholder="Search client name or code"
                    onSearch={setClientSearch}
                    options={clientOptions}
                    notFoundContent={clientsQ.isFetching ? <Spin size="small" /> : 'No clients found'}
                  />
                </Form.Item>
              </Col>
              <Col {...col}>
                <Form.Item name="date" label="Date" rules={[{ required: true, message: 'Date is required' }]}>
                  <DatePicker
                    format="DD/MM/YYYY"
                    style={{ width: '100%' }}
                    allowClear={false}
                    disabledDate={(d) => !!d && d.isAfter(dayjs(todayYmd()), 'day')}
                  />
                </Form.Item>
              </Col>
              <Col {...col}>
                <Form.Item
                  name="amount"
                  label="Amount Received"
                  rules={[
                    { required: true, message: 'Amount is required' },
                    { type: 'number', min: 0.01, message: 'Amount must be greater than 0' },
                  ]}
                >
                  <InputNumber<number>
                    precision={2}
                    min={0}
                    controls={false}
                    style={{ width: '100%' }}
                    formatter={(v) => `${v ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
                    parser={(v) => Number((v ?? '').replace(/,/g, ''))}
                  />
                </Form.Item>
              </Col>

              <Col {...col}>
                <Form.Item name="paymentModeId" label="Payment Mode" rules={[{ required: true, message: 'Select the payment mode' }]}>
                  <Select
                    loading={modesQ.isLoading}
                    placeholder="Select payment mode"
                    options={modes.map((m) => ({ value: m.id, label: m.name }))}
                  />
                </Form.Item>
              </Col>

              {mode && (
                <Col {...col}>
                  <Form.Item
                    name="ledgerAccountId"
                    label={isCash ? 'Cash In Hand Ledger' : 'Bank Ledger'}
                    extra={balanceHint}
                    rules={[{ required: true, message: isCash ? 'Select the cash ledger' : 'Select a bank ledger' }]}
                  >
                    <Select
                      showSearch
                      optionFilterProp="label"
                      loading={isCash ? cashQ.isLoading : banksQ.isLoading}
                      placeholder={isCash ? 'Select Cash In Hand ledger' : 'Select bank ledger'}
                      options={
                        isCash
                          ? cashLedgers.map((l) => ({ value: l.ledger_account_id, label: `${l.ledger_code} — ${l.ledger_name}` }))
                          : banks.map((b) => ({ value: b.ledger_account_id, label: `${b.ledger_code ?? ''} — ${b.ledger_name || b.bank_name}` }))
                      }
                    />
                  </Form.Item>
                </Col>
              )}

              {(mode?.category === 'BANK' || mode?.category === 'WALLET') && (
                <Col {...col}>
                  <Form.Item
                    name="referenceNo"
                    label={mode.code === 'OV' ? 'OV Number' : mode.category === 'WALLET' ? `${mode.name} Reference` : 'UTR / Transfer Reference'}
                    rules={[{ required: true, whitespace: true, message: 'Enter the reference' }]}
                  >
                    <Input maxLength={100} />
                  </Form.Item>
                </Col>
              )}

              {mode?.category === 'CHEQUE' && (
                <>
                  <Col {...col}>
                    <Form.Item name="bankName" label="Drawee Bank" rules={[{ required: true, whitespace: true, message: 'Enter the drawee bank' }]}>
                      <Input maxLength={150} />
                    </Form.Item>
                  </Col>
                  <Col {...col}>
                    <Form.Item name="chequeNo" label="Cheque No." rules={[{ required: true, whitespace: true, message: 'Enter the cheque number' }]}>
                      <Input maxLength={50} />
                    </Form.Item>
                  </Col>
                  <Col {...col}>
                    <Form.Item name="chequeDate" label="Cheque Date" initialValue={dayjs(todayYmd())} rules={[{ required: true, message: 'Select the cheque date' }]}>
                      <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
                    </Form.Item>
                  </Col>
                </>
              )}

              <Col xs={24} md={12}>
                <Form.Item
                  name="receivedFrom"
                  label="Received From (payer's name)"
                  rules={[{ required: true, whitespace: true, message: 'Enter who handed over the payment' }]}
                >
                  <Input maxLength={255} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="narration" label="Narration">
                  <Input.TextArea autoSize={{ minRows: 1, maxRows: 3 }} maxLength={500} />
                </Form.Item>
              </Col>
            </Row>
          </Form>

          {isCash && !cashQ.isLoading && cashLedgers.length === 0 && (
            <Alert type="error" showIcon message="No cash ledger found in Chart of Accounts" style={{ marginBottom: 8 }} />
          )}
          {mode && !isCash && !banksQ.isLoading && banks.length === 0 && (
            <Alert type="warning" showIcon message="No bank accounts mapped to a ledger" style={{ marginBottom: 8 }} />
          )}
          {overLimit && (
            <Alert
              type="warning"
              showIcon
              style={{ marginBottom: 8 }}
              message="Credit limit exceeded"
              description="This client is above the approved credit limit. Tell the accounts manager before issuing more credit."
            />
          )}

          {against && (
            <div style={{ marginBottom: 12 }}>
              <Flex justify="space-between" align="center" gap={8} style={{ marginBottom: 4 }}>
                <Text strong>Credit Sales Invoices ({selectedIds.length} selected)</Text>
                <Input
                  allowClear
                  prefix={<SearchOutlined />}
                  placeholder="Invoice no, date, amount"
                  value={invoiceSearch}
                  onChange={(e) => setInvoiceSearch(e.target.value)}
                  style={{ maxWidth: 240 }}
                />
              </Flex>
              {invoiceError && <Alert type="error" showIcon message={invoiceError} style={{ marginBottom: 4 }} />}
              <Table<CreditSalesInvoice>
                size="small"
                bordered
                rowKey="id"
                loading={invoicesQ.isLoading}
                pagination={false}
                scroll={{ x: 1050, y: 240 }}
                dataSource={filteredInvoices}
                locale={{ emptyText: clientId ? 'No open credit sales invoices for this client' : 'Select a client to see its credit sales invoices' }}
                rowSelection={{
                  selectedRowKeys: selectedIds,
                  preserveSelectedRowKeys: true,
                  onChange: (keys) => {
                    setSelectedIds(keys.map(Number));
                    setInvoiceError('');
                  },
                }}
                columns={[
                  { title: 'Invoice No', dataIndex: 'invoiceNo', ellipsis: true },
                  { title: 'Invoice Date', dataIndex: 'invoiceDate', width: 105, render: fmtDate },
                  { title: 'Due Date', dataIndex: 'dueDate', width: 105, render: fmtDate },
                  { title: 'Invoice Amt', dataIndex: 'finalAmount', width: 115, align: 'right', render: (n: number) => formatCurrency(n) },
                  { title: 'Discount Amt', dataIndex: 'discountAmount', width: 115, align: 'right', render: (n: number) => formatCurrency(n) },
                  { title: 'Tax Amt', dataIndex: 'taxAmount', width: 105, align: 'right', render: (n: number) => formatCurrency(n) },
                  { title: 'Net Amt', dataIndex: 'netAmount', width: 110, align: 'right', render: (n: number) => formatCurrency(n) },
                  { title: 'Receivable Amt', dataIndex: 'customerLedgerAmount', width: 125, align: 'right', render: (n: number) => formatCurrency(n) },
                  { title: 'Outstanding', dataIndex: 'outstanding', width: 125, align: 'right', render: (n: number) => formatCurrency(n) },
                  {
                    title: 'Apply',
                    width: 130,
                    render: (_, inv) => (
                      <InputNumber<number>
                        size="small"
                        min={0}
                        precision={2}
                        controls={false}
                        style={{ width: '100%' }}
                        disabled={!selectedIds.includes(inv.id)}
                        value={applied[inv.id] ?? 0}
                        onChange={(val) => updateApplied(inv, val)}
                      />
                    ),
                  },
                ]}
              />
            </div>
          )}

          {mode && !mode.autoPost && (
            <Alert type="warning" showIcon style={{ marginBottom: 8 }} message="This payment will not post to the ledger until Accounts approves it." />
          )}

          <Table
            size="small"
            bordered
            pagination={false}
            style={{ marginTop: 4 }}
            rowKey="key"
            dataSource={[
              {
                key: 'dr',
                type: 'Dr',
                ledger: selectedLedger
                  ? `${(selectedLedger as any).ledger_code ?? ''} – ${(selectedLedger as any).ledger_name ?? ''}`
                  : isCash ? 'Cash In Hand' : 'Bank',
              },
              { key: 'cr', type: 'Cr', ledger: info?.name || 'Client' },
            ]}
            columns={[
              { title: 'Dr/Cr', dataIndex: 'type', width: 60 },
              { title: 'Ledger', dataIndex: 'ledger' },
              { title: 'Amount', width: 140, align: 'right', render: () => formatCurrency(amount) },
            ]}
          />
          <Text type="secondary" style={{ fontSize: 12 }}>
            Allocated: {formatCurrency(totalApplied)} • On Account: {formatCurrency(against ? leftOver : amount)}
          </Text>

          <Flex justify="space-between" align="center" style={{ marginTop: 16 }}>
            <Text strong>{amount > 0 && `Received: ${formatCurrency(amount)}`}</Text>
            <Flex gap={8}>
              <Button onClick={onClose}>Cancel</Button>
              <Button type="primary" loading={createM.isPending} disabled={!ready || amount <= 0} onClick={() => form.submit()}>
                {mode && mode.category !== 'CASH' ? `Record ${mode.name} Payment` : 'Record Payment'}
              </Button>
            </Flex>
          </Flex>
        </Spin>
      </Card>
    </Modal>
  );
};

export default CreditClientPaymentFormPage;
