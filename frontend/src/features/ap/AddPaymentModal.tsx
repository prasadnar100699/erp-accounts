// frontend/src/features/ap/AddPaymentModal.tsx
import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal,
  Form,
  DatePicker,
  Select,
  Input,
  InputNumber,
  Divider,
  message,
  Spin,
  Alert,
  Row,
  Col,
  Typography,
  Tag,
} from 'antd';
import dayjs, { Dayjs } from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { ArrowRightOutlined } from '@ant-design/icons';
import { useQuery, useMutation } from '@tanstack/react-query';
import api from '@/lib/api';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

const { TextArea } = Input;
const { Text } = Typography;

interface MappedBank {
  bank_id: number;
  bank_name: string;
  swift_code: string | null;
  account_number?: string | null;
  ledger_account_id: number;
  ledger_code: string;
  ledger_name: string;
  currency: string;
  slip_template_exists?: boolean;
  ap_ready?: boolean;
}

interface SupplierPaymentData {
  supplier_id: string;
  supplier_key?: number | string;
  payment_waiting_id?: number | string;
  id?: number | string;
  waiting_id?: number | string;
  supplier_name: string;
  supplier_category?: 'INTERNATIONAL' | 'DOMESTIC';
  invoice_number: string;
  proforma_invoice_number?: string | null;
  commercial_invoice_amount?: number;
  current_request_amount?: number;
  total_amount: number;
  remaining_amount: number;
  bank_key?: string | number;
  bank_name?: string;
  currency: string;
  ledger_account_id?: number;
  ledger_name?: string;
  ledger_code?: string;
  fiscal_period_id?: number;
  bank_mapping_exists?: boolean;
  slip_template_exists?: boolean;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  paymentData: SupplierPaymentData | null;
}

const fmt = (n: number, decimals = 2, currencyCode?: string | null) =>
  formatCurrency(n, {
    currencyCode,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
    includeSymbol: decimals === 6 ? false : undefined,
  });

