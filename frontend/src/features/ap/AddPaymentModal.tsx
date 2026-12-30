// frontend/src/features/ap/AddPaymentModal.tsx
import React from 'react';
import { Modal, message, Spin, Alert, Tag, Typography, InputNumber, Button } from 'antd';
import { ArrowRightOutlined } from '@ant-design/icons';
import { useQuery, useMutation } from '@tanstack/react-query';
import dayjs from 'dayjs';
import api from '@/lib/api';
import { todayYmd } from '@/lib/dateFormat';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

const { Text } = Typography;

interface MappedBank {
  bank_id: number;
  bank_name: string;
  ledger_account_id: number;
  ledger_code: string;
  ledger_name: string;
  currency: string;
  local_currency?: string | null;
  slip_template_exists?: boolean;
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
  invoice_creation_date?: string | null;
  invoice_fx_rate?: number | null;
  fx_rate_missing?: boolean;
  company_key?: number | null;
  against_type?: string | null;
  proforma_invoice_number?: string | null;
  commercial_invoice_amount?: number;
  current_request_amount?: number;
  total_amount: number;
  remaining_amount: number;
  bank_key?: string | number;
  bank_name?: string;
  currency: string;
  local_currency?: string | null;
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

const money = (n: number, currencyCode?: string | null) =>
  formatCurrency(n, { currencyCode, minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rateText = (n: number) =>
  formatCurrency(n, { minimumFractionDigits: 6, maximumFractionDigits: 6, includeSymbol: false });

/** Local currency and the invoice → local rate on a date (rate is null if none). */
async function fetchFx(currency: string, date: string) {
  let localCurrency = getDefaultCurrencyCode();
  try {
    const { data } = await api.get('/company/profile');
    if (data?.default_currency) localCurrency = String(data.default_currency).trim().toUpperCase();
  } catch { /* keep default */ }

  if (currency === localCurrency) return { rate: 1 as number | null, localCurrency };

  try {
    const { data } = await api.get('/fx/suggested-rate', { params: { currency, rate_date: date } });
    const rate = Number(data?.suggested_rate_byr ?? data?.suggested_rate ?? data?.rate ?? data?.exchange_rate);
    if (rate > 0) {
      return {
        rate,
        localCurrency: String(data?.local_currency || data?.base_currency || localCurrency).toUpperCase(),
      };
    }
  } catch { /* try the daily list */ }

  try {
    const { data } = await api.get('/fx/daily-rates/setup', { params: { rate_date: date } });
    const rows = data?.currencies || data?.rates || [];
    const match = (Array.isArray(rows) ? rows : []).find(
      (r: any) => String(r.currency || r.currency_code || '').toUpperCase() === currency,
    );
    const rate = Number(match?.rate ?? match?.exchange_rate);
    if (rate > 0) return { rate, localCurrency };
  } catch { /* no rate */ }

  return { rate: null, localCurrency };
}

const AddPaymentModal: React.FC<Props> = ({ open, onClose, onSuccess, paymentData }) => {
  const isInternational = paymentData?.supplier_category === 'INTERNATIONAL';
  const currency = String(paymentData?.currency || getDefaultCurrencyCode()).split(',')[0].trim().toUpperCase();
  const rateDate = todayYmd();
  const [manualInvoiceFxRate, setManualInvoiceFxRate] = React.useState<number | null>(null);
  const [invoiceFxRateSaved, setInvoiceFxRateSaved] = React.useState(false);
  const invoiceFxDate = paymentData?.invoice_creation_date
    ? dayjs(paymentData.invoice_creation_date).format('YYYY-MM-DD')
    : null;
  const invoiceFxMissing = paymentData?.fx_rate_missing === true && !invoiceFxRateSaved;
  const docLabel = paymentData?.against_type?.toUpperCase() === 'SPI'
    ? `SPI ${paymentData.proforma_invoice_number || paymentData.invoice_number}`
    : `Invoice ${paymentData?.invoice_number?.trim()}`;
  const narration = `Being amount paid towards ${paymentData?.supplier_name} - ${docLabel}`;

  const banksQ = useQuery<MappedBank[]>({
    queryKey: ['ap-banks-mapped'],
    queryFn: async () => (await api.get('/ap/banks/mapped')).data || [],
    enabled: open,
    refetchOnMount: 'always', // pick up a ledger mapping just added
  });
  const banks = banksQ.data ?? [];

  const fxQ = useQuery({
    queryKey: ['ap-fx-rate', currency, rateDate],
    queryFn: () => fetchFx(currency, rateDate),
    enabled: open && !!paymentData,
    staleTime: 60_000,
  });

  const rate = fxQ.data?.rate ?? null;
  const localCurrency = (fxQ.data?.localCurrency || getDefaultCurrencyCode()).toUpperCase();
  const isForeign = currency !== localCurrency;
  const fxMissing = !fxQ.isLoading && isForeign && !(rate && rate > 0);
  const amount = Number(paymentData?.remaining_amount ?? 0);
  const localAmount = rate ? Math.round(amount * rate * 100) / 100 : null;

  // The invoice's own bank decides the ledger. The user cannot pick another.
  const bankKey = Number(paymentData?.bank_key) || null;
  const mapped = banks.find((b) => Number(b.bank_id) === bankKey);
  const rowHasLedger = !!paymentData?.ledger_account_id && paymentData.bank_mapping_exists !== false;
  const ledger = mapped
    ? { id: mapped.ledger_account_id, code: mapped.ledger_code, name: mapped.ledger_name }
    : rowHasLedger
      ? { id: paymentData!.ledger_account_id!, code: paymentData!.ledger_code, name: paymentData!.ledger_name }
      : null;
  const bankName = mapped?.bank_name || paymentData?.bank_name || '';
  const ledgerLabel = ledger ? [ledger.code, ledger.name].filter(Boolean).join(' - ') : 'Not mapped';

  const slipMissing = mapped
    ? mapped.slip_template_exists === false
    : paymentData?.slip_template_exists === false;
  const bankProblem = banksQ.isFetching
    ? null
    : !bankKey
      ? 'This invoice has no bank assigned.'
      : !ledger
        ? banksQ.isError
          ? 'Could not load the bank ledger mapping. Close and try again.'
          : `${bankName} has no ledger account. Add it in Bank Ledger Mapping.`
        : slipMissing
          ? `${bankName} has no bank slip template. Add one, then try again.`
          : null;

  const saveInvoiceFxRateMutation = useMutation({
    mutationFn: async () => {
      if (!invoiceFxDate) throw new Error('Invoice creation date is unavailable; cannot save the invoice FX rate.');
      if (!manualInvoiceFxRate || manualInvoiceFxRate <= 0) throw new Error('Enter a valid positive FX conversion rate.');
      await api.post('/fx/daily-rates/bulk', {
        rate_date: invoiceFxDate,
        company_key: Number(paymentData?.company_key || 1),
        rates: [{ currency, rate_avg: manualInvoiceFxRate }],
      });
    },
    onSuccess: () => {
      setInvoiceFxRateSaved(true);
      message.success(`Invoice FX rate saved for ${dayjs(invoiceFxDate).format('DD/MM/YYYY')} in forex_rate_avg.`);
    },
    onError: (err: any) => message.error(err?.response?.data?.message || err?.message || 'Unable to save invoice FX rate.'),
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const waitingId = paymentData?.payment_waiting_id || paymentData?.id || paymentData?.waiting_id;
      if (!waitingId) throw new Error('waiting_id is missing from paymentData');

      const res = await api.post('/ap/supplier-payments/create-voucher', {
        waiting_id: Number(waitingId),
        supplier_key: paymentData?.supplier_key || paymentData?.supplier_id,
        supplier_id: paymentData?.supplier_id,
        invoice_number: paymentData?.invoice_number,
        account_id: ledger?.id,
        amount,
        narration,
        is_international: isInternational,
        company_id: 1,
        branch_id: 1,
        currency,
        exchange_rate: rate ?? undefined,
        payment_rate: rate ?? undefined,
        date: rateDate,
        bank_id: bankKey,
        bank_name: bankName,
      });
      return res.data;
    },
    onSuccess: (data) => {
      message.success(`Payment voucher ${data?.data?.voucherNumber || data?.voucher_number || ''} created`);
      onSuccess?.();
      onClose();
    },
    onError: (err: any) => {
      if (err?.response?.status === 401) {
        Modal.error({ title: 'Session expired', content: 'Sign in again before creating a voucher.' });
        return;
      }
      const raw = err?.response?.data?.message || err?.response?.data?.detail || err?.message || '';
      const detail = Array.isArray(raw) ? raw.join(', ') : String(raw);
      const title = /exchange rate|\bfx\b/i.test(detail)
        ? 'FX rate required'
        : /assign a bank|no bank assigned/i.test(detail)
          ? 'Bank not assigned'
          : /bank ledger mapping/i.test(detail)
            ? 'Bank ledger mapping missing'
            : /bank slip template/i.test(detail)
              ? 'Bank slip template missing'
              : 'Voucher creation failed';
      Modal.error({ title, content: detail || 'Failed to create the payment voucher.' });
    },
  });

  const handleSubmit = () => {
    if (amount <= 0) {
      message.error('Amount must be greater than 0');
      return;
    }
    createMutation.mutate();
  };

  if (!paymentData) return null;

  const posted = localAmount != null ? money(localAmount, localCurrency) : money(amount, currency);

  return (
    <Modal
      title={
        <div>
          <div>Bank payment voucher</div>
          <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
            {paymentData.supplier_name}
          </Text>{' '}
          <Tag style={{ fontSize: 11, fontWeight: 400 }}>{isInternational ? 'International' : 'Domestic'}</Tag>
        </div>
      }
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      okText="Create voucher"
      okButtonProps={{
        icon: <ArrowRightOutlined />,
        loading: createMutation.isPending,
        disabled: !ledger || !!bankProblem || banksQ.isFetching || fxMissing || fxQ.isLoading || invoiceFxMissing,
      }}
      width={640}
      styles={{ body: { maxHeight: '72vh', overflowY: 'auto' } }}
      centered
      maskClosable={false}
      destroyOnClose
    >
      <Spin spinning={fxQ.isLoading || banksQ.isFetching}>
        {/* Amount summary */}
        <div className="flex flex-wrap justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 mb-4">
          <div>
            <div className="text-xs text-slate-500">Amount to pay</div>
            <div className="text-2xl font-semibold text-slate-900">{money(amount, currency)}</div>
          </div>
          {isForeign && (
            <div className="text-right">
              <div className="text-xs text-slate-500">In {localCurrency}</div>
              <div className="text-lg font-semibold text-emerald-700">
                {localAmount != null ? money(localAmount, localCurrency) : '—'}
              </div>
              <div className="text-xs text-slate-500">
                {rate ? `1 ${currency} = ${rateText(rate)} ${localCurrency}` : 'Rate not found'}
              </div>
            </div>
          )}
        </div>

        {fxMissing && (
          <Alert type="error" showIcon className="mb-4"
            message={`No ${currency} exchange rate for ${dayjs(rateDate).format('DD/MM/YYYY')}`}
            description="Add it in Daily FX Rates, then create the voucher." />
        )}
        {paymentData.fx_rate_missing && !invoiceFxRateSaved && (
          <Alert
            type="warning"
            showIcon
            className="mb-4"
            message={`Invoice FX rate missing for ${currency} on ${invoiceFxDate ? dayjs(invoiceFxDate).format('DD/MM/YYYY') : 'unknown invoice creation date'}`}
            description={
              <div className="mt-2 flex items-center gap-2">
                <InputNumber
                  min={0.0000000001}
                  precision={10}
                  value={manualInvoiceFxRate}
                  onChange={(value) => setManualInvoiceFxRate(value == null ? null : Number(value))}
                  placeholder="Enter forex_rate_avg"
                  style={{ width: 220 }}
                />
                <Button
                  size="small"
                  type="primary"
                  loading={saveInvoiceFxRateMutation.isPending}
                  disabled={!invoiceFxDate || !manualInvoiceFxRate || manualInvoiceFxRate <= 0}
                  onClick={() => saveInvoiceFxRateMutation.mutate()}
                >
                  Save Invoice FX Rate
                </Button>
              </div>
            }
          />
        )}
        {bankProblem && <Alert type="error" showIcon className="mb-4" message={bankProblem} />}


        {/* Read-only details */}
        <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-sm m-0 mb-3">
          {[
            ['Payment date', dayjs(rateDate).format('DD/MM/YYYY')],
            ['Bank', bankName || '—'],
            ['Bank ledger', ledgerLabel],
            ['Narration', narration],
          ].map(([label, value]) => (
            <React.Fragment key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className="col-span-2 m-0 break-words text-slate-900">{value}</dd>
            </React.Fragment>
          ))}
        </dl>

        {/* Journal preview */}
        <table className="w-full text-xs border border-slate-200 mt-2">
          <thead className="bg-slate-50 text-slate-500">
            <tr>
              <th className="px-3 py-1.5 text-left font-medium">Journal entry ({localCurrency})</th>
              <th className="px-3 py-1.5 text-right font-medium">Debit</th>
              <th className="px-3 py-1.5 text-right font-medium">Credit</th>
            </tr>
          </thead>
          <tbody>
            <tr className="border-t border-slate-200">
              <td className="px-3 py-1.5">{paymentData.supplier_name}</td>
              <td className="px-3 py-1.5 text-right font-mono">{posted}</td>
              <td />
            </tr>
            <tr className="border-t border-slate-200">
              <td className="px-3 py-1.5">{ledgerLabel}</td>
              <td />
              <td className="px-3 py-1.5 text-right font-mono">{posted}</td>
            </tr>
          </tbody>
        </table>
      </Spin>
    </Modal>
  );
};

export default AddPaymentModal;