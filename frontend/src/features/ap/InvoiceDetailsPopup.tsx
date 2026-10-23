// frontend/src/features/ap/InvoiceDetailsPopup.tsx
import { useEffect, useState } from 'react';
import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import api from '@/lib/api';

interface InvoiceDetailsPopupProps {
  showPopup: boolean;
  setShowPopup: (show: boolean) => void;
  popupLoading: boolean;
  popupError: string | null;
  popupData: any;
  slipDownloadDateTime?: string | null;
}

// Standard grouping (1,234,567.89)
const fmt = (n: number | null | undefined, d = 2) =>
  (n ?? 0).toLocaleString('en-US', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });

// 'YYYY-MM-DD' -> 'DD/MM/YYYY' (no timezone shift)
const fmtYmd = (value: string | null | undefined): string => {
  if (!value) return '—';
  const ymd = String(value).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return '—';
  return ymd.split('-').reverse().join('/');
};

export default function InvoiceDetailsPopup({
  showPopup,
  setShowPopup,
  popupLoading,
  popupError,
  popupData,
  slipDownloadDateTime,
}: InvoiceDetailsPopupProps) {
  const [bankDetails, setBankDetails] = useState<any>(null);
  const [bankDetailsLoading, setBankDetailsLoading] = useState(false);

  const [documents, setDocuments] = useState<any[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);

  // Escape to close
  useEffect(() => {
    if (!showPopup) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowPopup(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showPopup, setShowPopup]);

  const formatDate = (dateString: string | null | undefined): string => {
    if (!dateString) return 'N/A';
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return 'N/A';
    return date.toLocaleDateString('en-GB');
  };

  // Documents (soft-fail)
  useEffect(() => {
    if (!popupData?.invoice?.id && !popupData?.invoice?.invoice_number) {
      setDocuments([]);
      return;
    }
    const key = popupData.invoice.id || popupData.invoice.invoice_number;
    setDocumentsLoading(true);
    api
      .get(`/documents?transaction_key=${key}`)
      .then((res) => setDocuments(Array.isArray(res.data) ? res.data : res.data?.data || []))
      .catch(() => setDocuments([]))
      .finally(() => setDocumentsLoading(false));
  }, [popupData?.invoice?.id, popupData?.invoice?.invoice_number]);

  // Bank details (prefer payment data, soft-fail otherwise)
  useEffect(() => {
    if (!popupData) {
      setBankDetails(null);
      return;
    }
    if (popupData.payment?.bank_name || popupData.invoice?.bank_name) {
      setBankDetails({
        bank_name: popupData.payment?.bank_name || popupData.invoice?.bank_name,
        ledger_name: popupData.payment?.ledger_name,
        ledger_code: popupData.payment?.ledger_code,
        from_payment: true,
      });
      setBankDetailsLoading(false);
      return;
    }
    if (!popupData?.invoice?.invoice_number) {
      setBankDetails(null);
      return;
    }
    setBankDetailsLoading(true);
    api
      .get(`/ap/invoices/${encodeURIComponent(popupData.invoice.invoice_number)}/banks`)
      .then((res) => setBankDetails(res.data?.company_bank_details ?? null))
      .catch(() => setBankDetails(null))
      .finally(() => setBankDetailsLoading(false));
  }, [popupData]);

  if (!showPopup) return null;

  const currency = popupData?.amounts?.currency || '—';
  const localCcy = popupData?.amounts?.local_currency || 'BIF';
  const fxRate = popupData?.amounts?.exchange_rate;
  const foreignAmt = Number(
    popupData?.amounts?.foreign_amount ?? popupData?.amounts?.total_amount ?? 0,
  );
  const localAmt =
    popupData?.amounts?.local_amount != null
      ? Number(popupData.amounts.local_amount)
      : fxRate != null
        ? Math.round(foreignAmt * Number(fxRate) * 100) / 100
        : null;

  const paymentStatus = popupData?.invoice?.payment_status || 'N/A';
  const statusColor =
    paymentStatus.toLowerCase().includes('paid')
      ? 'bg-emerald-100 text-emerald-800'
      : paymentStatus.toLowerCase().includes('pending')
        ? 'bg-amber-100 text-amber-800'
        : 'bg-slate-100 text-slate-700';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-3"
      onClick={() => setShowPopup(false)}
    >
      <div
        className="bg-white rounded-xl shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-label="Invoice details"
        onClick={(e) => e.stopPropagation()}
      >
        {/* ── Header ─────────────────────────────────────────────── */}
        <div className="relative bg-slate-50 border-b border-slate-200 px-5 py-3.5">
          <button
            className="absolute top-3 right-3 w-7 h-7 flex items-center justify-center rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-200 transition-colors"
            onClick={() => setShowPopup(false)}
            aria-label="Close"
          >
            ×
          </button>

          {popupLoading || popupError || !popupData ? null : (
            <>
              <div className="flex items-start gap-3 pr-8">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h2 className="text-lg font-bold text-slate-900 tracking-tight">
                      {popupData.invoice?.invoice_number || 'N/A'}
                    </h2>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold ${statusColor}`}
                    >
                      {paymentStatus}
                    </span>
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>Date: {formatDate(popupData.invoice?.invoice_date)}</span>
                    {popupData.payment?.voucher_number && (
                      <span>
                        Voucher:{' '}
                        <span className="font-mono font-medium text-slate-700">
                          {popupData.payment.voucher_number}
                        </span>
                      </span>
                    )}
                    {slipDownloadDateTime && (
                      <span className="text-emerald-600">
                        Slip: {new Date(slipDownloadDateTime).toLocaleString('en-GB')}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Meta row */}
              <div className="mt-2.5 flex flex-wrap gap-x-5 gap-y-1 text-[11px]">
                {[
                  ['Against', popupData.invoice?.against_type],
                  ['Order For', popupData.invoice?.order_for],
                  ['License', popupData.invoice?.license_number],
                  ['Terms', popupData.invoice?.payment_terms],
                  ['Remark', popupData.invoice?.remark],
                ].map(([label, val]) => (
                  <div key={label as string} className="flex items-baseline gap-1">
                    <span className="text-slate-400">{label}:</span>
                    <span className="font-medium text-slate-700">{val || '—'}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* ── Body ───────────────────────────────────────────────── */}
        <div className="flex-1 overflow-y-auto">
          {popupLoading ? (
            <div className="flex items-center justify-center py-20">
              <LoadingSpinner size="large" />
            </div>
          ) : popupError ? (
            <div className="text-center text-red-600 py-16 px-6">
              <p className="font-semibold text-sm">{popupError}</p>
            </div>
          ) : popupData ? (
            <div className="divide-y divide-slate-100">
              {/* Documents – compact list */}
              <section className="px-5 py-3">
                <div className="flex items-center justify-between mb-1.5">
                  <h3 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Documents
                  </h3>
                  {documentsLoading && (
                    <span className="text-[10px] text-slate-400">Loading…</span>
                  )}
                </div>
                {!documentsLoading && documents.length === 0 ? (
                  <p className="text-xs text-slate-400 italic">No documents</p>
                ) : (
                  <ul className="space-y-1">
                    {documents.map((doc, idx) => (
                      <li
                        key={doc.document_key || idx}
                        className="flex items-center justify-between gap-3 text-xs py-1"
                      >
                        <div className="min-w-0 flex-1">
                          <span className="font-medium text-slate-800 truncate block">
                            {doc.document_name || 'Untitled'}
                          </span>
                          <span className="text-[10px] text-slate-400">
                            {[doc.category_desc || doc.doc_category_key, doc.doc_desc || doc.doc_type_key]
                              .filter(Boolean)
                              .join(' · ') || '—'}
                          </span>
                        </div>
                        {doc.download_url ? (
                          <a
                            href={doc.download_url}
                            download={doc.document_name || 'document'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="shrink-0 text-[11px] font-medium text-emerald-600 hover:text-emerald-700 hover:underline"
                          >
                            Download
                          </a>
                        ) : (
                          <span className="text-[11px] text-slate-300">—</span>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* 3-column summary */}
              <section className="px-5 py-3.5 grid grid-cols-3 gap-3">
                {/* Supplier */}
                {popupData.supplier && (
                  <div className="rounded-lg border border-slate-200 bg-white p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                      Supplier
                    </div>
                    <div className="text-sm font-semibold text-slate-900 truncate leading-tight">
                      {popupData.supplier.name || 'N/A'}
                    </div>
                    <div className="mt-1.5 space-y-1 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Code</span>
                        <span className="font-mono text-slate-700 truncate">
                          {popupData.supplier.code || '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Tax #</span>
                        <span className="font-medium text-slate-700 truncate">
                          {popupData.supplier.tax_number || '—'}
                        </span>
                      </div>
                      <div className="flex justify-between gap-2">
                        <span className="text-slate-400">Credit</span>
                        <span className="font-medium text-slate-700">
                          {popupData.supplier.credit_days ?? '—'}d
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {/* Amount */}
                <div className="rounded-lg border border-blue-200 bg-blue-50/40 p-3 ring-1 ring-blue-100">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Amount
                  </div>
                  <div className="text-base font-bold text-slate-900 font-mono leading-none">
                    {currency} {fmt(foreignAmt)}
                  </div>
                  <div className="mt-2 space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-slate-500">FX Rate</span>
                      <span className="font-mono font-semibold text-blue-700">
                        {fxRate != null ? fmt(Number(fxRate), 4) : '—'}
                      </span>
                    </div>
                    {popupData.amounts?.fx_rate_date && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Rate date</span>
                        <span className="font-mono text-slate-600">
                          {fmtYmd(popupData.amounts.fx_rate_date)}
                          {popupData.amounts.fx_rate_source === 'EARLIER' ? ' *' : ''}
                        </span>
                      </div>
                    )}
                    {popupData.amounts?.invoice_fx_rate != null && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">Inv. FX</span>
                        <span className="font-mono text-slate-600">
                          {fmt(Number(popupData.amounts.invoice_fx_rate), 4)}
                        </span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-500">Tax</span>
                      <span className="font-medium">{fmt(popupData.amounts?.tax_amount)}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Other</span>
                      <span className="font-medium">{fmt(popupData.amounts?.other_charges)}</span>
                    </div>
                  </div>
                  <div className="mt-2.5 pt-2 border-t border-blue-200/60 flex justify-between items-baseline">
                    <span className="text-[10px] font-semibold text-slate-600 uppercase">
                      Local ({localCcy})
                    </span>
                    <span className="text-sm font-bold font-mono text-emerald-700">
                      {localAmt != null ? fmt(localAmt) : '—'}
                    </span>
                  </div>
                </div>

                {/* Bank / Payment */}
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 mb-2">
                    Bank / Payment
                  </div>
                  {bankDetailsLoading ? (
                    <div className="text-xs text-slate-400 py-4 text-center">Loading…</div>
                  ) : (
                    <div className="space-y-1.5 text-[11px]">
                      <div>
                        <span className="text-slate-400 block">Bank</span>
                        <span className="font-semibold text-blue-700">
                          {bankDetails?.bank_name ||
                            popupData.payment?.bank_name ||
                            popupData.invoice?.bank_name ||
                            'N/A'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Mode</span>
                        <span className="font-medium text-slate-800">
                          {popupData.payment?.payment_mode || 'N/A'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block">Ledger</span>
                        <span className="text-slate-800 truncate">
                          {popupData.payment?.ledger_name
                            ? `${popupData.payment.ledger_name}${
                                popupData.payment.ledger_code
                                  ? ` (${popupData.payment.ledger_code})`
                                  : ''
                              }`
                            : bankDetails?.ledger_name || 'N/A'}
                        </span>
                      </div>
                      {bankDetails?.account_no && (
                        <div>
                          <span className="text-slate-400 block">A/c No</span>
                          <span className="font-mono text-slate-800">{bankDetails.account_no}</span>
                        </div>
                      )}
                      {(bankDetails?.swift_code || bankDetails?.iban_code) && (
                        <div className="flex gap-3 pt-0.5">
                          {bankDetails.swift_code && (
                            <div>
                              <span className="text-slate-400 block">SWIFT</span>
                              <span className="font-mono text-[10px]">{bankDetails.swift_code}</span>
                            </div>
                          )}
                          {bankDetails.iban_code && (
                            <div>
                              <span className="text-slate-400 block">IBAN</span>
                              <span className="font-mono text-[10px]">{bankDetails.iban_code}</span>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>
            </div>
          ) : null}
        </div>

        {/* ── Sticky footer totals ───────────────────────────────── */}
        {!popupLoading && !popupError && popupData && (
          <div className="border-t border-slate-200 bg-slate-50 px-5 py-2.5 flex flex-wrap items-center justify-end gap-x-6 gap-y-1 text-xs">
            <div className="flex items-baseline gap-1.5">
              <span className="text-slate-500">Foreign</span>
              <span className="font-mono font-semibold text-slate-900">
                {currency} {fmt(foreignAmt)}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span className="text-slate-500">FX</span>
              <span className="font-mono font-semibold text-blue-700">
                {fxRate != null ? fmt(Number(fxRate), 4) : '—'}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5 pl-4 border-l border-slate-300">
              <span className="text-slate-600 font-medium">Local</span>
              <span className="font-mono text-base font-bold text-emerald-600">
                {localAmt != null ? `${localCcy} ${fmt(localAmt)}` : '—'}
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}