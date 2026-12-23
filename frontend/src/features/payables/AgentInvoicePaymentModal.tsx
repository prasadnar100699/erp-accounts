import React, { useEffect, useState } from 'react';
import { Modal, message, Spin, Alert, Tag, Typography, Input, InputNumber } from 'antd';
import { ArrowRightOutlined } from '@ant-design/icons';
import { useQuery, useMutation } from '@tanstack/react-query';
import dayjs from 'dayjs';
import api from '@/lib/api';
import { todayYmd } from '@/lib/dateFormat';
import { openPdfPrintPreview } from '@/lib/pdfPrintPreview';
import { formatCurrency, getDefaultCurrencyCode } from '@/lib/currencyFormatting';

const { Text } = Typography;
const { TextArea } = Input;

interface Ledger {
  id: number;
  code: string;
  name: string;
  currency: string;
  balance: number;
}

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  paymentData: any;
}

const money = (n: number, currencyCode?: string | null) =>
  formatCurrency(n, { currencyCode, minimumFractionDigits: 2, maximumFractionDigits: 2 });
const rateText = (n: number) =>
  formatCurrency(n, { minimumFractionDigits: 2, maximumFractionDigits: 6, includeSymbol: false });

const AgentInvoicePaymentModal: React.FC<Props> = ({ open, onClose, onSuccess, paymentData }) => {
  const [narration, setNarration] = useState('');
  const [paymentAmountInput, setPaymentAmountInput] = useState<number | null>(null);

  const isInternational =
    String(paymentData?.supplier_category ?? paymentData?.transaction_type ?? '')
      .trim()
      .toUpperCase() === 'INTERNATIONAL';

  const localCurrency = String(paymentData?.local_currency || getDefaultCurrencyCode())
    .trim()
    .toUpperCase();
  const currency = String(paymentData?.currency_code || localCurrency).trim().toUpperCase();
  const isForeign = currency !== localCurrency;

  const defaultAmount = Number(paymentData?.outstanding_amount ?? paymentData?.amount_need_to_pay ?? paymentData?.remaining_amount ?? 0);
  const amount = paymentAmountInput ?? defaultAmount;
  const invoiceFxRate = Number(paymentData?.invoice_fx_rate);
  const rateDate = todayYmd();
  const payee = paymentData?.supplier_name || paymentData?.agent_name || '';
  const waitingId = Number(paymentData?.payment_waiting_id);

  const ledgerId = Number(paymentData?.ledger_account_id);
  const ledgerAccountId = Number.isInteger(ledgerId) && ledgerId > 0 ? ledgerId : null;

  // Uses suggested_rate only (not suggested_rate_byr / _slr), then the invoice's stored rate.
  const fxQ = useQuery<number | null>({
    queryKey: ['agent-payment-suggested-fx-rate', currency, localCurrency, rateDate, waitingId],
    queryFn: async () => {
      if (!isForeign) return 1;
      try {
        const { data } = await api.get('/fx/suggested-rate', {
          params: {
            currency,
            rate_date: rateDate,
            ...(paymentData?.fiscal_period_id
              ? { fiscal_period_id: paymentData.fiscal_period_id }
              : {}),
          },
        });
        const suggested = Number(data?.suggested_rate);
        if (Number.isFinite(suggested) && suggested > 0) return suggested;
      } catch {
        // Fall back to the invoice's stored FX rate.
      }
      return Number.isFinite(invoiceFxRate) && invoiceFxRate > 0 ? invoiceFxRate : null;
    },
    enabled: open && !!paymentData,
    staleTime: 60_000,
  });

  // COA, for the mapped ledger's name and balance.
  const ledgersQ = useQuery<Ledger[]>({
    queryKey: ['active-coa-for-agent-payment'],
    queryFn: async () => {
      const res = await api.get('/general-ledger/coa/flat', { params: { is_active: true } });
      const items = res.data?.data || res.data || [];
      return items.map((item: any) => ({
        id: Number(item.id),
        code: String(item.code || ''),
        name: String(item.name || ''),
        currency: String(item.currency || localCurrency),
        balance: Number(item.balance || 0),
      }));
    },
    enabled: open,
  });

  const mappedLedger = ledgersQ.data?.find((l) => l.id === ledgerAccountId);

  const ledgerLabel = !ledgerAccountId
    ? 'Not mapped'
    : paymentData?.ledger_name
      ? [paymentData.ledger_code, paymentData.ledger_name].filter(Boolean).join(' - ')
      : mappedLedger
        ? [mappedLedger.code, mappedLedger.name].filter(Boolean).join(' - ')
        : `Ledger Account ID: ${ledgerAccountId}`;

  const bankProblem =
    ledgerAccountId && paymentData?.bank_mapping_exists !== false
      ? null
      : Array.isArray(paymentData?.configuration_errors) && paymentData.configuration_errors.length
        ? paymentData.configuration_errors.join('. ')
        : 'The selected company bank has no mapped ledger account.';

  const rate = fxQ.data ?? null;
  const fxMissing = !fxQ.isLoading && isForeign && !(rate && rate > 0);
  const localAmount = rate ? Math.round(amount * rate * 100) / 100 : null;
  const posted = localAmount != null ? money(localAmount, localCurrency) : money(amount, currency);

  // Reset the narration when the modal opens for an invoice.
  useEffect(() => {
    if (!open || !paymentData) return;
    setNarration(`Agent payment for invoice ${paymentData.invoice_number || ''}`);
    setPaymentAmountInput(Number(paymentData.outstanding_amount ?? paymentData.amount_need_to_pay ?? paymentData.remaining_amount ?? 0));
  }, [open, paymentData?.payment_waiting_id, paymentData?.invoice_number]);

  // Close if a payment already exists for this invoice.
  useEffect(() => {
    if (!open || !waitingId) return;
    let cancelled = false;
    api
      .get(`/agent-payments/check/${waitingId}`)
      .then((res) => {
        if (!cancelled && res.data?.exists) {
          message.info('Payment already exists for this invoice');
          onClose();
        }
      })
      .catch(() => {
        // The check must not block the modal.
      });
    return () => {
      cancelled = true;
    };
    // onClose is left out so a parent re-render does not repeat the check.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, waitingId]);

  const openPreview = async (paymentId: number | string) => {
    try {
      await openPdfPrintPreview(async () => {
        const res = await api.get(`/agent-payments/${paymentId}/pdf`, { responseType: 'blob' });
        return res.data;
      });
      message.success('Payment voucher print preview opened');
    } catch {
      message.error('Failed to open payment voucher print preview');
    }
  };

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await api.post('/agent-payments', {
        payment_waiting_id: waitingId,
        payment_mode: isInternational ? 'BANK_TRANSFER' : 'CASH',
        amount,
        ledger_account_id: ledgerAccountId,
        narration: narration.trim(),
        created_by: JSON.parse(localStorage.getItem('user') || '{}').id || 1,
      });
      return res.data;
    },
    onSuccess: (data) => {
      onSuccess?.();
      onClose();

      if (data.success === false) {
        message.warning(
          data.already_exists
            ? `Payment already exists! ID: ${data.payment_id}`
            : data.message || 'Payment already processed',
        );
        return;
      }

      if (isInternational) {
        message.success(
          data.message ||
            'International Agent Payment created successfully. Generate bank slip from the list when ready.',
        );
        return;
      }

      message.success('Agent Payment Voucher created successfully!');
      Modal.confirm({
        title: 'Open Payment Voucher Print Preview?',
        content: 'Would you like to open the payment voucher print preview now?',
        okText: 'Open Preview',
        cancelText: 'Later',
        onOk: () => openPreview(data.payment_id),
      });
    },
    onError: (err: any) => {
      if (err?.response?.status === 401) {
        Modal.error({ title: 'Session expired', content: 'Sign in again before creating a voucher.' });
        return;
      }
      const raw = err?.response?.data?.detail || err?.response?.data?.message || err?.message || '';
      const detail = Array.isArray(raw) ? raw.join(', ') : String(raw);
      Modal.error({
        title: 'Voucher creation failed',
        content: detail || 'Failed to create agent payment voucher',
      });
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

  const details: [string, React.ReactNode][] = [
    ['Payment date', dayjs(rateDate).format('DD/MM/YYYY')],
    ['Invoice', paymentData.invoice_number || '—'],
    ...(paymentData.bank_name ? [['Bank', paymentData.bank_name] as [string, React.ReactNode]] : []),
    ['Bank ledger', ledgerLabel],
  ];
  if (mappedLedger) {
    details.push([
      'Current balance',
      <span className={mappedLedger.balance < 0 ? 'text-red-600' : 'text-emerald-700'}>
        {mappedLedger.balance < 0 ? '-' : ''}
        {money(Math.abs(mappedLedger.balance), mappedLedger.currency)}
      </span>,
    ]);
  }

  return (
    <Modal
      title={
        <div>
          <div>Agent payment voucher</div>
          <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
            {payee}
          </Text>{' '}
          <Tag style={{ fontSize: 11, fontWeight: 400 }}>
            {isInternational ? 'International' : 'Domestic'}
          </Tag>
        </div>
      }
      open={open}
      onCancel={onClose}
      onOk={handleSubmit}
      okText="Create voucher"
      okButtonProps={{
        icon: <ArrowRightOutlined />,
        loading: createMutation.isPending,
        disabled: !!bankProblem || fxMissing || fxQ.isLoading || !narration.trim(),
      }}
      width={640}
      styles={{ body: { maxHeight: '72vh', overflowY: 'auto' } }}
      centered
      maskClosable={false}
      destroyOnClose
    >
      <Spin spinning={fxQ.isLoading || ledgersQ.isLoading}>
        {/* Amount summary */}
        <div className="flex flex-wrap justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 mb-4">
          <div>
            <div className="text-xs text-slate-500">Amount to pay</div>
            <div className="text-2xl font-semibold text-slate-900">{money(amount, currency)}</div>
            <div className="mt-2">
              <InputNumber
                aria-label="Payment amount in invoice currency"
                min={0.01}
                max={defaultAmount}
                precision={2}
                value={amount}
                onChange={(value) => setPaymentAmountInput(value)}
                style={{ width: 190 }}
              />
              <div className="text-xs text-slate-500 mt-1">Enter full or partial settlement amount ({currency}).</div>
            </div>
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
        {bankProblem && <Alert type="error" showIcon className="mb-4" message={bankProblem} />}

        {/* Read-only details */}
        <dl className="grid grid-cols-3 gap-x-3 gap-y-2 text-sm m-0 mb-3">
          {details.map(([label, value]) => (
            <React.Fragment key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className="col-span-2 m-0 break-words text-slate-900">{value}</dd>
            </React.Fragment>
          ))}
          <dt className="text-slate-500">Narration</dt>
          <dd className="col-span-2 m-0">
            <TextArea
              aria-label="Narration"
              autoSize={{ minRows: 1, maxRows: 4 }}
              value={narration}
              status={narration.trim() ? undefined : 'error'}
              onChange={(e) => setNarration(e.target.value)}
            />
          </dd>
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
              <td className="px-3 py-1.5">{payee}</td>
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

export default AgentInvoicePaymentModal;