// frontend/src/features/expenses/AgentInvoiceDetailsModal.tsx

import React, { useEffect, useState } from 'react';
import { Modal, Spin, Alert, Tag, Table, Typography, Button } from 'antd';
import { getAgentInvoiceDetail, AgentInvoiceDetail } from '../../lib/agentInvoiceApi';
import { formatCurrency } from '../../lib/currencyFormatting';
import { formatDate } from '../../lib/dateFormat';

const { Text } = Typography;

const amountText = (val: any, currencyCode?: string | null) =>
  val == null || !Number.isFinite(Number(val)) ? '—' : formatCurrency(val, { currencyCode });

const STATUS_COLORS: Record<string, string> = {
  PAID: 'green',
  APPROVED: 'green',
  ACCOUNTED: 'blue',
  PAYMENT_CREATED: 'cyan',
  BANK_SLIP_GENERATED: 'purple',
  BANK_REJECTED: 'red',
  REJECTED: 'red',
  CANCELLED: 'default',
};

const statusTag = (value?: string | null) =>
  value ? (
    <Tag color={STATUS_COLORS[value] ?? 'orange'} style={{ fontSize: 11, fontWeight: 500 }}>
      {value.replace(/_/g, ' ')}
    </Tag>
  ) : null;

type Row = [string, React.ReactNode];

const Section: React.FC<{ title: string; rows: Row[] }> = ({ title, rows }) => (
  <section className="mb-4">
    <h3 className="text-sm font-semibold text-slate-900 mb-2">{title}</h3>
    <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm m-0 rounded-lg border border-slate-200 px-4 py-3">
      {rows.map(([label, value]) => (
        <div key={label} className="grid grid-cols-5 gap-2">
          <dt className="col-span-2 text-slate-500">{label}</dt>
          <dd className="col-span-3 m-0 break-words text-slate-900">
            {value === '' || value == null ? '—' : value}
          </dd>
        </div>
      ))}
    </dl>
  </section>
);

const Stat: React.FC<{ label: string; value: React.ReactNode; className?: string }> = ({
  label, value, className = 'text-slate-900',
}) => (
  <div>
    <div className="text-xs text-slate-500">{label}</div>
    <div className={`text-lg font-semibold ${className}`}>{value}</div>
  </div>
);

interface Props {
  paymentWaitingId: number;
  invoiceNo: string;
  onClose: () => void;
}

