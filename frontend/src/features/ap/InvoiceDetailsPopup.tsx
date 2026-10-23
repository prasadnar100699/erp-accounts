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

const fmt = (n: number | null | undefined, d = 2) =>
  (n ?? 0).toLocaleString('en-IN', {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });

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
  const [bankDetailsError, setBankDetailsError] = useState<string | null>(null);

  const [documents, setDocuments] = useState<any[]>([]);
  const [documentsLoading, setDocumentsLoading] = useState(false);
  const [documentsError, setDocumentsError] = useState<string | null>(null);

  useEffect(() => {
    if (!showPopup) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowPopup(false);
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

  // Documents (optional — ignore if endpoint missing)
  useEffect(() => {
    if (!popupData?.invoice?.id && !popupData?.invoice?.invoice_number) {
      setDocuments([]);
      return;
    }
    const key = popupData.invoice.id || popupData.invoice.invoice_number;
    setDocumentsLoading(true);
    setDocumentsError(null);
    api
      .get(`/documents?transaction_key=${key}`)
      .then((res) => setDocuments(Array.isArray(res.data) ? res.data : res.data?.data || []))
      .catch(() => {
        setDocuments([]);
        setDocumentsError(null); // soft-fail: no documents is fine
      })
      .finally(() => setDocumentsLoading(false));
  }, [popupData?.invoice?.id, popupData?.invoice?.invoice_number]);

  // Bank details — prefer data already on popup (from payment details API).
  // Only call extra endpoint if we have invoice_number and no payment bank.
  useEffect(() => {
    if (!popupData) {
      setBankDetails(null);
      return;
    }

    // Already have bank from payment details response
    if (popupData.payment?.bank_name || popupData.invoice?.bank_name) {
      setBankDetails({
        bank_name: popupData.payment?.bank_name || popupData.invoice?.bank_name,
        ledger_name: popupData.payment?.ledger_name,
        ledger_code: popupData.payment?.ledger_code,
        account_no: null,
        account_holder_name: null,
        ifsc: null,
        address: null,
        iban_code: null,
        swift_code: null,
        from_payment: true,
      });
      setBankDetailsError(null);
      setBankDetailsLoading(false);
      return;
    }

    if (!popupData?.invoice?.invoice_number) {
      setBankDetails(null);
      return;
    }

    setBankDetailsLoading(true);
    setBankDetailsError(null);
    api
      .get(`/ap/invoices/${encodeURIComponent(popupData.invoice.invoice_number)}/banks`)
      .then((res) => {
        setBankDetails(
          res.data?.company_bank_details ? res.data.company_bank_details : null,
        );
      })
      .catch(() => {
        // Soft-fail — show N/A instead of red error when endpoint missing
        setBankDetails(null);
        setBankDetailsError(null);
      })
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40"
      onClick={() => setShowPopup(false)}
    >
      <div
        className="bg-white rounded-lg shadow-2xl w-full max-w-4xl max-h-[90vh] relative flex flex-col"
        style={{ boxSizing: 'border-box' }}
        role="dialog"
        aria-modal="true"
        aria-label="Invoice details"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          className="absolute top-3 right-4 z-30 text-gray-400 hover:text-gray-700 text-2xl font-bold"
          onClick={() => setShowPopup(false)}
          aria-label="Close invoice details"
          title="Close"
        >
          ×
        </button>
        {!popupLoading && !popupError && popupData && (
          <div className="sticky top-0 bg-white z-20 border-b border-slate-200 px-6 py-4 flex justify-between items-start">
            <div>
              <div className="text-2xl font-bold text-slate-800">
                Invoice {popupData.invoice?.invoice_number || 'N/A'}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Date: {formatDate(popupData.invoice?.invoice_date)}
                {popupData.payment?.voucher_number && (
                  <>
                    {' · '}
                    Voucher:{' '}
                    <span className="font-mono font-semibold text-slate-700">
                      {popupData.payment.voucher_number}
                    </span>
                  </>
                )}
                {slipDownloadDateTime && (
                  <>
                    <br />
                    <span className="text-green-700">
                      Slip Downloaded:{' '}
                      {new Date(slipDownloadDateTime).toLocaleString('en-GB')}
                    </span>
                  </>
                )}
              </div>

              <div className="mt-2 flex flex-col gap-y-1 text-xs">
                <div className="flex flex-wrap gap-x-8 gap-y-1 items-center">
                  <span className="text-slate-500">Against Type:</span>
                  <span className="font-bold text-slate-800 mr-6">
                    {popupData.invoice?.against_type || 'N/A'}
                  </span>
                  <span className="text-slate-500">Order For:</span>
                  <span className="font-bold text-slate-800 mr-6">
                    {popupData.invoice?.order_for || 'N/A'}
                  </span>
                  <span className="text-slate-500">License Number:</span>
                  <span className="font-bold text-slate-800 mr-6">
                    {popupData.invoice?.license_number || 'N/A'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-8 gap-y-1 items-center">
                  <span className="text-slate-500">Payment Terms:</span>
                  <span className="font-bold text-slate-800 mr-6">
                    {popupData.invoice?.payment_terms || 'N/A'}
                  </span>
                  <span className="text-slate-500">Payment Status:</span>
                  <span className="font-bold text-blue-700 mr-6">
                    {popupData.invoice?.payment_status || 'N/A'}
                  </span>
                  <span className="text-slate-500">Remark:</span>
                  <span className="font-bold text-slate-800">
                    {popupData.invoice?.remark || 'N/A'}
                  </span>
                </div>
              </div>
            </div>

          </div>
        )}

        <div className="flex-1 overflow-y-auto">
          {popupLoading ? (
            <div className="text-center py-16">
              <LoadingSpinner size="large" />
            </div>
          ) : popupError ? (
            <div className="text-center text-red-600 py-16 px-6">
              <p className="font-semibold">{popupError}</p>
            </div>
          ) : popupData ? (
            <div>
              {/* DOCUMENTS */}
              <div className="px-6 py-4">
                <h3 className="text-sm font-bold text-slate-700 mb-2">Documents</h3>
                {documentsLoading ? (
                  <div className="text-xs text-slate-500">Loading documents...</div>
                ) : documentsError ? (
                  <div className="text-xs text-red-600">{documentsError}</div>
                ) : documents.length === 0 ? (
                  <div className="text-xs text-slate-400">
                    No documents found for this invoice.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs border border-slate-200 rounded-lg">
                      <thead className="bg-slate-100 border-b border-slate-200">
                        <tr className="text-left text-slate-700 font-bold">
                          <th className="px-3 py-2">Name</th>
                          <th className="px-3 py-2">Category</th>
                          <th className="px-3 py-2">Type</th>
                          <th className="px-3 py-2">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {documents.map((doc, idx) => (
                          <tr key={doc.document_key || idx}>
                            <td className="px-3 py-2 font-semibold text-slate-900">
                              {doc.document_name || 'N/A'}
                            </td>
                            <td className="px-3 py-2">
                              {doc.category_desc || doc.doc_category_key || 'N/A'}
                            </td>
                            <td className="px-3 py-2">
                              {doc.doc_desc || doc.doc_type_key || 'N/A'}
                            </td>
                            <td className="px-3 py-2">
                              {doc.download_url ? (
                                <a
                                  href={doc.download_url}
                                  download={doc.document_name || 'document'}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-green-600 hover:underline"
                                >
                                  Download
                                </a>
                              ) : (
                                <span className="text-slate-400">N/A</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* SUMMARY CARDS */}
              <div className="grid grid-cols-3 gap-4 px-6 py-4 bg-slate-50 border-b border-slate-200">
                {/* Supplier */}
                {popupData.supplier && (
                  <div className="bg-white rounded-lg border border-slate-200 p-4">
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3">
                      Supplier
                    </div>
                    <div className="space-y-2 text-xs">
                      <div className="font-semibold text-slate-900 truncate">
                        {popupData.supplier.name || 'N/A'}
                      </div>
                      <div>
                        <span className="text-slate-500">Code:</span>
                        <div className="font-mono text-slate-900 text-xs">
                          {popupData.supplier.code || 'N/A'}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Tax #:</span>
                        <div className="font-semibold text-slate-900">
                          {popupData.supplier.tax_number || 'N/A'}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Credit Days:</span>
                        <div className="font-semibold text-slate-900">
                          {popupData.supplier.credit_days || 'N/A'}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Amount + FX */}
                <div className="bg-white rounded-lg border border-slate-200 p-4 ring-1 ring-blue-200">
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3">
                    Amount Summary
                  </div>
                  <div className="space-y-2">
                    <div>
                      <div className="text-xs text-slate-500">
                        Foreign Amount ({currency})
                      </div>
                      <div className="text-xl font-bold text-slate-900 font-mono">
                        {currency} {fmt(foreignAmt)}
                      </div>
                    </div>

                    <div className="border-t border-slate-200 pt-2 space-y-1">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-500">FX Rate (pay):</span>
                        <span className="font-mono font-semibold text-blue-700">
                          {fxRate != null ? fmt(Number(fxRate), 4) : '—'}
                        </span>
                      </div>
                      {popupData.amounts?.invoice_fx_rate != null && (
                        <div className="flex justify-between text-xs">
                          <span className="text-slate-500">Invoice FX Rate:</span>
                          <span className="font-mono font-semibold">
                            {fmt(Number(popupData.amounts.invoice_fx_rate), 4)}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-500">Tax:</span>
                        <span className="font-semibold">
                          {fmt(popupData.amounts?.tax_amount)}
                        </span>
                      </div>
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-500">Other Charges:</span>
                        <span className="font-semibold">
                          {fmt(popupData.amounts?.other_charges)}
                        </span>
                      </div>
                    </div>

                    <div className="border-t border-slate-200 pt-2 bg-emerald-50 -mx-4 px-4 py-2 rounded">
                      <div className="flex justify-between text-xs items-center">
                        <span className="font-bold text-slate-700">
                          Local Amount ({localCcy})
                        </span>
                        <span className="font-bold text-emerald-700 text-lg font-mono">
                          {localAmt != null ? `${localCcy} ${fmt(localAmt)}` : '—'}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bank — from payment details, no hard error */}
                <div className="bg-white rounded-lg border border-slate-200 p-3 max-w-xs">
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">
                    Bank / Payment
                  </div>
                  {bankDetailsLoading ? (
                    <div className="text-xs text-slate-400">Loading...</div>
                  ) : (
                    <div className="grid grid-cols-1 gap-y-1 text-xs">
                      <div>
                        <span className="text-slate-500">Bank Name:</span>{' '}
                        <span className="font-semibold text-blue-700">
                          {bankDetails?.bank_name ||
                            popupData.payment?.bank_name ||
                            popupData.invoice?.bank_name ||
                            'N/A'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Payment Mode:</span>{' '}
                        <span className="font-semibold">
                          {popupData.payment?.payment_mode || 'N/A'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Ledger:</span>{' '}
                        <span>
                          {popupData.payment?.ledger_name
                            ? `${popupData.payment.ledger_name}${
                                popupData.payment.ledger_code
                                  ? ` (${popupData.payment.ledger_code})`
                                  : ''
                              }`
                            : bankDetails?.ledger_name || 'N/A'}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Voucher:</span>{' '}
                        <span className="font-mono">
                          {popupData.payment?.voucher_number || 'N/A'}
                        </span>
                      </div>
                      {bankDetails?.account_no && (
                        <div>
                          <span className="text-slate-500">Account No:</span>{' '}
                          <span className="font-mono">{bankDetails.account_no}</span>
                        </div>
                      )}
                      {bankDetails?.swift_code && (
                        <div>
                          <span className="text-slate-500">SWIFT:</span>{' '}
                          <span>{bankDetails.swift_code}</span>
                        </div>
                      )}
                      {bankDetails?.iban_code && (
                        <div>
                          <span className="text-slate-500">IBAN:</span>{' '}
                          <span>{bankDetails.iban_code}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* FOOTER */}
              <div className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex flex-wrap justify-end gap-6 text-sm font-semibold">
                <div className="flex gap-2 items-center">
                  <span className="text-slate-600">Foreign:</span>
                  <span className="font-mono text-slate-900">
                    {currency} {fmt(foreignAmt)}
                  </span>
                </div>
                <div className="flex gap-2 items-center">
                  <span className="text-slate-600">FX Rate:</span>
                  <span className="font-mono text-blue-700">
                    {fxRate != null ? fmt(Number(fxRate), 4) : '—'}
                  </span>
                </div>
                <div className="flex gap-2 items-center border-l border-slate-300 pl-6">
                  <span className="text-slate-700">Local:</span>
                  <span className="font-mono text-lg text-emerald-600 font-bold">
                    {localAmt != null ? `${localCcy} ${fmt(localAmt)}` : '—'}
                  </span>
                </div>
              </div>

              <div className="h-4" />
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