const AddPaymentModal: React.FC<Props> = ({
  open,
  onClose,
  onSuccess,
  paymentData,
}) => {
  const [form] = Form.useForm();

  const isInternational = paymentData?.supplier_category === 'INTERNATIONAL';

  const hasNoBankAssigned =
    !paymentData?.bank_key ||
    !paymentData?.bank_name ||
    paymentData.bank_name === 'N/A' ||
    !paymentData?.ledger_account_id ||
    paymentData?.bank_mapping_exists === false ||
    paymentData?.slip_template_exists === false;

  const [selectedAccountId, setSelectedAccountId] = useState<number | null>(null);

  useEffect(() => {
    if (open) setSelectedAccountId(null);
  }, [open, paymentData]);

  const fiscalPeriodId = paymentData?.fiscal_period_id ?? 1;
  const invoiceCurrency = (
    paymentData?.currency || getDefaultCurrencyCode()
  )
    .toString()
    .split(',')[0]
    .trim()
    .toUpperCase();

  const selectedDate: Dayjs | undefined = Form.useWatch('date', form);
  const rateDate = selectedDate?.format('YYYY-MM-DD') ?? todayYmd();

  // ── Mapped banks (when invoice has no bank) ──
  const { data: mappedBanksData, isLoading: banksLoading, isError: banksError } =
  useQuery<MappedBank[]>({
    queryKey: ['ap-banks-mapped'],
    queryFn: async () => (await api.get('/ap/banks/mapped')).data || [],
    enabled: open && hasNoBankAssigned,
  });

  const banks: MappedBank[] = mappedBanksData || [];

  // ── FX rate for invoice currency on voucher date ──
  // Uses same daily-rate source the backend uses (suggested-rate or daily-rates).
  const {
    data: fxInfo,
    isLoading: fxLoading,
    isError: fxError,
  } = useQuery({
    queryKey: ['ap-fx-rate', invoiceCurrency, rateDate],
    queryFn: async () => {
      // Resolve company local currency up front — needed for the
      // "same currency" short-circuit and as the fallback display currency.
      let localCurrency = getDefaultCurrencyCode();
      try {
        const company = await api.get('/company/profile');
        if (company.data?.default_currency) {
          localCurrency = String(company.data.default_currency)
            .trim()
            .toUpperCase();
        }
      } catch {
        /* ignore — keep default */
      }

      if (invoiceCurrency === localCurrency) {
        return { rate: 1, localCurrency, source: 'local' as const };
      }

      // Prefer dedicated suggested-rate endpoint.
      // NOTE: backend (FxRateService.getSuggestedRate) returns the rate
      // under `suggested_rate`, not `rate` / `exchange_rate` — those keys
      // don't exist on the response, so check suggested_rate first.
      try {
        const res = await api.get('/fx/suggested-rate', {
          params: { currency: invoiceCurrency, rate_date: rateDate },
        });
        const rate = Number(
          res.data?.suggested_rate_byr ??
            res.data?.suggested_rate ??
            res.data?.rate ??
            res.data?.exchange_rate,
        );
        const local =
          (res.data?.local_currency || res.data?.base_currency || localCurrency)
            .toString()
            .toUpperCase();
        if (rate > 0) {
          return { rate, localCurrency: local, source: 'suggested' as const };
        }
      } catch {
        // fall through
      }

      // Last resort: bulk daily rates list.
      // NOTE: backend (FxRateService.getDailyRatesSetup) returns the list
      // under `currencies` (each row: { currency, currency_name, rate,
      // previous_rate }) — not `rates`.
      try {
        const res = await api.get('/fx/daily-rates/setup', {
          params: { rate_date: rateDate },
        });
        const rows = res.data?.currencies || res.data?.rates || [];
        const match = (Array.isArray(rows) ? rows : []).find(
          (r: any) =>
            String(r.currency || r.currency_code || '')
              .toUpperCase() === invoiceCurrency,
        );
        const rate = Number(match?.rate ?? match?.exchange_rate);
        if (rate > 0) {
          return { rate, localCurrency, source: 'daily' as const };
        }
      } catch {
        /* ignore */
      }

      return {
        rate: null as number | null,
        localCurrency,
        source: 'missing' as const,
      };
    },
    enabled: open && !!paymentData && !!invoiceCurrency,
    staleTime: 60_000,
  });

  const exchangeRate = fxInfo?.rate ?? null;
  const localCurrency = (fxInfo?.localCurrency || getDefaultCurrencyCode()).toUpperCase();
  const fxMissing =
    invoiceCurrency !== localCurrency &&
    (exchangeRate == null || exchangeRate <= 0);

  const foreignAmount = Number(paymentData?.remaining_amount ?? 0);
  const localAmount =
    exchangeRate != null && exchangeRate > 0
      ? Math.round(foreignAmount * exchangeRate * 100) / 100
      : null;

  const canProceed =
    (!hasNoBankAssigned || selectedAccountId !== null) && !fxMissing;

  const selectedAccountObj: MappedBank | null = useMemo(() => {
    if (hasNoBankAssigned) {
    if (!selectedAccountId) return null;
      return banks.find((b) => Number(b.bank_id) === selectedAccountId) || null;
    }
    if (!paymentData?.ledger_account_id || !paymentData?.ledger_name) {
      return null;
    }
    return {
      bank_id: Number(paymentData.bank_key),
      bank_name: paymentData.bank_name || '',
      swift_code: null,
      ledger_account_id: paymentData.ledger_account_id,
      ledger_code: paymentData.ledger_code || '',
      ledger_name: paymentData.ledger_name,
      currency: paymentData.currency || invoiceCurrency,
      balance: 0,
    };
  }, [hasNoBankAssigned, selectedAccountId, banks, paymentData, invoiceCurrency]);

  useEffect(() => {
    if (!open || !paymentData) return;
    form.setFieldsValue({
      date: dayjs(todayYmd()),
      amount: paymentData.remaining_amount,
      narration: `Being amount paid towards ${paymentData.supplier_name} - Invoice ${paymentData.invoice_number}`,
    });
  }, [open, paymentData, form]);

  const voucherNumber = useMemo(() => {
    if (!selectedDate) return 'PV/YYYY/XXXX';
    return `PV/${dayjs(selectedDate).format('YYYY')}/XXXX`;
  }, [selectedDate]);

  const createMutation = useMutation({
    mutationFn: async (values: any) => {
      const waitingId =
        paymentData?.payment_waiting_id ||
        paymentData?.id ||
        paymentData?.waiting_id;

      if (!waitingId) {
        throw new Error('waiting_id is missing from paymentData');
      }
      if (hasNoBankAssigned && !selectedAccountObj) {
        throw new Error('Please assign a bank to this invoice before proceeding');
      }
      if (fxMissing) {
        throw new Error(
          `Exchange rate not found for ${invoiceCurrency} on ${rateDate}`,
        );
      }

      const bank_id = selectedAccountObj?.bank_id;
      const bank_name = selectedAccountObj?.bank_name;
      const account_id =
        selectedAccountObj?.ledger_account_id ?? paymentData?.ledger_account_id;

      const payload: any = {
        waiting_id: Number(waitingId),
        supplier_key: paymentData?.supplier_key || paymentData?.supplier_id,
        supplier_id: paymentData?.supplier_id,
        invoice_number: paymentData?.invoice_number,
        account_id,
        amount: Number(values.amount || 0),
        narration: values.narration,
        is_international: isInternational,
        company_id: 1,
        branch_id: 1,
        // Invoice currency + rate (backend resolves if rate omitted)
        currency: invoiceCurrency,
        exchange_rate: exchangeRate ?? undefined,
        payment_rate: exchangeRate ?? undefined,
        date: values.date?.format('YYYY-MM-DD'),
        bank_id,
        bank_name,
      };

      const res = await api.post('/ap/supplier-payments/create-voucher', payload);
      return res.data;
    },
    onSuccess: (data) => {
      const rateMsg =
        data?.exchange_rate != null
          ? ` @ ${data.exchange_rate} → ${fmt(data.local_amount ?? 0, 2, data.local_currency || localCurrency)}`
          : '';
      message.success(
        `Payment Voucher ${data?.data?.voucherNumber || data?.voucher_number || ''} created${rateMsg}`,
      );
      form.resetFields();
      setSelectedAccountId(null);
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      if (err?.response?.status === 401) {
        Modal.error({
          title: 'Session Expired',
          content: 'Your login session has expired or is no longer valid. Sign in again before creating a voucher.',
          okText: 'OK',
        });
        return;
      }

      const detail =
        err?.response?.data?.message ||
        err?.response?.data?.detail ||
        err?.message ||
        '';

      if (
        String(detail).toLowerCase().includes('exchange rate') ||
        String(detail).toLowerCase().includes('fx')
      ) {
        Modal.error({
          title: 'FX Rate Required',
          content: detail,
          okText: 'OK',
        });
        return;
      }

      if (detail.includes('assign a bank') || detail.includes('No bank assigned')) {
        Modal.error({
          title: 'Bank Not Assigned',
          content:
            'This invoice does not have a bank assigned. Please select an account above before creating the payment voucher.',
        });
        return;
      }

      if (detail.includes('Bank ledger mapping')) {
        Modal.error({
          title: 'Bank Ledger Mapping Missing',
          content:
            'The selected bank is not mapped to any Ledger Account. Please configure Bank Ledger Mapping first.',
        });
        return;
      }

      if (detail.includes('Bank slip template')) {
        Modal.error({
          title: 'Bank Slip Template Missing',
          content:
            'No Bank Slip Template is configured for this bank. Please configure a template before creating the voucher.',
        });
        return;
      }

      Modal.error({
        title: 'Voucher Creation Failed',
        content: detail || 'Failed to create Bank Payment Voucher.',
      });
    },
  });

  const handleSubmit = () => {
    form.validateFields().then((values) => {
      if (hasNoBankAssigned && !selectedAccountId) {
        message.error('Please select an account before creating voucher');
        return;
      }
      if (fxMissing) {
        message.error(
          `Exchange rate not found for ${invoiceCurrency} on ${rateDate}. Add it in Daily FX Rates.`,
        );
        return;
      }
      if (!values.amount || Number(values.amount) <= 0) {
        form.setFields([
          { name: 'amount', errors: ['Amount must be greater than 0'] },
        ]);
        return;
      }
      createMutation.mutate(values);
    });
  };

  if (!paymentData) return null;

  return (
    <Modal
      title={`Bank Payment Voucher ${isInternational ? '(International)' : '(Domestic)'}`}
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      okText="Create Voucher"
      okButtonProps={{
        icon: <ArrowRightOutlined />,
        loading: createMutation.isPending,
        disabled: !canProceed || fxLoading,
      }}
      width={1100}
      styles={{ body: { maxHeight: '82vh', overflowY: 'auto', padding: 24 } }}
      centered
      maskClosable={false}
      destroyOnClose
    >
      <Spin
        spinning={(banksLoading && hasNoBankAssigned) || fxLoading}
        tip={fxLoading ? 'Loading FX rate…' : 'Loading accounts…'}
      >
        {banksError && hasNoBankAssigned && (
          <Alert
            type="error"
            message="Failed to load mapped banks"
            showIcon
            style={{ marginBottom: 16 }}
          />
        )}

        {fxMissing && (
          <Alert
            type="error"
            showIcon
            style={{ marginBottom: 16 }}
            message={`Exchange rate missing for ${invoiceCurrency} on ${rateDate}`}
            description="Add the conversion rate in Daily FX Rates before creating this payment voucher."
          />
        )}

        <Form form={form} layout="vertical">
          <Row gutter={16}>
            <Col span={8}>
              <Form.Item label="Voucher Type">
                <Input value="Supplier Payment" disabled />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item label="Voucher No.">
                <Input value={voucherNumber} disabled />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item name="date" label="Date" rules={[{ required: true }]}>
                <DatePicker format="DD/MM/YYYY" style={{ width: '100%' }} />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={12}>
              {hasNoBankAssigned ? (
                <Form.Item
                  name="accountId"
                  label="Account (From) *"
                  rules={[{ required: true, message: 'Please select an account' }]}
                  extra="No bank is assigned to this invoice — select the account to pay from."
                >
                  <Select
                    placeholder="Select bank"
                    loading={banksLoading}
                    onChange={(value) => setSelectedAccountId(value)}
                    options={banks.map((bank) => ({
                      value: bank.bank_id,
                      disabled: bank.slip_template_exists === false,
                      label: `${bank.bank_name} (${bank.ledger_code} - ${bank.ledger_name}) · ${bank.currency}${
                        bank.slip_template_exists === false ? ' · no slip template' : ''
                      }`,
                    }))}
                    notFoundContent={banksLoading ? 'Loading...' : 'No banks with ledger mapping found'}
                  />
                </Form.Item>
              ) : (
                <Form.Item label="Account (From)">
                  <Input
                    disabled
                    value={
                      selectedAccountObj
                        ? `${selectedAccountObj.bank_name} (${selectedAccountObj.ledger_code} - ${selectedAccountObj.ledger_name})`
                        : 'Bank Mapping Missing'
                    }
                  />
                </Form.Item>
              )}
            </Col>
            <Col span={12}>
              <Form.Item label="Particulars (To)">
                <Input value={paymentData.supplier_name} disabled />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={8}>
              <Form.Item label="PFI No.">
                <Input value={paymentData.proforma_invoice_number || '—'} disabled />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item label="Commercial Invoice No.">
                <Input value={paymentData.invoice_number || '—'} disabled />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item label={`Total CI Amount (${invoiceCurrency})`}>
                <Input
                  value={fmt(Number(paymentData.commercial_invoice_amount ?? 0), 2, invoiceCurrency)}
                  disabled
                />
              </Form.Item>
            </Col>
          </Row>

          <Row gutter={16}>
            <Col span={8}>
              <Form.Item name="amount" label={`Current Request (${invoiceCurrency})`} rules={[{ required: true }]}>
                <InputNumber
                  style={{ width: '100%' }}
                  disabled
                  formatter={(value) =>
                    value
                      ? `${value}`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')
                      : ''
                  }
                />
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item label="Invoice currency">
                <Tag color="blue" style={{ fontWeight: 700 }}>
                  {invoiceCurrency}
                </Tag>
              </Form.Item>
            </Col>
            <Col span={8}>
              <Form.Item label="FX rate (invoice → local)">
                {fxLoading ? (
                  <Text type="secondary">Loading…</Text>
                ) : exchangeRate != null ? (
                  <Text strong>
                    1 {invoiceCurrency} = {fmt(exchangeRate, 6)} {localCurrency}
                  </Text>
                ) : (
                  <Text type="danger">Rate not found</Text>
                )}
              </Form.Item>
            </Col>
          </Row>

          {localAmount != null && invoiceCurrency !== localCurrency && (
            <Alert
              type="info"
              showIcon
              style={{ marginBottom: 16 }}
              message="Local currency conversion"
              description={
                <span>
                  {fmt(foreignAmount, 2, invoiceCurrency)} × {fmt(exchangeRate!, 6)} ={' '}
                  <strong>
                    {fmt(localAmount, 2, localCurrency)}
                  </strong>
                </span>
              }
            />
          )}

          <Form.Item
            name="narration"
            label="Narration"
            rules={[{ required: true, max: 500 }]}
          >
            <TextArea
              rows={3}
              placeholder="Being amount paid towards ..."
              maxLength={500}
              showCount
            />
          </Form.Item>

          <Divider />

          {/* Accounting Preview — amounts in LOCAL currency when rate exists */}
          <div
            style={{
              background: '#f6f8fa',
              borderRadius: 8,
              padding: 16,
            }}
          >
            <div style={{ fontWeight: 600, marginBottom: 8 }}>
              Accounting Preview
            </div>
            <div style={{ fontSize: 12, color: '#666', marginBottom: 12 }}>
              Journal posts in <strong>{localCurrency}</strong>
              {invoiceCurrency !== localCurrency && exchangeRate != null
                ? ` (converted from ${invoiceCurrency} @ ${fmt(exchangeRate, 6)})`
                : ''}
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <span>
                <strong>Debit</strong>
              </span>
              <span>{paymentData.supplier_name}</span>
              <span>
                {localAmount != null
                  ? fmt(localAmount, 2, localCurrency)
                  : fmt(foreignAmount, 2, invoiceCurrency)}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                marginBottom: 12,
              }}
            >
              <span>
                <strong>Credit</strong>
              </span>
              <span>
                {selectedAccountObj
                  ? `${selectedAccountObj.bank_name} (${selectedAccountObj.ledger_code} - ${selectedAccountObj.ledger_name})`
                  : 'Bank Not Selected'}
              </span>
              <span>
                {localAmount != null
                  ? fmt(localAmount, 2, localCurrency)
                  : fmt(foreignAmount, 2, invoiceCurrency)}
              </span>
            </div>

            <Divider style={{ margin: '12px 0' }} />

            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                fontSize: 12,
                color: '#666',
              }}
            >
              <span>
                Invoice: {fmt(foreignAmount, 2, invoiceCurrency)}
              </span>
              <span>
                Rate:{' '}
                {exchangeRate != null
                  ? fmt(exchangeRate, 6)
                  : fxError || fxMissing
                    ? '—'
                    : '…'}
              </span>
              <span>
                Local:{' '}
                {localAmount != null
                  ? fmt(localAmount, 2, localCurrency)
                  : '—'}
              </span>
            </div>
          </div>
        </Form>
      </Spin>
    </Modal>
  );
};

export default AddPaymentModal;
