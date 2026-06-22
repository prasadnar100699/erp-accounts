// frontend/src/features/ap/SupplierPayments.tsx
import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Eye, Settings2, Home, ChevronRight, ChevronLeft, CheckSquare, Receipt } from 'lucide-react';
import api from '../../lib/api';

import { LoadingSpinner } from '../../components/common/LoadingSpinner';
import { CompletePaymentModal } from '../../components/ap/CompletePaymentModal';
import InvoiceDetailsPopup from './InvoiceDetailsPopup';

interface PaymentRecord {
  id: number;
  ref: string;
  supplier_name: string;
  bank_name: string;
  currency: string;
  requested_payment_amount: number;
  total_invoice_amount: number;
  remaining_amount: number;
  status: string;
  requested_at: string;
  approved_at?: string;
  items: Array<{
    invoice_number: string;
    invoice_total: number;
    allocated_amount: number;
  }>;
}

export const SupplierPayments: React.FC = () => {
  const [payments, setPayments] = useState<PaymentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [decimals, setDecimals] = useState(2);
  const [showSeparator, setShowSeparator] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'approved' | 'pending'>('All');
  const [currentPage, setCurrentPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [showDetailModal, setShowDetailModal] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailData, setDetailData] = useState<any>(null);

  // Complete Payment Modal State
  const [showCompletePaymentModal, setShowCompletePaymentModal] = useState(false);
  const [selectedPaymentForCompletion, setSelectedPaymentForCompletion] = useState<PaymentRecord | null>(null);
  
  // Track which payments have had their slip downloaded and when
  const [downloadedSlipInfo, setDownloadedSlipInfo] = useState<Record<number, string>>({});
  const [slipLoadingId, setSlipLoadingId] = useState<number | null>(null);
  const [slipError, setSlipError] = useState<string | null>(null);

  const navigate = useNavigate();
  const recordsPerPage = 15;
  const searchRef = React.useRef<HTMLInputElement | null>(null);

  const fetchPaymentHistory = async () => {
    try {
      setLoading(true);
      setError(null);

      const response = await api.get('/ap/supplier-payments');
      const data = response.data || [];

      const mapped: PaymentRecord[] = data.map((p: any) => ({
        id: p.id,
        ref: p.ref || p.invoice_number || `PFI-${String(p.id).padStart(6, '0')}`,
        supplier_name: p.supplier_name || 'Unknown',
        bank_name: p.bank_name || '—',
        currency: p.currency || 'USD',
        requested_payment_amount: Number(p.amount || 0),
        total_invoice_amount: Number(p.amount || 0),
        remaining_amount: Number(p.remaining_amount || 0),
        status: ((p.status || p.payment_status || 'pending').toUpperCase()),
        requested_at: p.created_at || p.date || '',
        approved_at: p.approved_at,
        items: p.invoices_count === 1 ? [{
          invoice_number: p.ref || p.invoice_number || '',
          invoice_total: Number(p.amount || 0),
          allocated_amount: Number(p.amount || 0),
        }] : [],
      }));

      setPayments(mapped);
    } catch (err) {
      console.error(err);
      setError('Failed to load supplier payments');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPaymentHistory();
  }, []);

  const handleSlipAction = async (payment: PaymentRecord) => {
    setSlipError(null);
    setSlipLoadingId(payment.id);
    try {
      // Step 1: Ensure slip exists (generate if status suggests it might not)
      if (payment.status === 'PAYMENT_CREATED') {
        try {
          await api.post(`/ap/payments/${payment.id}/generate-slip`);
          await new Promise(resolve => setTimeout(resolve, 800));
        } catch (genErr: any) {
          let genMessage = 'Failed to generate bank slip';
          if (genErr.response?.status === 400) {
            genMessage = genErr.response?.data?.detail || 'Payment is not ready for slip generation';
          } else if (genErr.response?.data?.detail) {
            genMessage = genErr.response.data.detail;
          }
          throw new Error(genMessage);
        }
      }
      // Step 2: Download the slip (open in new tab)
      const res = await api.get(`/ap/payments/${payment.id}/slip`, { responseType: 'blob' });
      if (res.data instanceof Blob) {
        const contentType = res.headers['content-type'] || '';
        if (!contentType.includes('application/pdf')) {
          throw new Error('Invalid response: Expected PDF file');
        }
        const url = URL.createObjectURL(res.data);
        window.open(url, '_blank', 'noopener');
        // Mark as downloaded (first open)
        if (!downloadedSlipInfo[payment.id]) {
          setDownloadedSlipInfo(prev => ({ ...prev, [payment.id]: new Date().toISOString() }));
        }
        // Always refresh payment list to reflect possible status change (IN_PROCESS)
        fetchPaymentHistory();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } else {
        throw new Error('Invalid response format');
      }
    } catch (err: any) {
      console.error('Slip action error:', err);
      let message = 'Failed to process bank slip';
      if (err.response?.status === 404) {
        message = 'Bank slip not found. Please try again or contact support.';
      } else if (err.response?.data?.detail) {
        message = err.response.data.detail;
      } else if (err.message) {
        message = err.message;
      }
      setSlipError(message);
    } finally {
      setSlipLoadingId(null);
    }
  };

  const formatAmount = (amount: number) => {
    return amount.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: showSeparator,
    });
  };

  const filteredPayments = payments.filter((payment) => {
    const q = searchQuery.trim().toLowerCase();
    if (statusFilter !== 'All') {
      // Convert payment.status to lowercase for comparison with filter values
      if (payment.status.toLowerCase() !== statusFilter.toLowerCase()) return false;
    }
    if (!q) return true;
    return (
      payment.ref.toLowerCase().includes(q) ||
      payment.supplier_name.toLowerCase().includes(q)
    );
  });

  const totalPages = Math.ceil(filteredPayments.length / recordsPerPage);
  const startIndex = (currentPage - 1) * recordsPerPage;
  const endIndex = startIndex + recordsPerPage;
  const paginatedPayments = filteredPayments.slice(startIndex, endIndex);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, statusFilter]);

  const handleExportCSV = () => {
    const headers = ['Ref', 'Date', 'Supplier', 'Bank', 'Amount', 'Currency', 'Status', 'Invoice Count'];
    const rows = filteredPayments.map((p) => [
      p.ref,
      p.requested_at ? new Date(p.requested_at).toLocaleDateString() : 'N/A',
      p.supplier_name,
      p.bank_name,
      formatAmount(p.requested_payment_amount),
      p.currency,
      p.status.charAt(0).toUpperCase() + p.status.slice(1),
      p.items.length,
    ]);
    const csv = [headers, ...rows]
      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.setAttribute('download', 'supplier_payments.csv');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const toggleSelectAll = () => {
    const ids = filteredPayments.map((p) => String(p.id));
    const allSelected = ids.every((id) => selected.includes(id));
    if (allSelected) {
      setSelected((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelected((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelected((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  };

  const handleViewDetails = async (paymentId: number, itemIndex: number) => {
      setShowDetailModal(true);
      setDetailLoading(true);
      setDetailError(null);
      try {
        const payment = payments.find(p => p.id === paymentId);
        if (!payment || !payment.items[itemIndex]) throw new Error('Payment or invoice item not found');
        const invoiceNumber = payment.items[itemIndex].invoice_number;
        // Fetch invoice details directly from payment_waiting_list (no 404)
        const res = await api.get(`/payment-waiting-list?invoice_number=${invoiceNumber}`);
        const rows = Array.isArray(res.data) ? res.data : [];
        const pwl = rows.find(row => row.invoice_number === invoiceNumber);
        if (!pwl) throw new Error('Invoice not found in payment waiting list');

        // Ensure all amount fields are numbers
        const grossAmount = Number(pwl.total_amount ?? payment.total_invoice_amount ?? 0);
        const totalAmount = Number(pwl.total_amount ?? payment.total_invoice_amount ?? 0);
        const taxAmount = Number(pwl.credit_amount ?? 0);
        const otherCharges = Number(pwl.partial_paid_amount ?? 0);

        setDetailData({
          invoice: {
            invoice_number: pwl.invoice_number,
            invoice_date: pwl.invoice_date,
            bank_name: payment.bank_name || pwl.bank_name || '',
            shipment_status: pwl.shipment_status || '',
            linked_document: pwl.linked_document ?? false,
            payment_type: pwl.payment_type || '',
            against_type: pwl.against_type || '',
            license_number: pwl.license_number || '',
            order_for: pwl.order_for || '',
            payment_terms: pwl.payment_terms || '',
            remark: pwl.remark || '',
            payment_status: pwl.payment_status || payment.status,
          },
          supplier: {
            name: payment.supplier_name,
            code: pwl.supplier_code || '',
            tax_number: pwl.tax_number || '',
            credit_days: pwl.credit_days || '',
          },
          amounts: {
            gross_amount: grossAmount,
            total_amount: totalAmount,
            tax_amount: taxAmount,
            other_charges: otherCharges,
          },
          products: [],
          fallback: false,
        });
      } catch (err: any) {
        let errorMessage = 'Failed to load invoice details';
        if (err.response?.data?.detail) errorMessage = err.response.data.detail;
        else if (err.message) errorMessage = err.message;
        setDetailError(errorMessage);
      } finally {
        setDetailLoading(false);
      }
  };

  const openAddPaymentPage = (payment: PaymentRecord) => {
    navigate(`/payables/payments/${payment.id}/add`);
  };

  const totalSelectionAmount = filteredPayments
    .filter((p) => selected.includes(String(p.id)))
    .reduce((s, p) => s + p.requested_payment_amount, 0);

  return (
    <div className="p-0mx-auto space-y-6">
      {error && (
        <div className="px-6 py-3 bg-red-100 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-md text-sm mx-0">
          {error}
        </div>
      )}
      {slipError && (
        <div className="px-6 py-3 bg-red-100 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-md text-sm mx-0">
          {slipError}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-96">
          <div className="text-center">
            <div className="w-8 h-8 border-4 border-slate-200 dark:border-slate-700 border-t-blue-500 rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-slate-500 dark:text-slate-400">Loading supplier payments...</p>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 transition-colors overflow-hidden flex flex-col h-screen">
          {/* Header Section */}
          <div className="px-2 py-1 bg-gradient-to-r from-slate-50 to-slate-50 dark:from-slate-800/50 dark:to-slate-800/30 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30">

            <div className="flex justify-between items-center gap-4">
              {/* Search Bar (match Supplier List style) */}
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
                      placeholder="Search by Invoice or Supplier..."
                      className="w-full pl-10 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400 transition-all shadow-sm"
                    />
                  </div>
                </div>
              </div>

              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as any)}
                className="px-2.5 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-xs text-slate-700 dark:text-slate-300 outline-none focus:ring-2 focus:ring-blue-500/20 font-medium flex-shrink-0"
              >
                <option value="All">All Status</option>
                <option value="approved">Approved</option>
                <option value="pending">Pending</option>
              </select>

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

              <div className="flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-700 pl-2 flex-shrink-0">
                <span className="text-[9px] font-bold text-slate-400 uppercase">Sep</span>
                <button
                  onClick={() => setShowSeparator(!showSeparator)}
                  className={`px-1.5 py-1 border rounded text-[9px] font-bold uppercase transition-colors ${
                    showSeparator
                      ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400'
                      : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400'
                  }`}
                >
                  {showSeparator ? 'On' : 'Off'}
                </button>
              </div>

              <div className="flex gap-2 border-l border-slate-200 dark:border-slate-700 pl-2 flex-shrink-0">
                <button
                  onClick={handleExportCSV}
                  className="px-3.5 py-2 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  Export
                </button>
              </div>
            </div>
          </div>

          {/* Table Section */}
          <div className="flex-1 overflow-hidden pb-24">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1100px] text-xs border-collapse">
                <thead className="bg-slate-100 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">
                  <tr className="text-left font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                    <th className="px-3 py-2.5 w-8 text-center">
                      <input
                        type="checkbox"
                        checked={filteredPayments.length > 0 && filteredPayments.every((p) => selected.includes(String(p.id)))}
                        onChange={toggleSelectAll}
                        className="rounded text-blue-600 cursor-pointer"
                      />
                    </th>
                    <th className="px-3 py-2.5 min-w-[110px]">Invoice</th>
                    <th className="px-3 py-2.5 min-w-[110px]">Date</th>
                    <th className="px-3 py-2.5 min-w-[220px]">Supplier</th>
                    <th className="px-3 py-2.5 min-w-[180px]">Bank</th>
                    <th className="px-3 py-2.5 text-right min-w-[110px]">Amount</th>
                    <th className="px-3 py-2.5 min-w-[60px] text-center">CCY</th>
                    <th className="px-3 py-2.5 min-w-[70px] text-center">Invoices</th>
                    <th className="px-3 py-2.5 min-w-[100px]">Status</th>
                    <th className="px-3 py-2.5 w-20 text-center">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {paginatedPayments.map((payment) => (
                    <tr
                      key={payment.id}
                      className="hover:bg-blue-50/50 dark:hover:bg-slate-800/40 transition-colors h-10"
                    >
                      <td className="px-3 py-2 text-center">
                        <input
                          type="checkbox"
                          checked={selected.includes(String(payment.id))}
                          onChange={() => toggleSelectOne(String(payment.id))}
                          className="rounded text-blue-600 cursor-pointer"
                        />
                      </td>
                      <td className="px-3 py-2">
                        <span className="font-mono font-bold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer">
                          {payment.ref}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                        {payment.requested_at ? new Date(payment.requested_at).toLocaleDateString() : '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300 font-medium">
                        <div className="whitespace-normal break-words max-w-[220px] leading-tight">
                          {payment.supplier_name}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-slate-700 dark:text-slate-300 font-medium">
                        <div className="whitespace-normal break-words max-w-[180px] leading-tight">
                          {payment.bank_name || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {formatAmount(payment.requested_payment_amount)}
                      </td>
                      <td className="px-3 py-2 text-center">
                        <span className="inline-block bg-slate-100 dark:bg-slate-700 px-2 py-0.5 rounded text-xs font-bold text-slate-700 dark:text-slate-300">
                          {payment.currency}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-center font-medium">
                        {payment.items.length}
                      </td>
                      <td className="px-3 py-2">
                        {payment.status === 'APPROVED' && (
                          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-green-100 dark:bg-green-900/30 text-green-700 dark:text-green-400">Approved</span>
                        )}
                        {payment.status === 'IN_PROCESS' && (
                          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-blue-100 dark:bg-blue-900/30 text-blue-700 dark:text-blue-300">In Process</span>
                        )}
                        {payment.status === 'PAYMENT_SUCCESS' && (
                          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 dark:bg-emerald-900/30 text-emerald-700 dark:text-emerald-400">Done</span>
                        )}
                        {payment.status !== 'APPROVED' && payment.status !== 'IN_PROCESS' && payment.status !== 'PAYMENT_SUCCESS' && (
                          <span className="px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400">Pending</span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center justify-center gap-2">
                          <button
                            onClick={() => handleViewDetails(payment.id, 0)}
                            className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-500 hover:text-slate-700"
                            title="View Invoice Details"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {['PAYMENT_CREATED', 'BANK_SLIP_GENERATED', 'PAYMENT_SUCCESS'].includes(payment.status) && (
                            <button
                              onClick={() => handleSlipAction(payment)}
                              disabled={slipLoadingId === payment.id}
                              className={`
                                p-1.5 rounded transition-colors flex items-center justify-center min-w-[32px]
                                ${downloadedSlipInfo[payment.id]
                                  ? 'text-green-600 hover:bg-green-50 dark:hover:bg-green-900/30'
                                  : 'text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30'
                                }
                                disabled:opacity-50 disabled:cursor-not-allowed
                              `}
                              title={
                                downloadedSlipInfo[payment.id]
                                  ? "Slip downloaded – click to download again"
                                  : payment.status === 'PAYMENT_CREATED'
                                    ? "Generate & Download Bank Slip"
                                    : "Download Bank Slip"
                              }
                            >
                              {slipLoadingId === payment.id ? (
                                <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
                              ) : (
                                <Download className="w-4 h-4" />
                              )}
                            </button>
                          )}
                          {/* After Done, only show View (open slip) and allow download */}
                          {payment.status === 'PAYMENT_SUCCESS' && (
                            <button
                              onClick={() => handleSlipAction(payment)}
                              disabled={slipLoadingId === payment.id}
                              className="p-1.5 rounded transition-colors flex items-center justify-center min-w-[32px] text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-900/30 disabled:opacity-50 disabled:cursor-not-allowed"
                              title="View/Download Bank Slip"
                            >
                              <Receipt className="w-4 h-4" />
                            </button>
                          )}

                          {payment.status === 'APPROVED' && (
                            <button
                              onClick={() => openAddPaymentPage(payment)}
                              className="p-1 hover:bg-slate-200 dark:hover:bg-slate-700 rounded text-slate-500 hover:text-slate-700 text-lg font-bold"
                              title="Add Payment"
                            >
                              +
                            </button>
                          )}

                          {payment.status === 'IN_PROCESS' && (
                            <button
                              onClick={() => {
                                setSelectedPaymentForCompletion(payment);
                                setShowCompletePaymentModal(true);
                              }}
                              className="p-1 hover:bg-blue-100 dark:hover:bg-blue-900/40 rounded text-blue-600 hover:text-blue-700"
                              title="Mark Payment as Completed"
                            >
                              <CheckSquare className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Footer */}
          <div
            className="fixed bottom-0 px-6 py-4 bg-slate-50 dark:bg-slate-800/50 border-t border-slate-200 dark:border-slate-800 flex justify-between items-center text-xs font-medium shadow-md z-20"
            style={{ left: '16rem', right: 0 }}
          >
            <div className="text-slate-500 dark:text-slate-400">
              Showing <span className="font-semibold text-slate-700 dark:text-slate-300">{startIndex + 1}</span>-
              <span className="font-semibold text-slate-700 dark:text-slate-300">{Math.min(endIndex, filteredPayments.length)}</span> of{' '}
              <span className="font-semibold text-slate-700 dark:text-slate-300">{filteredPayments.length}</span> results
            </div>
            <div className="flex gap-8 items-center">
              <div className="flex gap-3 items-center">
                <span className="text-slate-500 dark:text-slate-400">Selection:</span>
                <span className="text-slate-900 dark:text-slate-100 font-mono font-bold">{formatAmount(totalSelectionAmount)}</span>
              </div>
              <div className="flex gap-3 items-center border-l border-slate-200 dark:border-slate-700 pl-8">
                <span className="text-slate-500 dark:text-slate-400">Total:</span>
                <span className="text-slate-900 dark:text-slate-100 font-mono font-bold text-sm">
                  {formatAmount(filteredPayments.reduce((s, p) => s + p.requested_payment_amount, 0))}
                </span>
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
                  {currentPage} / {Math.max(1, totalPages)}
                </span>
                <button
                  onClick={() => setCurrentPage(Math.min(totalPages, currentPage + 1))}
                  disabled={currentPage >= totalPages}
                  className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-slate-500 dark:text-slate-400"
                  title="Next page"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      <InvoiceDetailsPopup
        showPopup={showDetailModal}
        setShowPopup={setShowDetailModal}
        popupLoading={detailLoading}
        popupError={detailError}
        popupData={detailData}
        slipDownloadDateTime={
          detailData && detailData.invoice && downloadedSlipInfo[detailData.invoice.invoice_number]
            ? downloadedSlipInfo[detailData.invoice.invoice_number]
            : null
        }
      />

      <CompletePaymentModal
        payment={selectedPaymentForCompletion}
        isOpen={showCompletePaymentModal}
        onClose={() => {
          setShowCompletePaymentModal(false);
          setSelectedPaymentForCompletion(null);
        }}
        onSuccess={() => {
          fetchPaymentHistory();
        }}
      />
    </div>
  );
};

export default SupplierPayments;