import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Segmented,
  Select,
  Table,
  Typography,
  message,
} from 'antd';
import dayjs from 'dayjs';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';
import {
  useCashLedgers,
  useCustomerOpenInvoices,
  useMappedBanks,
  useReceiptModes,
  useReceiveCashInvoice,
  useReceiveCustomerPayment,
  type ClientKind,
  type CreditPaymentType,
  type OpenInvoice,
} from '../api/cashierReceiptApi';
import { PaymentModeFormFields } from './PaymentModeFormFields';

const { Text, Title } = Typography;

export interface CashInvoiceTarget {
  id: number;
  invoiceNo: string;
  clientName: string;
  subtotal?: number | null;
  discount?: number | null;
  tax?: number | null;
  total: number;
  currency?: string | null;
}

export interface CreditClientTarget {
  id: number;
  name: string;
}

export interface ReceiveResult {
  kind: ClientKind;
  /** cash_transactions.id, used to print the receipt voucher straight away */
  cashTransactionId: number | null;
}

interface Props {
  open: boolean;
  clientKind: ClientKind;
  /** CASH: the invoice being collected */
  invoice?: CashInvoiceTarget | null;
  /** CREDIT: the debtor paying */
  client?: CreditClientTarget | null;
  onClose: () => void;
  onSuccess?: (result: ReceiveResult) => void;
}

const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const fmtDate = (v?: string) => (v && dayjs(v).isValid() ? dayjs(v).format('DD/MM/YYYY') : '—');
const MODE_FIELD_NAMES = [
  'bankId',
  'referenceNo',
  'bankName',
  'chequeNo',
  'chequeDate',
  'chequeVerified',
  'ledgerAccountId',
];

interface FormValues {
  paymentModeId: number;
  receivedFrom: string;
  receiptDate: dayjs.Dayjs;
  amount?: number;
  paymentType?: CreditPaymentType;
  bankId?: number;
  ledgerAccountId?: number;
  referenceNo?: string;
  bankName?: string;
  chequeNo?: string;
  chequeDate?: dayjs.Dayjs;
  chequeVerified?: boolean;
  narration?: string;
}

export const ReceivePaymentModal: React.FC<Props> = (props) => {
  if (!props.open) return null;
  const key = props.clientKind === 'CASH' ? `inv-${props.invoice?.id}` : `cl-${props.client?.id}`;
  // Re-mount per target so no form state leaks between invoices / clients.
  return <ReceiveForm key={key} {...props} />;
};

