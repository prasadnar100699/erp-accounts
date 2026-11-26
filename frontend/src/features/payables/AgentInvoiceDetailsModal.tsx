// frontend/src/features/expenses/AgentInvoiceDetailsModal.tsx

import { useEffect, useState } from 'react';
import { X, Loader2, AlertCircle, Banknote, ArrowRightLeft, FileText, Package } from 'lucide-react';
import { getAgentInvoiceDetail, AgentInvoiceDetail } from '../../lib/agentInvoiceApi';
import { formatCurrency as formatCurrencyFromMaster } from '../../lib/currencyFormatting';

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(val: string | null | undefined): string {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleDateString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric',
    });
  } catch { return val; }
}

function formatAmount(val: string | number | null | undefined, currency?: string | null): string {
  if (val == null) return '—';
  return Number.isFinite(Number(val))
    ? formatCurrencyFromMaster(val, { currencyCode: currency })
    : '—';
}

function formatMoney(val: string | number | null | undefined, currency?: string | null): string {
  return formatAmount(val, currency);
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionHeader({
  icon: Icon,
  title,
}: {
  icon: React.ElementType;
  title: string;
}) {
  return (
    <div className="flex items-center gap-2 mb-4">
      <div className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-100 text-slate-500">
        <Icon size={13} />
      </div>
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
        {title}
      </h3>
      <div className="h-px flex-1 bg-slate-100" />
    </div>
  );
}

function KVRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2 py-1.5 border-b border-slate-50 last:border-0">
      <span className="w-40 flex-shrink-0 text-xs text-slate-500">{label}</span>
      <span className="text-xs font-medium text-slate-800 break-all">
        {value === '' || value === undefined || value === null ? '—' : value}
      </span>
    </div>
  );
}

function StatCard({
  label,
  value,
  sub,
  tone = 'default',
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: 'default' | 'warning' | 'positive';
}) {
  const toneClasses: Record<string, string> = {
    default: 'bg-slate-50 border-slate-200',
    warning: 'bg-red-50 border-red-200',
    positive: 'bg-emerald-50 border-emerald-200',
  };
  const valueTone: Record<string, string> = {
    default: 'text-slate-900',
    warning: 'text-red-700',
    positive: 'text-emerald-700',
  };
  return (
    <div className={`rounded-lg border px-3.5 py-2.5 ${toneClasses[tone]}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-1">
        {label}
      </p>
      <p className={`text-sm font-semibold font-mono ${valueTone[tone]}`}>{value}</p>
      {sub && <p className="text-[11px] text-slate-500 mt-0.5">{sub}</p>}
    </div>
  );
}

function StatusBadge({ value }: { value: string }) {
  const map: Record<string, string> = {
    PENDING:   'bg-amber-100 text-amber-800',
    APPROVED:  'bg-emerald-100 text-emerald-800',
    REJECTED:  'bg-red-100 text-red-700',
    CANCELLED: 'bg-slate-100 text-slate-600',
    UNPAID:    'bg-red-100 text-red-700',
    PARTIAL:   'bg-orange-100 text-orange-800',
    PAID:      'bg-emerald-100 text-emerald-800',
    MISSING:   'bg-red-100 text-red-700',
  };
  const cls = map[value] ?? 'bg-slate-100 text-slate-600';
  return (
    <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-medium ${cls}`}>
      {value}
    </span>
  );
}

// ── Props ─────────────────────────────────────────────────────────────────────

interface AgentInvoiceDetailsModalProps {
  paymentWaitingId: number;
  invoiceNo: string;
  onClose: () => void;
}

// ── Component ─────────────────────────────────────────────────────────────────

