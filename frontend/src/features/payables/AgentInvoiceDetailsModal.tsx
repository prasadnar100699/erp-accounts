// frontend/src/features/expenses/AgentInvoiceDetailsModal.tsx

import { useEffect, useState } from 'react';
import { X, Loader2, AlertCircle } from 'lucide-react';
import { getAgentInvoiceDetail, AgentInvoiceDetail } from '../../lib/agentInvoiceApi';

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatDate(val: string | null | undefined): string {
  if (!val) return '—';
  try {
    return new Date(val).toLocaleDateString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric',
    });
  } catch { return val; }
}

function formatAmount(val: string | number | null | undefined): string {
  const n = Number(val ?? 0);
  return isNaN(n) ? '—' : n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 pb-1.5 mb-3">
      {children}
    </h3>
  );
}

function KVRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex gap-2 py-1 border-b border-slate-50 last:border-0">
      <span className="w-44 flex-shrink-0 text-xs text-slate-500">{label}</span>
      <span className="text-xs font-medium text-slate-800 break-all">{value ?? '—'}</span>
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

  return (
    /* Backdrop */
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 overflow-y-auto px-4 py-8"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Panel */}
      <div className="relative w-full max-w-4xl bg-white rounded-lg shadow-2xl flex flex-col">

        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 flex-shrink-0">
          <div>
            <p className="text-xs text-slate-500 uppercase tracking-wide font-medium">Agent Invoice</p>
            <h2 className="text-base font-semibold text-slate-900 font-mono">{invoiceNo}</h2>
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
            <div className="space-y-6">

              {/* 1 ── Payment Waiting Details */}
              <div>
                <SectionTitle>Payment Waiting Details</SectionTitle>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
                  <div>
                    <KVRow label="Invoice Number"  value={pw?.invoice_number} />
                    <KVRow label="Invoice Date"    value={formatDate(pw?.invoice_date)} />
                    <KVRow label="Total Amount"    value={formatAmount(pw?.total_amount)} />
                    <KVRow label="Amount to Pay"   value={formatAmount(pw?.amount_need_to_pay)} />
                    <KVRow label="Partial Paid"    value={formatAmount(pw?.partial_paid_amount)} />
                  </div>
                  <div>
                    <KVRow label="Status"          value={pw?.status   ? <StatusBadge value={pw.status} />         : '—'} />
                    <KVRow label="Payment Status"  value={pw?.payment_status ? <StatusBadge value={pw.payment_status} /> : '—'} />
                    <KVRow label="Against Type"    value={pw?.against_type} />
                    <KVRow label="Order For"       value={pw?.order_for} />
                    <KVRow label="Remark"          value={pw?.remark} />
                  </div>
                </div>
              </div>

              {/* 2 ── Forwarding Agent Invoice */}
              {fai && (
                <div>
                  <SectionTitle>Forwarding Agent Invoice</SectionTitle>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
                    <div>
                      <KVRow label="Description"          value={fai.description} />
                      <KVRow label="Type"                 value={fai.type} />
                      <KVRow label="Payment Date"         value={formatDate(fai.payment_date)} />
                    </div>
                    <div>
                      <KVRow label="Shipment Details Key" value={fai.shipment_details_key} />
                      <KVRow label="Supplier Keys"        value={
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
                  <SectionTitle>Commercial Invoice</SectionTitle>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8">
                    <div>
                      <KVRow label="Invoice Number"   value={ci.commercial_invoice_number ?? ci.invoice_number} />
                      <KVRow label="Invoice Date"     value={formatDate(ci.invoice_date)} />
                      <KVRow label="Supplier Key"     value={ci.supplier_key} />
                      <KVRow label="Gross Amount"     value={formatAmount(ci.gross_amount ?? ci.total_amount)} />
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
                <SectionTitle>Commercial Invoice Items</SectionTitle>
                {items.length === 0 ? (
                  <p className="text-xs text-slate-400 py-3">No line items available.</p>
                ) : (
                  <div className="overflow-x-auto rounded-md border border-slate-200">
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
                              {formatAmount(item.unit_price)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                              {formatAmount(item.amount)}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums text-slate-700">
                              {item.tax_percent != null ? `${item.tax_percent}%` : '—'}
                            </td>
                            <td className="px-3 py-2 text-right tabular-nums font-semibold text-slate-900">
                              {formatAmount(item.net_amount)}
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