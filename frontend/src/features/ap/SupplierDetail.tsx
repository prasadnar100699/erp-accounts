// frontend/src/features/ap/SupplierDetail.tsx
import { useEffect, useState, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import api from "../../lib/api";
import { LoadingSpinner } from "../../components/common/LoadingSpinner";
import { Filter, Download, Home, ChevronRight, ChevronLeft, Settings2, Eye, AlertCircle, PlusCircle } from "lucide-react";
import InvoiceDetailsPopup from "./InvoiceDetailsPopup";
import AddPaymentModal from "./AddPaymentModal";
import { createPaymentFromWaiting } from "../../lib/api";

interface CommercialInvoice {
  id: string;
  invoice_number: string;
  invoice_date: string;
  supplier_key: string;
  status: string;
  total_amount: number;
  bank_name?: string; // <-- Added for bank name
  other_charges?: number;
  round_off?: number;
  pending_by: string;
  linked_document: boolean;
  shipment_status: string;
  outstanding_amount?: number;
  approval_status?: string;
  payment_approval_status?: string;
  rejection_timestamp?: string;
  rejection_reason?: string;
  payment_status?: string; // NEW: READY_FOR_PAYMENT, PAYMENT_CREATED, etc.
}

interface SupplierDetail {
  id: string;
  name: string;
  contact: string;
  currency: string;
  supplier_code: string;
  address: string;
  tax_number: string;
  credit_days: number;
  credit_limit: number;
}

interface SupplierWithInvoices {
  supplier: SupplierDetail;
  invoices: CommercialInvoice[];
}

export default function SupplierDetailPage() {
  const [addPaymentOpen, setAddPaymentOpen] = useState(false);
  const [addPaymentInvoice, setAddPaymentInvoice] = useState<CommercialInvoice | null>(null);

  const handleAddPaymentClick = (inv: CommercialInvoice) => {
    if (!["FETCHED", "READY_FOR_PAYMENT"].includes(inv.payment_status || "")) {
      alert("This invoice is not ready for payment.");
      return;
    }
    setAddPaymentInvoice(inv);
    setAddPaymentOpen(true);
  };

  const handleAddPaymentSubmit = async (amount: number, remark: string, bankId?: number | null) => {
    if (!addPaymentInvoice) return;
    try {
      // pass selected bankId (if any) to API helper; it will PATCH bank then create payment
      await createPaymentFromWaiting(addPaymentInvoice.id, bankId);
      setAddPaymentOpen(false);
      setAddPaymentInvoice(null);
      // Removed browser alert. Success feedback is handled by modal/snackbar.
      if (id) {
        const response = await api.get(`/ap/suppliers/${id}`);
        setData(response.data);
      }
    } catch (err: any) {
      alert(err?.response?.data?.detail || 'Failed to create payment');
    }
  };

  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<SupplierWithInvoices | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [decimals, setDecimals] = useState(2);
  const [showSeparator, setShowSeparator] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [showPopup, setShowPopup] = useState(false);
  const [popupLoading, setPopupLoading] = useState(false);
  const [popupError, setPopupError] = useState<string | null>(null);
  const [popupData, setPopupData] = useState<any>(null);
  const recordsPerPage = 15;
  const searchRef = useRef<HTMLInputElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(0);
  const [containerLeft, setContainerLeft] = useState(0);
  const [tooltipVisible, setTooltipVisible] = useState<string | null>(null);

  // Fetch supplier detail
  useEffect(() => {
    const fetchSupplierDetail = async () => {
      try {
        setLoading(true);
        const response = await api.get(`/ap/suppliers/${id}`);
        setData(response.data);
        setError(null);
      } catch (err: any) {
        setError(err.response?.data?.detail || "Failed to load supplier details");
      } finally {
        setLoading(false);
      }
    };

    if (id) {
      fetchSupplierDetail();
    }
  }, [id]);

  // Update container width for fixed footer positioning
  useEffect(() => {
    const updatePosition = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect();
        setContainerWidth(rect.width);
        setContainerLeft(rect.left);
      }
    };
    setTimeout(updatePosition, 0);
    window.addEventListener('resize', updatePosition);
    return () => window.removeEventListener('resize', updatePosition);
  }, []);

  // Reset to page 1 when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  const formatAmount = (amount: number) => {
    return amount.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: showSeparator,
    });
  };

  const handleExportCSV = () => {
    if (!data) return;
    const headers = ['Invoice #', 'Date', 'Amount', 'Tax', 'Total Payable'];
    const rows = filteredInvoices.map(inv => [
      inv.invoice_number,
      new Date(inv.invoice_date).toLocaleDateString(),
      inv.total_amount,
      inv.tax_amount,
      inv.total_amount
    ]);
    const csv = [headers, ...rows].map(r => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.setAttribute('download', `invoices-${data.supplier.name.replace(/\s+/g,'_').toLowerCase()}.csv`);
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleViewInvoice = async (invoiceId: string) => {
    setShowPopup(true);
    setPopupLoading(true);
    setPopupError(null);
    try {
      const res = await api.get(`/invoice/${invoiceId}/details`);
      const d = res.data;
      const amounts = d.amounts || {};
      // Patch in all extra fields from the invoice (for modal display)
      // Ensure bank_key is included for InvoiceDetailsPopup
      const patchedData = {
        ...d,
        invoice: {
          ...d.invoice,
          invoice_number: d.invoice.invoice_number || invoiceId, // Ensure invoice_number is always present
          bank_key: d.invoice.bank_key || d.bank_key || '', // Patch bank_key from invoice or top-level
          shipment_status: d.invoice.shipment_status || '',
          linked_document: d.invoice.linked_document ?? false,
          payment_type: d.invoice.payment_type,
          against_type: d.invoice.against_type,
          license_number: d.invoice.license_number,
          order_for: d.invoice.order_for,
          payment_terms: d.invoice.payment_terms,
          remark: d.invoice.remark,
        },
        supplier: d.supplier || null,
        amounts: {
          gross_amount: amounts.total_payable ?? amounts.total_amount ?? 0,
          tax_amount: amounts.credit_amount ?? 0,
          other_charges: amounts.partial_paid_amount ?? 0,
          total_amount: amounts.total_payable ?? amounts.total_amount ?? 0,
        },
        products: d.products || [],
      };
      setPopupData(patchedData);
    } catch (err: any) {
      setPopupError(err.response?.data?.detail || "Failed to load invoice details");
    } finally {
      setPopupLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-96">
        <LoadingSpinner size="large" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="p-6 text-center">
        <p className="text-red-600 mb-4">{error}</p>
        <Link
          to="/payables/suppliers"
          className="inline-block bg-blue-500 text-white px-4 py-2 rounded hover:bg-blue-600"
        >
          Back to Suppliers
        </Link>
      </div>
    );
  }

  if (!data) {
    return <div className="p-6 text-center">No data found</div>;
  }

  const { supplier, invoices } = data;

  // DEBUG: Log invoices to check bank_name
  console.log('Invoices data:', invoices);

  const filteredInvoices = invoices
    .filter((inv) => inv.payment_status !== 'PAYMENT_CREATED') // hide already-created payments
    .filter((inv) => {
      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return inv.invoice_number.toLowerCase().includes(q);
    });

  const totalPages = Math.ceil(filteredInvoices.length / recordsPerPage);
  const startIndex = (currentPage - 1) * recordsPerPage;
  const endIndex = startIndex + recordsPerPage;
  const paginatedInvoices = filteredInvoices.slice(startIndex, endIndex);

  const toggleSelectAll = () => {
    const ids = filteredInvoices.map(inv => inv.id);
    const allSelected = ids.every(id => selected.includes(id));
    if (allSelected) {
      setSelected([]);
    } else {
      setSelected([...ids]);
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelected(prev =>
      prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]
    );
  };

  const totalSelectionAmount = filteredInvoices
    .filter(inv => selected.includes(inv.id))
    .reduce((sum, inv) => sum + inv.total_amount, 0);

  const totalInvoicesAmount = filteredInvoices.reduce((sum, inv) => sum + inv.total_amount, 0);

  const currencyArray = supplier.currency.split(",");

  return (
    <div className="p-0mx-auto space-y-6">
      <div className="grid grid-cols-3 gap-6 px-0 pt-0">
        {/* Left Column - Commercial Invoices */}
        <div className="col-span-2">
          <div className="bg-white rounded-lg shadow overflow-hidden flex flex-col h-screen relative" ref={containerRef}>
            {/* Fixed Header Section */}
            <div className="px-6 py-5 bg-gradient-to-r from-slate-50 to-slate-50 dark:from-slate-800/50 dark:to-slate-800/30 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30">
              <div className="flex justify-between items-center gap-4">


                {/* Search */}
                <div className="flex items-center gap-2 flex-1 min-w-0">
                  <div className="relative w-full max-w-xs">
                    <div className="flex items-center w-full h-full">
                      <span className="absolute left-3 flex items-center h-full pointer-events-none">
                        <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" strokeLinecap="round" /></svg>
                      </span>
                      <input
                        ref={searchRef}
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search invoice #..."
                        className="w-full pl-10 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400 transition-all shadow-sm"
                      />
                    </div>
                  </div>
                </div>

                {/* Decimals Settings */}
                <div className="flex items-center gap-2 border-l border-slate-200 dark:border-slate-700 pl-2 flex-shrink-0">
                  <div className="flex items-center gap-1.5">
                    <Settings2 className="w-3.5 h-3.5 text-slate-400" />
                    <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Dec</span>
                  </div>
                  <select 
                    value={decimals}
                    onChange={(e) => setDecimals(Number(e.target.value))}
                    className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-xs text-slate-700 dark:text-slate-300 outline-none focus:ring-2 focus:ring-blue-500/20"
                  >
                    <option value={0}>0</option>
                    <option value={2}>2</option>
                    <option value={3}>3</option>
                    <option value={4}>4</option>
                  </select>
                </div>

                {/* Separator Settings */}
                <div className="flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-700 pl-2 flex-shrink-0">
                  <span className="text-[9px] font-bold text-slate-400 uppercase">Sep</span>
                  <button 
                    onClick={() => setShowSeparator(!showSeparator)}
                    className={`px-1.5 py-1 border rounded text-[9px] font-bold uppercase transition-colors ${showSeparator ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400'}`}
                  >
                    {showSeparator ? 'On' : 'Off'}
                  </button>
                </div>

                {/* Export, Filters, and Refresh Buttons */}
                <div className="flex gap-2 border-l border-slate-200 dark:border-slate-700 pl-2 flex-shrink-0">
                  <button onClick={handleExportCSV} className="px-3.5 py-2 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors shadow-xs">
                    <Download className="w-3.5 h-3.5" />
                    Export
                  </button>
                  <button onClick={() => searchRef.current?.focus()} className="px-3.5 py-2 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors shadow-xs">
                    <Filter className="w-3.5 h-3.5" />
                    Filters
                  </button>
                </div>
              </div>
            </div>

            {/* Table Section - Scrollable */}
            <div className="flex-1 overflow-y-auto pb-24">
              <table className="w-full text-xs table-fixed">
                <thead className="bg-slate-100 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">
                  <tr className="text-left font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    <th className="px-4 py-2.5 w-8">
                      <input
                        type="checkbox"
                        checked={filteredInvoices.length > 0 && filteredInvoices.every(inv => selected.includes(inv.id))}
                        onChange={toggleSelectAll}
                        className="rounded text-blue-600 dark:bg-slate-900 dark:border-slate-700 cursor-pointer"
                      />
                    </th>
                    <th className="px-4 py-2.5 w-[130px]">Invoice #</th>
                    <th className="px-4 py-2.5 w-[100px]">Date</th>
                    <th className="px-4 py-2.5 w-[70px] text-center">Currency</th>
                    <th className="px-4 py-2.5 text-right w-[120px]">Bank</th>
                    <th className="px-4 py-2.5 text-right w-[120px]">Total Payable</th>
                    <th className="px-4 py-2.5 text-center w-[130px]">Payment Status</th>
                    <th className="px-2 py-2.5 text-center w-[80px] min-w-[80px] max-w-[100px] truncate">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedInvoices.length > 0 ? (
                    paginatedInvoices.map((inv) => (
                      <tr key={inv.id} className={`transition-colors hover:bg-blue-50 dark:hover:bg-slate-800/40`}>
                        <td className="px-4 py-2">
                          <input
                            type="checkbox"
                            checked={selected.includes(inv.id)}
                            onChange={() => toggleSelectOne(inv.id)}
                            className="rounded text-blue-600 dark:bg-slate-900 dark:border-slate-700 cursor-pointer"
                          />
                        </td>
                        <td className="px-4 py-2 whitespace-normal break-words">
                          <span className="font-semibold text-blue-700 dark:text-blue-400 text-xs">{inv.invoice_number}</span>
                        </td>
                        <td className="px-4 py-2 text-xs text-slate-600 dark:text-slate-400">
                          {new Date(inv.invoice_date).toLocaleDateString()}
                        </td>
                        <td className="px-4 py-2 text-xs text-center">
                          <span className="inline-block bg-slate-100 dark:bg-slate-700 px-2 py-1 rounded text-xs font-bold text-slate-700 dark:text-slate-300">{supplier.currency.split(",")[0].trim()}</span>
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-semibold text-xs text-slate-900 dark:text-slate-100 max-w-[140px] truncate" style={{maxWidth:'140px',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={inv.bank_name || '—'}>
                          {inv.bank_name && inv.bank_name.length > 18 ? (
                            <span style={{cursor:'pointer'}} title={inv.bank_name}>{inv.bank_name.slice(0, 16) + '...'}</span>
                          ) : (
                            inv.bank_name || '—'
                          )}
                        </td>
                        <td className="px-4 py-2 text-right font-mono font-bold text-xs text-slate-900 dark:text-slate-100 bg-blue-50 dark:bg-blue-900/20">
                          {formatAmount(inv.total_amount)}
                        </td>
                        <td className="px-4 py-2 text-center">
                          <span className={`inline-flex items-center px-2 py-1 rounded text-xs font-semibold ${
                            inv.payment_status === 'PAYMENT_SUCCESS' ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300' :
                            inv.payment_status === 'BANK_SLIP_GENERATED' ? 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300' :
                            inv.payment_status === 'PAYMENT_CREATED' ? 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300' :
                            inv.payment_status === 'READY_FOR_PAYMENT' ? 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300' :
                            'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400'
                          }`}>
                            {inv.payment_status ? inv.payment_status.replace(/_/g, ' ') : 'Pending'}
                          </span>
                        </td>
                        <td className="px-1 py-2 text-center flex gap-1 justify-center items-center min-w-[80px] max-w-[100px]">

                          {/* View Invoice Button with improved style and tooltip */}

                          <div className="relative group flex justify-center items-center">
                            <button
                              className="p-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-blue-100 dark:hover:bg-blue-900/40 transition-colors text-blue-600 dark:text-blue-300 focus:ring-2 focus:ring-blue-300/40 focus:outline-none shadow-sm"
                              aria-label="View Invoice"
                              onClick={() => handleViewInvoice(inv.id)}
                            >
                              <Eye className="w-4 h-4" />
                            </button>
                            <span className="invisible group-hover:visible opacity-0 group-hover:opacity-100 transition-opacity absolute top-0 right-full mr-2 px-2 py-0.5 bg-slate-800 text-white text-xs rounded z-50 max-w-[120px] text-left whitespace-nowrap shadow-lg border border-slate-700"
                              style={{ minWidth: '70px', pointerEvents: 'none' }}>
                              View Invoice
                            </span>
                          </div>

                          {/* Create Payment Button with improved style and tooltip */}
                          {(!inv.payment_status || ["FETCHED", "READY_FOR_PAYMENT"].includes(inv.payment_status)) && (
                            <div className="relative group flex justify-center items-center">
                              <button
                                className="p-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-green-100 dark:hover:bg-green-900/40 transition-colors text-green-600 dark:text-green-300 focus:ring-2 focus:ring-green-300/40 focus:outline-none shadow-sm"
                                aria-label="Create Payment"
                                onClick={() => handleAddPaymentClick(inv)}
                              >
                                <PlusCircle className="w-4 h-4" />
                              </button>
                              <span className="invisible group-hover:visible opacity-0 group-hover:opacity-100 transition-opacity absolute top-0 right-full mr-2 px-2 py-0.5 bg-slate-800 text-white text-xs rounded z-50 max-w-[120px] text-left whitespace-nowrap shadow-lg border border-slate-700"
                                style={{ minWidth: '70px', pointerEvents: 'none' }}>
                                Create Payment
                              </span>
                            </div>
                          )}

                          {/* Show status if payment already started */}
                          {inv.payment_status && !["FETCHED", "READY_FOR_PAYMENT"].includes(inv.payment_status) && (
                            <span className="text-xs text-purple-600 font-medium">
                              {inv.payment_status.replace(/_/g, ' ')}
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={8} className="px-6 py-4 text-center text-sm text-gray-500">
                        No invoices found
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Footer */}
            <div className="fixed bottom-0 px-6 py-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center text-xs font-medium shadow-md z-20" style={{ left: containerLeft ? `${containerLeft}px` : '256px', width: containerWidth ? `${containerWidth}px` : '776px' }}>
              <div className="text-slate-500 dark:text-slate-400">Showing <span className="font-semibold text-slate-700 dark:text-slate-300">{startIndex + 1}</span>-<span className="font-semibold text-slate-700 dark:text-slate-300">{Math.min(endIndex, filteredInvoices.length)}</span> of <span className="font-semibold text-slate-700 dark:text-slate-300">{filteredInvoices.length}</span> results</div>
              <div className="flex gap-8 items-center">
                <div className="flex gap-3 items-center">
                  <span className="text-slate-500 dark:text-slate-400">Selection:</span>
                  <span className="text-slate-900 dark:text-slate-100 font-mono font-bold">{formatAmount(totalSelectionAmount)}</span>
                </div>
                <div className="flex gap-3 items-center border-l border-slate-200 dark:border-slate-700 pl-8">
                  <span className="text-slate-500 dark:text-slate-400">Total Payable:</span>
                  <span className="text-slate-900 dark:text-slate-100 font-mono font-bold text-sm">{formatAmount(totalInvoicesAmount)}</span>
                </div>
                <div className="flex gap-2 items-center border-l border-slate-200 dark:border-slate-700 pl-8">
                  <button
                    onClick={() => setCurrentPage(Math.max(1, currentPage - 1))}
                    disabled={currentPage === 1}
                    className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-slate-500 dark:text-slate-400"
                    title="Previous page"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="text-slate-600 dark:text-slate-300 font-semibold px-2">
                    {currentPage} / {totalPages || 1}
                  </span>
                  <button
                    onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                    disabled={currentPage >= totalPages || totalPages === 0}
                    className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-slate-500 dark:text-slate-400"
                    title="Next page"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column - Supplier Details */}
        <div className="col-span-1">
          <div className="bg-white rounded-lg shadow p-6 sticky top-6">
            <h2 className="text-lg font-semibold text-gray-900 mb-6">
              Supplier Details
            </h2>

            <div className="space-y-5">
              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide">
                  Supplier Name
                </label>
                <p className="mt-1 text-sm font-semibold text-gray-900">
                  {supplier.name}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide">
                  Supplier Code
                </label>
                <p className="mt-1 text-sm text-gray-700">
                  {supplier.supplier_code}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide">
                  Contact
                </label>
                <p className="mt-1 text-sm text-gray-700">{supplier.contact}</p>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide">
                  Address
                </label>
                <p className="mt-1 text-sm text-gray-700">
                  {supplier.address || "N/A"}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide">
                  Tax Number
                </label>
                <p className="mt-1 text-sm text-gray-700">
                  {supplier.tax_number || "N/A"}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide">
                    Credit Days
                  </label>
                  <p className="mt-1 text-sm font-semibold text-gray-900">
                    {supplier.credit_days}
                  </p>
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide">
                    Currency
                  </label>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {currencyArray.map((curr) => (
                      <span
                        key={curr}
                        className="inline-block bg-blue-100 text-blue-800 text-xs font-medium px-2.5 py-0.5 rounded"
                      >
                        {curr.trim()}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-gray-500 uppercase tracking-wide">
                  Credit Limit
                </label>
                <p className="mt-1 text-sm font-semibold text-gray-900">
                  {supplier.credit_limit.toLocaleString("en-US", {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Invoice Details Popup */}
      <InvoiceDetailsPopup
        showPopup={showPopup}
        setShowPopup={setShowPopup}
        popupLoading={popupLoading}
        popupError={popupError}
        popupData={popupData}
      />

      {/* Add Payment Modal */}
      {addPaymentInvoice && (
        <AddPaymentModal
          open={addPaymentOpen}
          onClose={() => setAddPaymentOpen(false)}
          supplier={{
            supplier_key: data?.supplier.id || '',
            supplier_name: data?.supplier.name || '',
          }}
          invoice={{
            invoice_number: addPaymentInvoice.invoice_number,
            total_amount: addPaymentInvoice.total_amount,
            remaining_amount: (addPaymentInvoice.amount_need_to_pay ?? addPaymentInvoice.total_amount),
            bank_key: addPaymentInvoice.bank_key,
            bank_name: addPaymentInvoice.bank_name || ''
          }}
          onSubmit={handleAddPaymentSubmit}
        />
      )}
    </div>
  );
}