const AgentInvoiceDetailsModal: React.FC<Props> = ({ paymentWaitingId, invoiceNo, onClose }) => {
  const [detail, setDetail] = useState<AgentInvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    getAgentInvoiceDetail(paymentWaitingId)
      .then((data) => { if (!cancelled) setDetail(data); })
      .catch(() => { if (!cancelled) setError('Failed to load invoice details. Please try again.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [paymentWaitingId]);

  const pw: any = detail?.payment_waiting;
  const fai: any = detail?.forwarding_agent_invoice;
  const ci: any = detail?.commercial_invoice;
  const items: any[] = (detail?.commercial_invoice_items ?? []).map((it: any, i: number) => ({ ...it, _key: i }));

  const cur = pw?.currency_code;
  const isForeign = !!cur && !!pw?.local_currency && cur !== pw.local_currency;
  const outstanding = Number(pw?.amount_need_to_pay ?? 0);
  const itemsTotal = items.reduce((sum, it) => sum + Number(it.net_amount ?? it.amount ?? 0), 0);

  const money = (title: string, key: string) => ({
    title, dataIndex: key, width: 130, align: 'right' as const,
    render: (v: any) => amountText(v, cur),
  });

  const columns = [
    { title: 'Product', key: 'product', width: 130, render: (_: any, it: any) => it.product_key ?? it.product_id ?? '—' },
    { title: 'Qty', key: 'qty', width: 70, align: 'right' as const, render: (_: any, it: any) => it.qty ?? it.quantity ?? '—' },
    money('Unit price', 'unit_price'),
    money('Amount', 'amount'),
    { title: 'Tax', dataIndex: 'tax_percent', width: 70, align: 'right' as const, render: (v: any) => (v != null ? `${v}%` : '—') },
    money('Net amount', 'net_amount'),
    { title: 'Expiry', dataIndex: 'expiry_date', width: 105, render: (v: any) => formatDate(v) },
    { title: 'Mfg date', dataIndex: 'manufacture_date', width: 105, render: (v: any) => formatDate(v) },
  ];

  return (
    <Modal
      title={
        <div>
          <div>Agent invoice details</div>
          <Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
            {[invoiceNo, fai?.agent_name].filter(Boolean).join(' · ')}
          </Text>{' '}
          {statusTag(pw?.status)}
          {statusTag(pw?.payment_status)}
        </div>
      }
      open
      onCancel={onClose}
      footer={<Button onClick={onClose}>Close</Button>}
      width={900}
      styles={{ body: { maxHeight: '72vh', overflowY: 'auto' } }}
      centered
    >
      <Spin spinning={loading}>
        <div style={{ minHeight: 160 }}>
          {error && <Alert type="error" showIcon message={error} />}

          {detail && !loading && (
            <>
              <div className="flex flex-wrap justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-4 py-3 mb-4">
                <Stat label="Invoice amount" value={amountText(pw?.total_amount, cur)} />
                {isForeign && (
                  <Stat
                    label="Exchange rate"
                    value={
                      pw.fx_rate_missing ? <Tag color="red">Missing</Tag>
                        : pw.invoice_fx_rate != null ? `1 ${cur} = ${pw.invoice_fx_rate} ${pw.local_currency}` : '—'
                    }
                  />
                )}
                {isForeign && (
                  <Stat label={`In ${pw.local_currency}`} value={amountText(pw.total_amount_local, pw.local_currency)} />
                )}
                <Stat
                  label="Outstanding"
                  className={outstanding > 0 ? 'text-orange-600' : 'text-emerald-700'}
                  value={
                    <>
                      {amountText(pw?.amount_need_to_pay, cur)}
                      {isForeign && (
                        <div className="text-xs font-normal text-slate-500">
                          {amountText(pw.amount_need_to_pay_local, pw.local_currency)}
                        </div>
                      )}
                    </>
                  }
                />
              </div>

              {pw?.fx_rate_missing && (
                <Alert type="error" showIcon className="mb-4"
                  message={`No ${cur} exchange rate for ${formatDate(pw.invoice_date)}`}
                  description="Add it in Daily FX Rates before posting payment." />
              )}

              <Section title="Payment details" rows={[
                ['Invoice number', pw?.invoice_number],
                ['Invoice date', formatDate(pw?.invoice_date)],
                ['Currency', cur],
                ['Partial paid', amountText(pw?.partial_paid_amount, cur)],
                ['Against type', pw?.against_type],
                ['Order for', pw?.order_for],
                ['Bank', pw?.bank_name],
                ['Remark', pw?.remark],
              ]} />

              {fai && (
                <Section title="Forwarding agent invoice" rows={[
                  ['Agent name', fai.agent_name],
                  ['Description', fai.description],
                  ['Type', fai.type],
                  ['Payment date', formatDate(fai.payment_date)],
                  ['Transaction type', fai.transaction_type],
                  ['Currency', fai.currency_code],
                  ['Shipment details key', fai.shipment_details_key],
                  ['Supplier keys', Array.isArray(fai.supplier_keys) ? fai.supplier_keys.join(', ') : fai.supplier_keys],
                ]} />
              )}

              {ci && (
                <Section title="Commercial invoice" rows={[
                  ['Invoice number', ci.commercial_invoice_number ?? ci.invoice_number],
                  ['Invoice date', formatDate(ci.invoice_date)],
                  ['Supplier key', ci.supplier_key],
                  ['Gross amount', amountText(ci.gross_amount ?? ci.total_amount, cur)],
                  ['Shipment status', ci.shipment_status],
                  ['Cartons', ci.cartons],
                  ['Pallets', ci.pallets],
                  ['Weight', ci.weight ? `${ci.weight} kg` : null],
                  ['Volume', ci.volume ? `${ci.volume} m³` : null],
                ]} />
              )}

              <h3 className="text-sm font-semibold text-slate-900 mb-2">Line items</h3>
              <Table
                size="small"
                rowKey="_key"
                columns={columns}
                dataSource={items}
                pagination={false}
                scroll={{ x: 870 }}
                locale={{ emptyText: 'No line items available.' }}
                footer={items.length ? () => (
                  <div className="text-right">
                    <Text type="secondary">Total: </Text>
                    <Text strong>{amountText(itemsTotal, cur)}</Text>
                  </div>
                ) : undefined}
              />
            </>
          )}
        </div>
      </Spin>
    </Modal>
  );
};

export default AgentInvoiceDetailsModal;