const AgentInvoiceDetailsModal: React.FC<AgentInvoiceDetailsModalProps> = ({
  paymentWaitingId,
  invoiceNo,
  onClose,
}) => {
  const [detail, setDetail]   = useState<AgentInvoiceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState<string | null>(null);

  // Fetch on mount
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

  // Lock body scroll
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  // Escape to close
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [onClose]);

  const pw  = detail?.payment_waiting;
  const fai = detail?.forwarding_agent_invoice;
  const ci  = detail?.commercial_invoice;
  const items = detail?.commercial_invoice_items ?? [];

  const isForeign = !!pw?.currency_code && !!pw?.local_currency && pw.currency_code !== pw.local_currency;

  const itemsTotal = items.reduce((sum: number, it: any) => sum + Number(it.net_amount ?? it.amount ?? 0), 0);

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto px-4 py-8"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Panel */}
      <div className="relative w-full max-w-4xl bg-white rounded-xl shadow-2xl flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 flex-shrink-0">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
              <Banknote size={17} />
            </div>
            <div>
              <p className="text-[11px] text-slate-500 uppercase tracking-wide font-medium">Agent Invoice</p>
              <h2 className="text-base font-semibold text-slate-900 font-mono leading-tight">{invoiceNo}</h2>
            </div>
            {pw?.status && <StatusBadge value={pw.status} />}
            {pw?.payment_status && <StatusBadge value={pw.payment_status} />}
          </div>
          <button
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 transition focus:outline-none focus:ring-2 focus:ring-blue-500"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="px-6 py-5 overflow-y-auto max-h-[75vh]">

          {/* Loading */}
          {loading && (
            <div className="flex items-center justify-center py-16 text-slate-500">
              <Loader2 size={28} className="animate-spin mr-3 text-blue-500" />
              <span className="text-sm">Loading details…</span>
            </div>
          )}

          {/* Error */}
          {error && !loading && (
            <div className="flex items-center gap-3 rounded-md bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
              <AlertCircle size={16} className="flex-shrink-0" />
              {error}
            </div>
          )}

          {/* Content */}
          {detail && !loading && (
            <div className="space-y-7">

              {/* ── Summary strip: amount / currency / fx / local ─────────── */}
              <div className={`grid gap-3 ${isForeign ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3'}`}>
                <StatCard
                  label="Invoice Amount"
                  value={formatMoney(pw?.total_amount, pw?.currency_code)}
                />
                {isForeign && (
                  <StatCard
                    label="Exchange Rate"
                    value={
                      pw?.fx_rate_missing
                        ? <StatusBadge value="MISSING" />
                        : pw?.invoice_fx_rate != null
                          ? `1 ${pw.currency_code} = ${pw.invoice_fx_rate} ${pw.local_currency}`
                          : '—'
                    }
                    tone={pw?.fx_rate_missing ? 'warning' : 'default'}
                  />
                )}
                <StatCard
                  label={isForeign ? `Local Value (${pw?.local_currency ?? ''})` : 'Local Currency'}
                  value={isForeign ? formatMoney(pw?.total_amount_local, pw?.local_currency) : (pw?.local_currency ?? '—')}
                />
                <StatCard
                  label="Outstanding"
                  value={formatMoney(pw?.amount_need_to_pay, pw?.currency_code)}
                  sub={isForeign ? formatMoney(pw?.amount_need_to_pay_local, pw?.local_currency) : undefined}
                  tone={Number(pw?.amount_need_to_pay ?? 0) > 0 ? 'warning' : 'positive'}
                />
              </div>

              {pw?.fx_rate_missing && (
                <div className="flex items-center gap-2 rounded-md bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                  <AlertCircle size={14} className="flex-shrink-0" />
                  Exchange rate is missing for {pw?.currency_code} on {formatDate(pw?.invoice_date)}. Add a Daily FX Rate before posting payment.
                </div>
              )}

              {/* 1 ── Payment Waiting Details */}
              <div>
                <SectionHeader icon={ArrowRightLeft} title="Payment Waiting Details" />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 rounded-lg border border-slate-100 p-4">
                  <div>
                    <KVRow label="Invoice Number"  value={pw?.invoice_number} />
                    <KVRow label="Invoice Date"    value={formatDate(pw?.invoice_date)} />
                    <KVRow label="Currency"        value={pw?.currency_code} />
                    <KVRow label="Total Amount"    value={formatAmount(pw?.total_amount, pw?.currency_code)} />
                    <KVRow label="Amount to Pay"   value={formatAmount(pw?.amount_need_to_pay, pw?.currency_code)} />
                    <KVRow label="Partial Paid"    value={formatAmount(pw?.partial_paid_amount, pw?.currency_code)} />
                  </div>
                  <div>
                    <KVRow label="Status"          value={pw?.status   ? <StatusBadge value={pw.status} />         : '—'} />
                    <KVRow label="Payment Status"  value={pw?.payment_status ? <StatusBadge value={pw.payment_status} /> : '—'} />
                    <KVRow label="Against Type"    value={pw?.against_type} />
                    <KVRow label="Order For"       value={pw?.order_for} />
                    <KVRow label="Bank"            value={pw?.bank_name} />
                    <KVRow label="Remark"          value={pw?.remark} />
                  </div>
                </div>
              </div>

              {/* 2 ── Forwarding Agent Invoice */}
              {fai && (
                <div>
                  <SectionHeader icon={FileText} title="Forwarding Agent Invoice" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 rounded-lg border border-slate-100 p-4">
                    <div>
                      <KVRow label="Agent Name"            value={fai.agent_name} />
                      <KVRow label="Description"           value={fai.description} />
                      <KVRow label="Type"                  value={fai.type} />
                      <KVRow label="Payment Date"          value={formatDate(fai.payment_date)} />
                    </div>
                    <div>
                      <KVRow label="Transaction Type"      value={fai.transaction_type} />
                      <KVRow label="Currency"              value={fai.currency_code} />
                      <KVRow label="Shipment Details Key"  value={fai.shipment_details_key} />
                      <KVRow label="Supplier Keys"         value={
                        Array.isArray(fai.supplier_keys)
                          ? fai.supplier_keys.join(', ') || '—'
                          : fai.supplier_keys
                      } />
                    </div>
                  </div>
                </div>
              )}

              {/* 3 ── Commercial Invoice */}
              {ci && (
                <div>
                  <SectionHeader icon={Package} title="Commercial Invoice" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 rounded-lg border border-slate-100 p-4">
                    <div>
                      <KVRow label="Invoice Number"   value={ci.commercial_invoice_number ?? ci.invoice_number} />
                      <KVRow label="Invoice Date"     value={formatDate(ci.invoice_date)} />
                      <KVRow label="Supplier Key"     value={ci.supplier_key} />
                      <KVRow label="Gross Amount"     value={formatAmount(ci.gross_amount ?? ci.total_amount, pw?.currency_code)} />
                      <KVRow label="Shipment Status"  value={ci.shipment_status} />
                    </div>
                    <div>
                      <KVRow label="Cartons"  value={ci.cartons ?? '—'} />
                      <KVRow label="Pallets"  value={ci.pallets  ?? '—'} />
                      <KVRow label="Weight"   value={ci.weight   ? `${ci.weight} kg` : '—'} />
                      <KVRow label="Volume"   value={ci.volume   ? `${ci.volume} m³` : '—'} />
                    </div>
                  </div>
                </div>
              )}

              {/* 4 ── Commercial Invoice Items */}
              <div>
                <SectionHeader icon={Package} title="Commercial Invoice Items" />
                {items.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-200 py-8 text-center">
                    <p className="text-xs text-slate-400">No line items available.</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-slate-200">
                    <table className="min-w-full divide-y divide-slate-200 text-xs">
                      <thead className="bg-slate-50">
                        <tr>
                          {['Product Key','Qty','Unit Price','Amount','Tax %','Net Amount','Expiry Date','Mfg Date'].map((h) => (
                            <th
                              key={h}
                              className="whitespace-nowrap px-3 py-2.5 text-left font-semibold uppercase tracking-wide text-slate-500"
                            >
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {items.map((item: any, idx: number) => (
                          <tr key={idx} className="hover:bg-slate-50/70 transition">
                            <td className="whitespace-nowrap px-3 py-2 font-medium text-slate-800 font-mono">
                              {item.product_key ?? item.product_id ?? '—'}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                              {item.qty ?? item.quantity ?? '—'}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                              {formatAmount(item.unit_price, pw?.currency_code)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                              {formatAmount(item.amount, pw?.currency_code)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                              {item.tax_percent != null ? `${item.tax_percent}%` : '—'}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900">
                              {formatAmount(item.net_amount, pw?.currency_code)}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {formatDate(item.expiry_date)}
                            </td>
                            <td className="px-3 py-2 text-slate-600">
                              {formatDate(item.manufacture_date)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-slate-50 border-t border-slate-200">
                          <td colSpan={5} className="px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                            Total
                          </td>
                          <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900">
                            {formatAmount(itemsTotal, pw?.currency_code)}
                          </td>
                          <td colSpan={2} />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                )}
              </div>

            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end border-t border-slate-200 px-6 py-3 flex-shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-slate-100 rounded-md hover:bg-slate-200 transition focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            Close
          </button>
        </div>

      </div>
    </div>
  );
};

export default AgentInvoiceDetailsModal;