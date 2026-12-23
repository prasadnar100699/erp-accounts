import React, { useEffect, useMemo, useState } from 'react';
import { Alert, InputNumber, Modal, Select, Space, Typography } from 'antd';
import { toast } from 'react-hot-toast';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';

const { Text } = Typography;

type SourceType = 'ON_ACCOUNT' | 'ADVANCE';

interface ReceiptAllocationProps {
  open: boolean;
  receipt: {
    receipt_id: number;
    client_id: number;
    client_name: string;
    receipt_no: string;
    payment_type: string;
    unallocated_amount: number;
  } | null;
  onClose: () => void;
  onSuccess: () => void;
}

interface InvoiceOption {
  invoice_state_id?: number;
  id?: number | string;
  sales_inv_no?: string;
  invoice_no?: string;
  outstanding_amount?: number;
  payment_status?: string;
}

const amountOf = (value: unknown) => Number(value || 0);

export default function ManageReceiptInvoiceAllocationModal({
  open,
  receipt,
  onClose,
  onSuccess,
}: ReceiptAllocationProps) {
  const [sourceType, setSourceType] = useState<SourceType>('ON_ACCOUNT');
  const [availableBalance, setAvailableBalance] = useState(0);
  const [invoices, setInvoices] = useState<InvoiceOption[]>([]);
  const [invoiceId, setInvoiceId] = useState<number | undefined>();
  const [amount, setAmount] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open || !receipt) return;
    const type: SourceType = String(receipt.payment_type).toUpperCase() === 'ADVANCE'
      ? 'ADVANCE'
      : 'ON_ACCOUNT';
    setSourceType(type);
    setInvoiceId(undefined);
    setAmount(null);
    setInvoices([]);
    setAvailableBalance(0);

    let active = true;
    setLoading(true);
    api.get(`/ar/customers/${receipt.client_id}`)
      .then(({ data }) => {
        if (!active) return;
        const debtor = data?.debtor || {};
        const balance = type === 'ADVANCE'
          ? amountOf(debtor.advance_amount)
          : amountOf(debtor.on_account_amount);
        setAvailableBalance(Math.min(balance, amountOf(receipt.unallocated_amount)));
        setInvoices((data?.invoices || []).filter((item: InvoiceOption) => amountOf(item.outstanding_amount) > 0.01));
      })
      .catch((error) => {
        if (active) toast.error(error?.response?.data?.message || 'Unable to load customer invoices');
      })
      .finally(() => active && setLoading(false));

    return () => { active = false; };
  }, [open, receipt]);

  const selectedInvoice = useMemo(
    () => invoices.find((item) => Number(item.invoice_state_id ?? item.id) === invoiceId),
    [invoices, invoiceId],
  );
  const maxAmount = Math.min(availableBalance, amountOf(selectedInvoice?.outstanding_amount));
  const valid = !!selectedInvoice && amountOf(amount) > 0 && amountOf(amount) <= maxAmount && !saving;

  const submit = async () => {
    if (!receipt || !selectedInvoice || !valid) return;
    setSaving(true);
    const toastId = toast.loading('Allocating customer balance to invoice...');
    try {
      const rawUser = localStorage.getItem('user');
      const user = rawUser ? JSON.parse(rawUser) : {};
      await api.post('/ar/manual-adjust', {
        client_id: Number(receipt.client_id),
        invoice_state_id: Number(selectedInvoice.invoice_state_id ?? selectedInvoice.id),
        amount: amountOf(amount),
        from_type: sourceType,
        source_receipt_id: Number(receipt.receipt_id),
        company_key: user?.company?.company_key ?? user?.company_key,
        created_by: user?.username || user?.email || user?.name || 'system',
        remarks: `Allocated from customer receipt ${receipt.receipt_no}`,
      });
      toast.success('Balance allocated to invoice. No new ledger entry was created.', { id: toastId });
      onSuccess();
      onClose();
    } catch (error: any) {
      toast.error(error?.response?.data?.message || 'Failed to allocate balance', { id: toastId });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={`Manage invoices — ${receipt?.receipt_no || ''}`}
      open={open}
      onCancel={onClose}
      onOk={submit}
      okText="Allocate to Invoice"
      okButtonProps={{ disabled: !valid, loading: saving }}
      confirmLoading={saving}
      destroyOnClose
    >
      <Space direction="vertical" size={12} className="w-full">
        <Text type="secondary">{receipt?.client_name}</Text>
        <Alert
          type="info"
          showIcon
          message="Available receipt balance"
          description={formatCurrency(availableBalance)}
        />
        <div>
          <Text strong>Source balance</Text>
          <Select
            className="w-full mt-1"
            value={sourceType}
            onChange={(value: SourceType) => setSourceType(value)}
            options={[
              { value: 'ON_ACCOUNT', label: 'On Account' },
              { value: 'ADVANCE', label: 'Advance' },
            ]}
            disabled
          />
        </div>
        <div>
          <Text strong>Invoice</Text>
          <Select
            showSearch
            optionFilterProp="label"
            className="w-full mt-1"
            placeholder="Select an outstanding invoice"
            value={invoiceId}
            onChange={(value) => { setInvoiceId(value); setAmount(null); }}
            loading={loading}
            options={invoices.map((item) => ({
              value: Number(item.invoice_state_id ?? item.id),
              label: `${item.sales_inv_no || item.invoice_no || 'Invoice'} — Outstanding ${formatCurrency(amountOf(item.outstanding_amount))}`,
            }))}
          />
        </div>
        <div>
          <Text strong>Amount to allocate</Text>
          <InputNumber
            className="w-full mt-1"
            min={0.01}
            max={maxAmount}
            precision={2}
            value={amount}
            onChange={setAmount}
            placeholder={`Maximum ${formatCurrency(maxAmount)}`}
            disabled={!selectedInvoice}
          />
          <Text type="secondary" className="text-xs">
            Maximum allocation: {formatCurrency(maxAmount)}
          </Text>
        </div>
        <Text type="secondary" className="text-xs">
          This allocation updates the invoice payment status and customer balance only. It does not create a receipt, voucher, journal entry, or General Ledger posting.
        </Text>
      </Space>
    </Modal>
  );
}