const ReceiveForm: React.FC<Props> = ({ clientKind, invoice, client, onClose, onSuccess }) => {
  const isCash = clientKind === 'CASH';
  const [form] = Form.useForm<FormValues>();

  const modesQ = useReceiptModes(clientKind);
  const banksQ = useMappedBanks();
  const ledgersQ = useCashLedgers();
  const openQ = useCustomerOpenInvoices(isCash ? undefined : client?.id);
  const cashMutation = useReceiveCashInvoice();
  const creditMutation = useReceiveCustomerPayment();

  const allowedCashSalesModes = ['CASH', 'IBB M PLUS'];
  const modes = (modesQ.data ?? []).filter((m) => {
    if (!isCash) return true;

    return allowedCashSalesModes.includes(m.name.trim().toUpperCase());
  });
  const banks = banksQ.data ?? [];
  const cashLedgers = ledgersQ.data ?? [];
  const invoices = openQ.data?.invoices ?? [];
  const creditInfo = openQ.data?.info;

  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [applied, setApplied] = useState<Record<number, number>>({});
  const [amountTouched, setAmountTouched] = useState(false);
  const [allocError, setAllocError] = useState('');

  const modeId = Form.useWatch('paymentModeId', form);
  const mode = modes.find((m) => m.id === modeId);
  const paymentType: CreditPaymentType = Form.useWatch('paymentType', form) ?? 'AGAINST_INVOICE';
  const enteredAmount = Number(Form.useWatch('amount', form) ?? 0);
  const amount = isCash ? Number(invoice?.total ?? 0) : enteredAmount;
  const against = !isCash && paymentType === 'AGAINST_INVOICE';

  // Default mode = first CASH mode, otherwise first available.
  useEffect(() => {
    if (!modes.length || form.getFieldValue('paymentModeId')) return;
    const first = modes.find((m) => m.category === 'CASH') ?? modes[0];
    form.setFieldValue('paymentModeId', first.id);
  }, [modes, form]);

  // Default the cash ledger / bank when there is a sensible choice.
  useEffect(() => {
    if (mode?.category === 'CASH' && cashLedgers.length > 1 && !form.getFieldValue('ledgerAccountId')) {
      const def = cashLedgers.find((l) => l.is_default) ?? cashLedgers[0];
      form.setFieldValue('ledgerAccountId', def.ledger_account_id);
    }
    if (mode?.category === 'BANK' && banks.length === 1 && !form.getFieldValue('bankId')) {
      form.setFieldValue('bankId', banks[0].bank_id);
    }
  }, [mode, cashLedgers, banks, form]);

  // Credit client with nothing open can only pay on account / advance.
  useEffect(() => {
    if (!isCash && openQ.isSuccess && invoices.length === 0) {
      form.setFieldValue('paymentType', 'ON_ACCOUNT');
    }
  }, [isCash, openQ.isSuccess, invoices.length, form]);

  // Until the cashier types an amount, received = sum of the ticked invoices.
  useEffect(() => {
    if (!against || amountTouched) return;
    const sum = selectedIds.reduce(
      (s, id) => s + (invoices.find((i) => i.id === id)?.outstanding ?? 0),
      0,
    );
    form.setFieldValue('amount', sum > 0 ? round2(sum) : undefined);
  }, [against, amountTouched, selectedIds, invoices, form]);

  // Spread the amount over the ticked invoices, oldest due date first.
  useEffect(() => {
    if (isCash) return;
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
  }, [isCash, amount, selectedIds, invoices]);

  const totalApplied = useMemo(
    () => round2(selectedIds.reduce((s, id) => s + (applied[id] ?? 0), 0)),
    [selectedIds, applied],
  );
  const leftOver = Math.max(0, round2(amount - totalApplied));

  const updateApplied = (inv: OpenInvoice, value: number | null) => {
    const others = totalApplied - (applied[inv.id] ?? 0);
    const next = Math.max(0, Math.min(value ?? 0, inv.outstanding, amount - others));
    setApplied((p) => ({ ...p, [inv.id]: round2(next) }));
    setAllocError('');
  };

  const overLimit =
    !!creditInfo && creditInfo.creditLimit > 0 && creditInfo.outstanding > creditInfo.creditLimit;
  const usedPct =
    creditInfo && creditInfo.creditLimit > 0
      ? Math.round((creditInfo.outstanding / creditInfo.creditLimit) * 100)
      : null;

  const handleValuesChange = (changed: Partial<FormValues>) => {
    if ('paymentModeId' in changed) form.resetFields(MODE_FIELD_NAMES);
    if ('amount' in changed) {
      setAmountTouched(changed.amount != null);
      setAllocError('');
    }
    if ('paymentType' in changed && changed.paymentType !== 'AGAINST_INVOICE') {
      setSelectedIds([]);
      setAmountTouched(enteredAmount > 0);
    }
  };

  const submitting = cashMutation.isPending || creditMutation.isPending;

  const onFinish = async (v: FormValues) => {
    if (!mode) return;
    if (against) {
      if (!selectedIds.length) return setAllocError('Tick at least one invoice');
      if (totalApplied <= 0) return setAllocError('Applied amount must be greater than 0');
      if (totalApplied > amount + 0.001) return setAllocError('Applied amount is more than the amount received');
    }

    const cat = mode.category;
    const modeFields = {
      paymentModeId: mode.id,
      bankId: cat === 'BANK' ? v.bankId : undefined,
      ledgerAccountId: cat === 'CASH' ? v.ledgerAccountId : undefined,
      referenceNo: cat === 'BANK' || cat === 'WALLET' ? v.referenceNo?.trim() : undefined,
      bankName: cat === 'CHEQUE' ? v.bankName?.trim() : undefined,
      chequeNo: cat === 'CHEQUE' ? v.chequeNo?.trim() : undefined,
      chequeDate: cat === 'CHEQUE' ? v.chequeDate?.format('YYYY-MM-DD') : undefined,
    };
    const base = {
      receiptDate: v.receiptDate.format('YYYY-MM-DD'),
      receivedFrom: v.receivedFrom.trim(),
      narration: v.narration?.trim() || undefined,
      ...modeFields,
    };

    try {
      if (isCash && invoice) {
        const res = await cashMutation.mutateAsync({ invoiceId: invoice.id, ...base });
        message.success(
          cat === 'CASH'
            ? 'Cash received and posted to the ledger'
            : `${mode.name} receipt recorded and posted to the ledger`,
        );
        onSuccess?.({ kind: 'CASH', cashTransactionId: res?.data?.cashTransactionId ?? null });
      } else if (!isCash && client) {
        const res = await creditMutation.mutateAsync({
          clientId: client.id,
          amount: Number(v.amount),
          paymentType,
          allocations: against
            ? selectedIds
                .map((id) => ({ invoiceId: id, amount: applied[id] ?? 0 }))
                .filter((a) => a.amount > 0)
            : undefined,
          ...base,
        });
        message.success(
          mode.autoPost
            ? 'Receipt recorded and posted to the ledger'
            : 'Receipt recorded. It stays pending until Accounts approves it.',
        );
        onSuccess?.({ kind: 'CREDIT', cashTransactionId: res?.data?.cash_transaction_id ?? null });
      }
      onClose();
    } catch (e: any) {
      const raw = e?.response?.data?.message;
      message.error(Array.isArray(raw) ? raw[0] : raw || 'Failed to record the receipt');
    }
  };

  const title = isCash ? 'Receive cash sales payment' : 'Receive credit client payment';
  const okText = mode && mode.category !== 'CASH' ? `Record ${mode.name} receipt` : 'Receive payment';
  const currency = invoice?.currency;

  return (
    <Modal
      open
      centered
      width={isCash ? 560 : 720}
      title={title}
      okText={okText}
      confirmLoading={submitting}
      maskClosable={false}
      onCancel={onClose}
      onOk={() => form.submit()}
      okButtonProps={{ disabled: modesQ.isLoading || !mode }}
      styles={{ body: { maxHeight: '72vh', overflowY: 'auto', overflowX: 'hidden' } }}
      destroyOnHidden
    >
      {/* What is being collected */}
      <div
        style={{
          marginBottom: 16,
          padding: '12px 16px',
          border: '1px solid #e8edf3',
          borderRadius: 10,
          background: '#f8fafc',
        }}
      >
        {isCash && invoice ? (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
            <div style={{ minWidth: 0 }}>
              <Text type="secondary" style={{ fontSize: 12 }}>Sales invoice</Text>
              <div style={{ fontWeight: 600, marginTop: 2 }}>{invoice.invoiceNo}</div>
              <Text type="secondary">{invoice.clientName}</Text>
            </div>
            <div style={{ textAlign: 'right' }}>
              {invoice.subtotal != null && (
                <div style={{ fontSize: 12, color: '#667085', lineHeight: 1.7 }}>
                  <div>Subtotal: {formatCurrency(invoice.subtotal, { currencyCode: currency })}</div>
                  <div>Discount: − {formatCurrency(invoice.discount ?? 0, { currencyCode: currency })}</div>
                  <div>Tax: + {formatCurrency(invoice.tax ?? 0, { currencyCode: currency })}</div>
                </div>
              )}
              <Text type="secondary" style={{ fontSize: 12 }}>Total to collect</Text>
              <Title level={4} style={{ margin: '2px 0 0', whiteSpace: 'nowrap' }}>
                {formatCurrency(invoice.total, { currencyCode: currency })}
              </Title>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', justifyContent: 'space-between', gap: 16 }}>
            <div style={{ minWidth: 0 }}>
              <Text type="secondary" style={{ fontSize: 12 }}>Credit client</Text>
              <div style={{ fontWeight: 600, marginTop: 2 }}>{client?.name}</div>
              {creditInfo && creditInfo.creditDays > 0 && (
                <Text type="secondary">Credit period: {creditInfo.creditDays} days</Text>
              )}
            </div>
            <div style={{ textAlign: 'right' }}>
              <Text type="secondary" style={{ fontSize: 12 }}>Outstanding</Text>
              <Title level={4} style={{ margin: '2px 0 0', whiteSpace: 'nowrap' }}>
                {formatCurrency(creditInfo?.outstanding ?? 0)}
              </Title>
              {creditInfo && creditInfo.creditLimit > 0 && (
                <Text type={overLimit ? 'danger' : 'secondary'} style={{ fontSize: 12 }}>
                  Limit {formatCurrency(creditInfo.creditLimit)} ({usedPct}% used)
                </Text>
              )}
            </div>
          </div>
        )}
      </div>

      {overLimit && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 12 }}
          message="Credit limit exceeded"
          description="This client is above the approved credit limit. Tell the accounts manager before issuing more credit."
        />
      )}
      {modesQ.isError && (
        <Alert type="error" showIcon style={{ marginBottom: 12 }} message="Could not load payment modes. Close and try again." />
      )}
      {!modesQ.isLoading && !modesQ.isError && modes.length === 0 && (
        <Alert type="error" showIcon style={{ marginBottom: 12 }} message="No payment mode is enabled for the cashier." />
      )}

      <Form<FormValues>
        form={form}
        layout="vertical"
        requiredMark
        initialValues={{
          receiptDate: dayjs(todayYmd()),
          paymentType: 'AGAINST_INVOICE',
          receivedFrom: isCash ? invoice?.clientName : client?.name,
          narration: isCash
            ? `Cash sales received - Sales Invoice ${invoice?.invoiceNo ?? ''}`
            : undefined,
        }}
        onValuesChange={handleValuesChange}
        onFinish={onFinish}
        scrollToFirstError
      >
        {!isCash && (
          <Form.Item name="paymentType">
            <Segmented
              block
              options={[
                { label: 'Against invoice', value: 'AGAINST_INVOICE', disabled: invoices.length === 0 },
                { label: 'On account', value: 'ON_ACCOUNT' },
                { label: 'Advance', value: 'ADVANCE' },
              ]}
            />
          </Form.Item>
        )}

        <Form.Item
          name="paymentModeId"
          label="Payment mode"
          rules={[{ required: true, message: 'Select the payment mode' }]}
        >
          <Select
            loading={modesQ.isLoading}
            placeholder="Select payment mode"
            options={modes.map((m) => ({
              value: m.id,
              label: m.name.trim().toUpperCase() === 'IBB M PLUS' ? 'IBB M Plus' : 'Cash',
            }))}
          />
        </Form.Item>

        {!isCash && (
          <PaymentModeFormFields
            mode={mode}
            banks={banks}
            cashLedgers={cashLedgers}
            banksLoading={banksQ.isLoading}
          />
        )}

        <Form.Item
          name="receivedFrom"
          label="Received from (payer's name)"
          rules={[{ required: true, whitespace: true, message: 'Enter who handed over the payment' }]}
        >
          <Input maxLength={255} placeholder="Person handing over the money" />
        </Form.Item>

        <div style={{ display: 'grid', gridTemplateColumns: isCash ? '1fr' : '1fr 1fr', gap: 12 }}>
          <Form.Item
            name="receiptDate"
            label="Receipt date"
            rules={[{ required: true, message: 'Select the receipt date' }]}
          >
            <DatePicker
              style={{ width: '100%' }}
              format="DD/MM/YYYY"
              disabledDate={(d) => !!d && d.isAfter(dayjs(todayYmd()), 'day')}
              allowClear={false}
            />
          </Form.Item>

          {!isCash && (
            <Form.Item
              name="amount"
              label="Amount received"
              rules={[
                { required: true, message: 'Enter the amount received' },
                { type: 'number', min: 0.01, message: 'Amount must be greater than 0' },
              ]}
            >
              <InputNumber<number>
                style={{ width: '100%' }}
                precision={2}
                min={0}
                controls={false}
                formatter={(value) => `${value ?? ''}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}
                parser={(value) => Number((value ?? '').replace(/,/g, ''))}
              />
            </Form.Item>
          )}
        </div>

        {against && (
          <div style={{ marginBottom: 16 }}>
            <Text strong>Apply to invoices ({selectedIds.length})</Text>
            {allocError && (
              <Alert type="error" showIcon style={{ margin: '6px 0' }} message={allocError} />
            )}
            <Table<OpenInvoice>
              style={{ marginTop: 6 }}
              size="small"
              bordered
              rowKey="id"
              loading={openQ.isLoading}
              pagination={false}
              scroll={{ y: 190 }}
              dataSource={invoices}
              rowSelection={{
                selectedRowKeys: selectedIds,
                onChange: (keys) => {
                  setSelectedIds(keys.map(Number));
                  setAllocError('');
                },
              }}
              columns={[
                { title: 'Invoice', dataIndex: 'invoiceNo', ellipsis: true },
                { title: 'Date', dataIndex: 'invoiceDate', width: 95, render: fmtDate },
                {
                  title: 'Outstanding',
                  dataIndex: 'outstanding',
                  width: 120,
                  align: 'right',
                  render: (n: number) => formatCurrency(n),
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
                      style={{ width: '100%' }}
                      disabled={!selectedIds.includes(inv.id)}
                      value={applied[inv.id] ?? 0}
                      onChange={(val) => updateApplied(inv, val)}
                    />
                  ),
                },
              ]}
            />
            <Text type="secondary" style={{ fontSize: 12 }}>
              Applied {formatCurrency(totalApplied)}
              {leftOver > 0 && ` · ${formatCurrency(leftOver)} will be kept on account`}
            </Text>
          </div>
        )}

        <Form.Item name="narration" label="Narration">
          <Input.TextArea rows={2} maxLength={500} showCount />
        </Form.Item>
      </Form>

      {!isCash && mode && !mode.autoPost && (
        <Alert
          type="warning"
          showIcon
          message="This receipt will not post to the ledger until Accounts approves it."
        />
      )}
    </Modal>
  );
};

export default ReceivePaymentModal;