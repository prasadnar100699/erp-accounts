// frontend/src/features/ap/InvoiceDetailsPopup.tsx
import { useEffect, useState } from "react";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import api from '@/lib/api';

interface InvoiceDetailsPopupProps {
  showPopup: boolean;
  setShowPopup: (show: boolean) => void;
  popupLoading: boolean;
  popupError: string | null;
  popupData: any;
  slipDownloadDateTime?: string | null;
}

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

  // Format date to DD/MM/YYYY
  const formatDate = (dateString: string | null | undefined): string => {
    if (!dateString) return "N/A";
    const date = new Date(dateString);
    if (isNaN(date.getTime())) return "N/A";
    return date.toLocaleDateString('en-GB'); // en-GB gives DD/MM/YYYY
  };

  // Fetch documents for this invoice
  useEffect(() => {
    if (!popupData?.invoice?.id) {
      setDocuments([]);
      return;
    }
    setDocumentsLoading(true);
    setDocumentsError(null);
    api
      .get(`/documents?transaction_key=${popupData.invoice.id}`)
      .then((res) => setDocuments(res.data))
      .catch((err) =>
        setDocumentsError(err?.response?.data?.detail || "Failed to load documents")
      )
      .finally(() => setDocumentsLoading(false));
  }, [popupData?.invoice?.id]);

  // Fetch bank details for this invoice
  useEffect(() => {
    if (!popupData?.invoice?.invoice_number) {
      setBankDetails(null);
      return;
    }
    setBankDetailsLoading(true);
    setBankDetailsError(null);
    api
      .get(`/ap/invoices/${popupData.invoice.invoice_number}/banks`)
      .then((res) => {
        setBankDetails(
          res.data && res.data.company_bank_details
            ? res.data.company_bank_details
            : null
        );
      })
      .catch((err) =>
        setBankDetailsError(
          err?.response?.data?.detail || "Failed to load bank details"
        )
      )
      .finally(() => setBankDetailsLoading(false));
  }, [popupData?.invoice?.invoice_number]);

  if (!showPopup) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-40">
      <div
        className="bg-white rounded-lg shadow-2xl w-full max-w-4xl max-h-[90vh] relative flex flex-col"
        style={{ boxSizing: "border-box" }}
      >
        {/* Sticky Header */}
        {!popupLoading && !popupError && popupData && (
          <div className="sticky top-0 bg-white z-20 border-b border-slate-200 px-6 py-4 flex justify-between items-start">
            <div>
              <div className="text-2xl font-bold text-slate-800">
                Invoice {popupData.invoice.invoice_number || "N/A"}
              </div>
              <div className="text-xs text-slate-500 mt-1">
                Date: {formatDate(popupData.invoice.invoice_date)}
                {slipDownloadDateTime && (
                  <>
                    <br />
                    <span className="text-green-700">
                      Slip Downloaded: {new Date(slipDownloadDateTime).toLocaleString('en-GB')}
                    </span>
                  </>
                )}
              </div>

              <div className="mt-2 flex flex-col gap-y-1 text-xs">
                <div className="flex flex-wrap gap-x-8 gap-y-1 items-center">
                  <span className="text-slate-500">Against Type:</span>
                  <span className="font-bold text-slate-800 mr-6">
                    {popupData.invoice.against_type || "N/A"}
                  </span>
                  <span className="text-slate-500">Order For:</span>
                  <span className="font-bold text-slate-800 mr-6">
                    {popupData.invoice.order_for || "N/A"}
                  </span>
                  <span className="text-slate-500">License Number:</span>
                  <span className="font-bold text-slate-800 mr-6">
                    {popupData.invoice.license_number || "N/A"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-x-8 gap-y-1 items-center">
                  <span className="text-slate-500">Payment Terms:</span>
                  <span className="font-bold text-slate-800 mr-6">
                    {popupData.invoice.payment_terms || "N/A"}
                  </span>
                  <span className="text-slate-500">Payment Status:</span>
                  <span className="font-bold text-slate-800 mr-6">
                    {popupData.invoice.payment_status || "N/A"}
                  </span>
                  <span className="text-slate-500">Remark:</span>
                  <span className="font-bold text-slate-800">
                    {popupData.invoice.remark || "N/A"}
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-4">
              {popupData.invoice.status === "Approved" && (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-green-100 text-green-800">
                  APPROVED
                </span>
              )}
              {popupData.invoice.status === "Pending" && (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-yellow-100 text-yellow-800">
                  PENDING
                </span>
              )}
              {popupData.invoice.status === "Posted" && (
                <span className="px-3 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-800">
                  POSTED
                </span>
              )}
              <button
                className="text-gray-400 hover:text-gray-700 text-2xl font-bold"
                onClick={() => setShowPopup(false)}
                aria-label="Close"
              >
                ×
              </button>
            </div>
          </div>
        )}

        {/* Scrollable Content */}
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
              {/* DOCUMENTS SECTION */}
              <div className="px-6 py-4">
                <h3 className="text-sm font-bold text-slate-700 mb-2">Documents</h3>
                {documentsLoading ? (
                  <div className="text-xs text-slate-500">Loading documents...</div>
                ) : documentsError ? (
                  <div className="text-xs text-red-600">{documentsError}</div>
                ) : documents.length === 0 ? (
                  <div className="text-xs text-slate-400">No documents found for this invoice.</div>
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
                              {doc.document_name || "N/A"}
                            </td>
                            <td className="px-3 py-2">
                              {doc.category_desc || doc.doc_category_key || "N/A"}
                            </td>
                            <td className="px-3 py-2">
                              {doc.doc_desc || doc.doc_type_key || "N/A"}
                            </td>
                            <td className="px-3 py-2">
                              {doc.download_url ? (
                                <a
                                  href={doc.download_url}
                                  download={doc.document_name || "document"}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-green-600 hover:underline"
                                  title="Download or view document"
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

              {/* SUMMARY CARDS SECTION */}
              <div className="grid grid-cols-3 gap-4 px-6 py-4 bg-slate-50 border-b border-slate-200">
                {/* Supplier Info Card */}
                {popupData.supplier && (
                  <div className="bg-white rounded-lg border border-slate-200 p-4">
                    <div className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3">
                      Supplier
                    </div>
                    <div className="space-y-2 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900 truncate">
                          {popupData.supplier.name || "N/A"}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Code:</span>
                        <div className="font-mono text-slate-900 text-xs">
                          {popupData.supplier.code || "N/A"}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Tax #:</span>
                        <div className="font-semibold text-slate-900">
                          {popupData.supplier.tax_number || "N/A"}
                        </div>
                      </div>
                      <div>
                        <span className="text-slate-500">Credit Days:</span>
                        <div className="font-semibold text-slate-900">
                          {popupData.supplier.credit_days || "N/A"}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Amount Summary Card */}
                <div className="bg-white rounded-lg border border-slate-200 p-4 ring-1 ring-blue-200">
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-3">
                    Amount Summary
                  </div>
                  <div className="space-y-2">
                    <div>
                      <div className="text-xs text-slate-500">Current Payable Amount</div>
                      <div className="text-xl font-bold text-slate-900 font-mono">
                        {Number(popupData.amounts?.gross_amount ?? 0).toFixed(2)}
                      </div>
                    </div>
                    <div className="border-t border-slate-200 pt-2">
                      <div className="flex justify-between text-xs">
                        <span className="text-slate-500">Tax:</span>
                        <span className="font-semibold">
                          {Number(popupData.amounts?.tax_amount ?? 0).toFixed(2)}
                        </span>
                      </div>
                      <div className="flex justify-between text-xs mt-1">
                        <span className="text-slate-500">Other Charges:</span>
                        <span className="font-semibold">
                          {Number(popupData.amounts?.other_charges ?? 0).toFixed(2)}
                        </span>
                      </div>
                    </div>
                    <div className="border-t border-slate-200 pt-2 bg-blue-50 -mx-4 px-4 py-2 rounded">
                      <div className="flex justify-between text-xs">
                        <span className="font-bold text-slate-700">Total Amount:</span>
                        <span className="font-bold text-slate-900 text-lg">
                          {Number(popupData.amounts?.total_amount ?? 0).toFixed(2)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Bank Details Card */}
                <div className="bg-white rounded-lg border border-slate-200 p-3 max-w-xs">
                  <div className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">
                    Bank Details
                  </div>
                  {bankDetailsLoading ? (
                    <div className="text-xs text-slate-400">Loading...</div>
                  ) : bankDetailsError ? (
                    <div className="text-xs text-red-600">{bankDetailsError}</div>
                  ) : (
                    <div className="grid grid-cols-1 gap-y-1 text-xs">
                      {bankDetails ? (
                        <>
                          <div>
                            <span className="text-slate-500">Bank Name:</span>{" "}
                            <span className="font-semibold text-blue-700">
                              {bankDetails.bank_name || "N/A"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Account No:</span>{" "}
                            <span className="font-mono">{bankDetails.account_no || "N/A"}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Account Holder:</span>{" "}
                            <span>{bankDetails.account_holder_name || "N/A"}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">IFSC:</span>{" "}
                            <span>{bankDetails.ifsc || "N/A"}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Address:</span>{" "}
                            <span>{bankDetails.address || "N/A"}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">IBAN:</span>{" "}
                            <span>{bankDetails.iban_code || "N/A"}</span>
                          </div>
                          <div>
                            <span className="text-slate-500">SWIFT:</span>{" "}
                            <span>{bankDetails.swift_code || "N/A"}</span>
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <span className="text-slate-500">Bank Name:</span>{" "}
                            <span className="font-semibold text-blue-700">
                              {popupData?.invoice?.bank_name || "N/A"}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Account No:</span>{" "}
                            <span className="font-mono">N/A</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Account Holder:</span>{" "}
                            <span>N/A</span>
                          </div>
                          <div>
                            <span className="text-slate-500">IFSC:</span>{" "}
                            <span>N/A</span>
                          </div>
                          <div>
                            <span className="text-slate-500">Address:</span>{" "}
                            <span>N/A</span>
                          </div>
                          <div>
                            <span className="text-slate-500">IBAN:</span>{" "}
                            <span>N/A</span>
                          </div>
                          <div>
                            <span className="text-slate-500">SWIFT:</span>{" "}
                            <span>N/A</span>
                          </div>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* TOTALS FOOTER */}
              <div className="bg-slate-50 border-t border-slate-200 px-6 py-4 flex justify-end gap-8 text-sm font-semibold">
                <div className="flex gap-2 items-center">
                  <span className="text-slate-600">Gross:</span>
                  <span className="font-mono text-slate-900">
                    {Number(popupData.amounts?.gross_amount ?? 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex gap-2 items-center">
                  <span className="text-slate-600">Tax:</span>
                  <span className="font-mono text-slate-900">
                    {Number(popupData.amounts?.tax_amount ?? 0).toFixed(2)}
                  </span>
                </div>
                <div className="flex gap-2 items-center border-l border-slate-300 pl-8">
                  <span className="text-slate-700">Total Amount:</span>
                  <span className="font-mono text-lg text-blue-600 font-bold">
                    {Number(popupData.amounts?.total_amount ?? 0).toFixed(2)}
                  </span>
                </div>
              </div>

              <div className="h-4"></div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}