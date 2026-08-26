// frontend/src/features/ar/ARCustomerDetails.tsx
import { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  AlertCircle,
  Loader2,
  Send,
  FileText,
  TrendingUp,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import { formatDate, formatCurrency, getStatusColor } from '../../lib/ar-utils';
import api, { getCustomerDetail } from '../../lib/api';
import { useFiscalPeriod } from '../../context/FiscalPeriodContext';
import { ReceivePaymentModalFinal } from './ReceivePaymentModalFinal';

// ────────────────────────────────────────────────────────────────
// Types
// ────────────────────────────────────────────────────────────────
interface Customer {
  id: string;
  name: string;
  type?: string;
  address?: string;
  credit_limit: number;
  outstanding: number;
  on_account_amount: number;
  advance_amount: number;
  creditTotal: number;
  total_adjusted_amount?: number;
  lastPaymentDate?: string;
}

interface Invoice {
  id: string;
  invoice_state_id?: number | null;
  sales_inv_no: string;
  invoice_date: string;
  due_date: string | null;
  final_amount: number;
  received_amount: number;
  outstanding_amount: number;
  payment_status: string;
  currency?: string;
  voucher_number?: string | null;
  is_gl_posted?: boolean;
}

interface CustomerDetailsProps {
  customerId?: string;
  onBack?: () => void;
  onViewLedger?: (customerId: string) => void;
}

// ────────────────────────────────────────────────────────────────
// Reusable Components
// ────────────────────────────────────────────────────────────────
const SummaryCard = ({
  label,
  value,
  colorClass = 'text-slate-900',
  isCurrency = true,
}: {
  label: string;
  value: number | string;
  colorClass?: string;
  isCurrency?: boolean;
}) => (
  <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm">
    <p className="text-[11px] text-slate-600 mb-1">{label}</p>
    <p className={`text-lg font-semibold ${colorClass}`}>
      {typeof value === 'number'
        ? isCurrency
          ? formatCurrency(value)
          : value.toLocaleString('en-US', { minimumFractionDigits: 2 })
        : value || '—'}
    </p>
  </div>
);

const ActionButton = ({
  onClick,
  icon,
  label,
  colorClass,
  disabled = false,
  title,
}: {
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  colorClass: string;
  disabled?: boolean;
  title?: string;
}) => (
  <button
    onClick={onClick}
    disabled={disabled}
    title={title}
    className={`flex items-center justify-center gap-2 px-5 py-2.5 rounded-full shadow-lg transition text-sm font-medium min-w-[140px] ${
      disabled
        ? 'bg-gray-300 text-gray-500 cursor-not-allowed'
        : `${colorClass} text-white hover:opacity-90`
    }`}
  >
    {icon}
    {label}
  </button>
);

// ────────────────────────────────────────────────────────────────
// Helper: parse FastAPI / generic error detail into a string
// ────────────────────────────────────────────────────────────────
const parseErrorDetail = (err: any, fallback = 'An error occurred'): string => {
  const detail = err?.response?.data?.detail;
  if (!detail) return err?.message || fallback;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return (
      detail
        .map((e: any) =>
          typeof e === 'string' ? e : e.msg || JSON.stringify(e)
        )
        .filter(Boolean)
        .join('; ') || fallback
    );
  }
  if (typeof detail === 'object') return JSON.stringify(detail);
  return fallback;
};

// ────────────────────────────────────────────────────────────────
// Main Component
// ────────────────────────────────────────────────────────────────
const ARCustomerDetails: React.FC<CustomerDetailsProps> = ({
  customerId: propCustomerId,
  onBack,
  onViewLedger,
}) => {
  const { id: routeCustomerId } = useParams<{ id?: string }>();
  const navigate = useNavigate();
  const { currentFiscalPeriod } = useFiscalPeriod();
  const customerId = propCustomerId || routeCustomerId;

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else {
      navigate('/receivables/customers');
    }
  };

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);

  // Invoice search & filter state
  const [invoiceSearch, setInvoiceSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('');
  const [invoiceDateFrom, setInvoiceDateFrom] = useState<string>('');
  const [invoiceDateTo, setInvoiceDateTo] = useState<string>('');
  const [dueDateFrom, setDueDateFrom] = useState<string>('');
  const [dueDateTo, setDueDateTo] = useState<string>('');
  const [amountMinInvoice, setAmountMinInvoice] = useState<string>('');
  const [amountMaxInvoice, setAmountMaxInvoice] = useState<string>('');
  const [amountMinReceived, setAmountMinReceived] = useState<string>('');
  const [amountMaxReceived, setAmountMaxReceived] = useState<string>('');
  const [amountMinOutstanding, setAmountMinOutstanding] = useState<string>('');
  const [amountMaxOutstanding, setAmountMaxOutstanding] = useState<string>('');
  const [openDropdown, setOpenDropdown] = useState<string | null>(null);

  const fetchCustomer = async () => {
    try {
      setLoading(true);
      setError(null);

      const data = await getCustomerDetail(customerId);
      if (!data?.debtor) {
        throw new Error('Debtor data missing in response');
      }

      setCustomer(data.debtor);
      setInvoices(data.invoices || []);
    } catch (err: any) {
      const msg = parseErrorDetail(err, 'Failed to load customer details');
      setError(msg);
      toast.error(msg);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (customerId) {
      fetchCustomer();
    }
  }, [customerId, currentFiscalPeriod]);

  // Derived values
  const outstanding = Number(customer?.outstanding ?? 0);
  const onAccount = Number(customer?.on_account_amount ?? 0);
  const advance = Number(customer?.advance_amount ?? 0);
  const totalReceived = Number(customer?.creditTotal ?? 0);
  const totalAdjusted = Number(customer?.total_adjusted_amount ?? 0);
  const parkedTotal = onAccount + advance;
  const hasParkedMoney = parkedTotal > 0;

  const creditUtilization =
    customer && customer.credit_limit > 0
      ? Math.min(100, Math.max(0, (outstanding / customer.credit_limit) * 100))
      : 0;

  const getUtilColor = (pct: number) => {
    if (pct > 90) return 'bg-red-500';
    if (pct > 70) return 'bg-amber-500';
    return 'bg-emerald-500';
  };

  // Filtered Invoices
  const filteredInvoices = useMemo(() => {
    let result = invoices;

    if (invoiceSearch.trim()) {
      const q = invoiceSearch.trim().toLowerCase();
      result = result.filter((inv) =>
        inv.sales_inv_no?.toLowerCase().includes(q) ||
        formatDate(inv.invoice_date)?.toLowerCase().includes(q) ||
        (inv.due_date ? formatDate(inv.due_date)?.toLowerCase().includes(q) : false) ||
        formatCurrency(Number(inv.final_amount), false).toLowerCase().includes(q) ||
        formatCurrency(Number(inv.received_amount), false).toLowerCase().includes(q) ||
        formatCurrency(Number(inv.outstanding_amount), false).toLowerCase().includes(q) ||
        inv.payment_status?.toLowerCase().includes(q)
      );
    }

    if (statusFilter) {
      result = result.filter((inv) => inv.payment_status === statusFilter);
    }

    if (invoiceDateFrom || invoiceDateTo) {
      result = result.filter((inv) => {
        const invDate = new Date(inv.invoice_date);
        if (invoiceDateFrom && invDate < new Date(invoiceDateFrom)) return false;
        if (invoiceDateTo) {
          const toDate = new Date(invoiceDateTo);
          toDate.setHours(23, 59, 59, 999);
          if (invDate > toDate) return false;
        }
        return true;
      });
    }

    if (dueDateFrom || dueDateTo) {
      result = result.filter((inv) => {
        if (!inv.due_date) return false;
        const dueDate = new Date(inv.due_date);
        if (dueDateFrom && dueDate < new Date(dueDateFrom)) return false;
        if (dueDateTo) {
          const toDate = new Date(dueDateTo);
          toDate.setHours(23, 59, 59, 999);
          if (dueDate > toDate) return false;
        }
        return true;
      });
    }

    if (amountMinInvoice || amountMaxInvoice) {
      result = result.filter((inv) => {
        const amt = Number(inv.final_amount ?? 0);
        if (amountMinInvoice && amt < Number(amountMinInvoice)) return false;
        if (amountMaxInvoice && amt > Number(amountMaxInvoice)) return false;
        return true;
      });
    }

    if (amountMinReceived || amountMaxReceived) {
      result = result.filter((inv) => {
        const amt = Number(inv.received_amount ?? 0);
        if (amountMinReceived && amt < Number(amountMinReceived)) return false;
        if (amountMaxReceived && amt > Number(amountMaxReceived)) return false;
        return true;
      });
    }

    if (amountMinOutstanding || amountMaxOutstanding) {
      result = result.filter((inv) => {
        const amt = Number(inv.outstanding_amount ?? 0);
        if (amountMinOutstanding && amt < Number(amountMinOutstanding)) return false;
        if (amountMaxOutstanding && amt > Number(amountMaxOutstanding)) return false;
        return true;
      });
    }

    return result;
  }, [
    invoiceSearch,
    invoices,
    statusFilter,
    invoiceDateFrom,
    invoiceDateTo,
    dueDateFrom,
    dueDateTo,
    amountMinInvoice,
    amountMaxInvoice,
    amountMinReceived,
    amountMaxReceived,
    amountMinOutstanding,
    amountMaxOutstanding,
  ]);

  if (!customerId) {
    return (
      <div className="flex h-full items-center justify-center text-red-600 bg-slate-50">
        <div className="text-center max-w-md px-6">
          <AlertCircle size={48} className="mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">Invalid Customer ID</h2>
          <p className="text-sm mb-6">No customer ID provided in the URL.</p>
          <button
            onClick={handleBack}
            className="px-6 py-2.5 bg-slate-700 text-white rounded-md hover:bg-slate-800 transition"
          >
            ← Back to List
          </button>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50">
        <Loader2 size={32} className="animate-spin text-slate-400" />
      </div>
    );
  }

  if (error || !customer) {
    const displayError =
      typeof error === 'string'
        ? error
        : 'Unable to load customer data. Please try again.';
    return (
      <div className="flex h-full items-center justify-center text-red-600 bg-slate-50">
        <div className="text-center max-w-md px-6">
          <AlertCircle size={48} className="mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">Customer not found</h2>
          <p className="text-sm mb-6">{displayError}</p>
          <button
            onClick={handleBack}
            className="px-6 py-2.5 bg-slate-700 text-white rounded-md hover:bg-slate-800 transition"
          >
            ← Back to List
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white text-[13px]">
      {/* Sticky Header */}
      <div className="sticky top-0 z-20 border-b border-slate-200 bg-white px-5 py-3 shadow-sm flex-shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <button
              onClick={handleBack}
              className="p-2 hover:bg-slate-100 rounded-full transition"
              title="Back to customers list"
            >
              <ArrowLeft size={18} className="text-slate-600" />
            </button>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 truncate max-w-[300px]">
                {customer.name}
              </h1>
              <div className="text-xs text-slate-600 flex gap-3 mt-1">
                <span>ID: {customer.id}</span>
                <span>•</span>
                <span>{customer.type || 'Debtor'}</span>
              </div>
            </div>
          </div>

          <div className="text-right">
            <div className="text-xl font-semibold text-red-700">
              {formatCurrency(outstanding)}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Outstanding • Last payment:{' '}
              {formatDate(customer.lastPaymentDate) || 'Never'}
            </div>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
          <div>
            <span className="font-medium">Credit Limit:</span>{' '}
            {formatCurrency(customer.credit_limit)}
          </div>
          <div className="max-w-[260px] truncate">
            {customer.address || 'No address available'}
          </div>
        </div>

        <div className="mt-3">
          <div className="flex items-center gap-1 mb-1">
            <span className="text-sm font-medium text-slate-700">
              Credit Utilization
            </span>
            <span
              className="text-xs text-slate-400 cursor-help"
              title="How much of the credit limit is currently used."
            >
              <svg width="14" height="14" fill="none" viewBox="0 0 24 24">
                <circle cx="12" cy="12" r="10" stroke="#94a3b8" strokeWidth="2" fill="none" />
                <text x="12" y="16" textAnchor="middle" fontSize="12" fill="#94a3b8">i</text>
              </svg>
            </span>
            <span className="ml-auto text-xs font-semibold text-slate-600">
              {creditUtilization.toFixed(1)}%
            </span>
          </div>
          <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
            <div
              className={`h-full transition-all ${getUtilColor(creditUtilization)}`}
              style={{
                width: `${creditUtilization}%`,
                minWidth: creditUtilization > 0 ? '0.5rem' : 0,
              }}
            />
          </div>
          <div className="flex justify-between mt-1 text-xs text-slate-500">
            <span>Used</span>
            <span>Limit</span>
          </div>
          <div className="flex justify-between text-xs font-medium text-slate-700">
            <span>{formatCurrency(customer.outstanding)}</span>
            <span>{formatCurrency(customer.credit_limit)}</span>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
        {/* Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <SummaryCard label="Outstanding" value={outstanding} colorClass="text-red-700" />
          <SummaryCard label="On Account" value={onAccount} colorClass="text-blue-700" />
          <SummaryCard label="Advance" value={advance} colorClass="text-purple-700" />
          <SummaryCard label="Total Adjusted" value={totalAdjusted} colorClass="text-amber-700" />
          <SummaryCard label="Total Received" value={totalReceived} colorClass="text-emerald-700" />
        </div>

        {/* Invoices Section */}
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <h2 className="text-lg font-semibold text-slate-900">
              Invoices ({filteredInvoices.length})
            </h2>

            <div className="relative w-full sm:w-80">
              <input
                type="text"
                placeholder="Search by Invoice No, Date, Amount..."
                value={invoiceSearch}
                onChange={(e) => setInvoiceSearch(e.target.value)}
                className="w-full pl-10 pr-4 py-2.5 border border-slate-300 rounded-xl focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 text-sm"
              />
              <div className="absolute left-3.5 top-3 text-slate-400">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                </svg>
              </div>
            </div>
          </div>

          <div className="border border-slate-200 rounded-2xl shadow-sm bg-white overflow-x-auto">
            {/* Table Header with Filters */}
            <div className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200 sticky top-0 z-10 min-w-[1180px]">
              <div className="grid grid-cols-[minmax(150px,2fr),120px,120px,120px,120px,120px,120px,120px,120px,120px] px-6 py-3.5 text-xs font-semibold text-slate-700 uppercase tracking-wider items-center">
                <div className="cursor-default">Invoice No</div>

                {/* Date Filter */}
                <div className="relative">
                  <button
                    onClick={() => setOpenDropdown(openDropdown === 'date' ? null : 'date')}
                    className="flex items-center gap-1 hover:text-slate-900 transition"
                  >
                    Date
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3"/></svg>
                  </button>
                  {openDropdown === 'date' && (
                    <div className="absolute top-full left-0 mt-1 bg-white border border-slate-300 rounded-xl shadow-xl z-30 min-w-[210px] py-1">
                      <div className="p-2 space-y-1 text-sm">
                        <button onClick={() => { setInvoiceDateFrom(''); setInvoiceDateTo(''); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg font-medium">All Dates</button>
                        <button onClick={() => { setInvoiceDateFrom(new Date().toISOString().split('T')[0]); setInvoiceDateTo(''); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg">Today</button>
                        <button onClick={() => { const d = new Date(); d.setDate(d.getDate() - 7); setInvoiceDateFrom(d.toISOString().split('T')[0]); setInvoiceDateTo(''); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg">Last 7 Days</button>
                        <button onClick={() => { setInvoiceDateFrom(''); setInvoiceDateTo(''); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg text-red-600">Clear Filter</button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Due Date Filter */}
                <div className="relative">
                  <button
                    onClick={() => setOpenDropdown(openDropdown === 'duedate' ? null : 'duedate')}
                    className="flex items-center gap-1 hover:text-slate-900 transition"
                  >
                    Due Date
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3"/></svg>
                  </button>
                  {openDropdown === 'duedate' && (
                    <div className="absolute top-full left-0 mt-1 bg-white border border-slate-300 rounded-xl shadow-xl z-30 min-w-[210px] py-1">
                      <div className="p-2 space-y-1 text-sm">
                        <button onClick={() => { setDueDateFrom(''); setDueDateTo(''); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg font-medium">All Due Dates</button>
                        <button onClick={() => { setDueDateFrom(new Date().toISOString().split('T')[0]); setDueDateTo(''); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg">Due Today</button>
                        <button onClick={() => { const d = new Date(); d.setDate(d.getDate() - 7); setDueDateFrom(d.toISOString().split('T')[0]); setDueDateTo(''); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg">Due in Last 7 Days</button>
                        <button onClick={() => { setDueDateFrom(''); setDueDateTo(''); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg text-red-600">Clear Filter</button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Voucher Number */}
                <div className="cursor-default truncate">Voucher No</div>

                {/* GL Posted */}
                <div className="text-center cursor-default">GL Posted</div>

                {/* Invoice Amount Filter */}
                <div className="relative text-right">
                  <button onClick={() => setOpenDropdown(openDropdown === 'invamt' ? null : 'invamt')} className="flex items-center justify-end gap-1 hover:text-slate-900 transition w-full">
                    Invoice Amt
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3"/></svg>
                  </button>
                  {openDropdown === 'invamt' && (
                    <div className="absolute top-full right-0 mt-1 bg-white border border-slate-300 rounded-xl shadow-xl z-30 min-w-[170px] p-2">
                      <div className="space-y-2 text-xs">
                        <input type="number" placeholder="Min inv" value={amountMinInvoice} onChange={(e) => setAmountMinInvoice(e.target.value)} className="w-full px-2 py-1 border border-slate-300 rounded-lg text-xs" />
                        <input type="number" placeholder="Max inv" value={amountMaxInvoice} onChange={(e) => setAmountMaxInvoice(e.target.value)} className="w-full px-2 py-1 border border-slate-300 rounded-lg text-xs" />
                        <button onClick={() => { setAmountMinInvoice(''); setAmountMaxInvoice(''); setOpenDropdown(null); }} className="w-full py-1 text-red-600 hover:bg-red-50 rounded-lg font-medium text-xs">Clear</button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Received Amount Filter */}
                <div className="relative text-right">
                  <button onClick={() => setOpenDropdown(openDropdown === 'rcvd' ? null : 'rcvd')} className="flex items-center justify-end gap-1 hover:text-slate-900 transition w-full">
                    Received
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3"/></svg>
                  </button>
                  {openDropdown === 'rcvd' && (
                    <div className="absolute top-full right-0 mt-1 bg-white border border-slate-300 rounded-xl shadow-xl z-30 min-w-[170px] p-2">
                      <div className="space-y-2 text-xs">
                        <input type="number" placeholder="Min received" value={amountMinReceived} onChange={(e) => setAmountMinReceived(e.target.value)} className="w-full px-2 py-1 border border-slate-300 rounded-lg text-xs" />
                        <input type="number" placeholder="Max received" value={amountMaxReceived} onChange={(e) => setAmountMaxReceived(e.target.value)} className="w-full px-2 py-1 border border-slate-300 rounded-lg text-xs" />
                        <button onClick={() => { setAmountMinReceived(''); setAmountMaxReceived(''); setOpenDropdown(null); }} className="w-full py-1 text-red-600 hover:bg-red-50 rounded-lg font-medium text-xs">Clear</button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Outstanding Amount Filter */}
                <div className="relative text-right">
                  <button onClick={() => setOpenDropdown(openDropdown === 'outst' ? null : 'outst')} className="flex items-center justify-end gap-1 hover:text-slate-900 transition w-full">
                    Outstanding
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3"/></svg>
                  </button>
                  {openDropdown === 'outst' && (
                    <div className="absolute top-full right-0 mt-1 bg-white border border-slate-300 rounded-xl shadow-xl z-30 min-w-[170px] p-2">
                      <div className="space-y-2 text-xs">
                        <input type="number" placeholder="Min outstanding" value={amountMinOutstanding} onChange={(e) => setAmountMinOutstanding(e.target.value)} className="w-full px-2 py-1 border border-slate-300 rounded-lg text-xs" />
                        <input type="number" placeholder="Max outstanding" value={amountMaxOutstanding} onChange={(e) => setAmountMaxOutstanding(e.target.value)} className="w-full px-2 py-1 border border-slate-300 rounded-lg text-xs" />
                        <button onClick={() => { setAmountMinOutstanding(''); setAmountMaxOutstanding(''); setOpenDropdown(null); }} className="w-full py-1 text-red-600 hover:bg-red-50 rounded-lg font-medium text-xs">Clear</button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Status Filter */}
                <div className="relative text-center">
                  <button onClick={() => setOpenDropdown(openDropdown === 'status' ? null : 'status')} className="flex items-center justify-center gap-1 hover:text-slate-900 transition mx-auto">
                    Status
                    <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24"><path stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M19 14l-7 7m0 0l-7-7m7 7V3"/></svg>
                  </button>
                  {openDropdown === 'status' && (
                    <div className="absolute top-full right-0 mt-1 bg-white border border-slate-300 rounded-xl shadow-xl z-30 min-w-[200px] py-1">
                      <div className="p-2 space-y-1 text-sm">
                        <button onClick={() => { setStatusFilter(''); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg font-medium">All Status</button>
                        <button onClick={() => { setStatusFilter('NOT RECEIVED'); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg">Not Received</button>
                        <button onClick={() => { setStatusFilter('PARTIALLY RECEIVED'); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg">Partially Received</button>
                        <button onClick={() => { setStatusFilter('RECEIVED'); setOpenDropdown(null); }} className="w-full text-left px-4 py-2 hover:bg-slate-100 rounded-lg">Received</button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Table Body */}
            {filteredInvoices.length === 0 ? (
              <div className="py-16 text-center text-slate-500 bg-slate-50/40">
                <p className="text-sm">No invoices match your filters</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 min-w-[1180px]">
                {filteredInvoices.map((inv, index) => (
                  <div
                    key={inv.id}
                    className={`grid grid-cols-[minmax(150px,2fr),120px,120px,120px,120px,120px,120px,120px,120px,120px] px-6 py-4 items-center hover:bg-blue-50/30 transition-colors text-sm ${
                      index % 2 === 0 ? 'bg-white' : 'bg-slate-50/20'
                    }`}
                  >
                    <div className="font-medium text-slate-900 truncate">{inv.sales_inv_no || '—'}</div>
                    <div className="text-slate-700">{formatDate(inv.invoice_date) || '—'}</div>
                    <div className="text-slate-700">{inv.due_date ? formatDate(inv.due_date) || '—' : '—'}</div>
                    <div className="text-slate-700 truncate" title={inv.voucher_number || ''}>
                      {inv.voucher_number || '—'}
                    </div>
                    <div className="text-center">
                      <span
                        className={`inline-block px-3 py-1 text-xs font-medium rounded-full border ${
                          inv.is_gl_posted
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-50 text-slate-500 border-slate-200'
                        }`}
                      >
                        {inv.is_gl_posted ? 'Posted' : 'Pending'}
                      </span>
                    </div>
                    <div className="text-right font-mono font-semibold text-slate-900">
                      {formatCurrency(Number(inv.final_amount ?? 0), false)}
                    </div>
                    <div className="text-right font-mono font-semibold text-emerald-700">
                      {formatCurrency(Number(inv.received_amount ?? 0), false)}
                    </div>
                    <div className="text-right font-mono font-bold text-red-700">
                      {formatCurrency(Number(inv.outstanding_amount ?? 0), false)}
                    </div>
                    <div className="text-center">
                      <span className={`inline-block px-4 py-1 text-xs font-medium rounded-full border ${getStatusColor(inv.payment_status)}`}>
                        {inv.payment_status || 'UNPAID'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Floating Action Buttons */}
      <div className="fixed bottom-6 right-6 z-30 flex flex-col gap-3 sm:flex-row sm:gap-4">
        <ActionButton
          onClick={() => setIsReceiveModalOpen(true)}
          icon={<Send size={16} />}
          label="Receive Payment"
          colorClass="bg-emerald-600 hover:bg-emerald-700"
        />

        <ActionButton
          onClick={() => setIsAdjustModalOpen(true)}
          icon={<TrendingUp size={16} />}
          label={`Adjust ${formatCurrency(parkedTotal)}`}
          colorClass="bg-indigo-600 hover:bg-indigo-700"
          disabled={!hasParkedMoney}
          title={
            hasParkedMoney
              ? 'Manually adjust parked funds to invoices'
              : 'No parked funds available'
          }
        />

        {onViewLedger && (
          <ActionButton
            onClick={() => onViewLedger(customerId!)}
            icon={<FileText size={16} />}
            label="View Ledger"
            colorClass="bg-slate-700 hover:bg-slate-800"
          />
        )}
      </div>

      {/* Modals */}
      {isReceiveModalOpen && customer && (
        <ReceivePaymentModalFinal
          customer={customer}
          isOpen={isReceiveModalOpen}
          onClose={() => setIsReceiveModalOpen(false)}
          onSuccess={() => { fetchCustomer(); }}
        />
      )}

      {isAdjustModalOpen && customer && (
        <AdjustmentModal
          customer={customer}
          invoices={invoices.filter((i) => Number(i.outstanding_amount) > 0)}
          parkedTotal={parkedTotal}
          onClose={() => setIsAdjustModalOpen(false)}
          onSuccess={() => {
            fetchCustomer();
            toast.success('Adjustment completed successfully!');
          }}
        />
      )}
    </div>
  );
};

// ────────────────────────────────────────────────────────────────
// Adjustment Modal
// ────────────────────────────────────────────────────────────────
interface AdjustmentModalProps {
  customer: Customer;
  invoices: Invoice[];
  parkedTotal: number;
  onClose: () => void;
  onSuccess: () => void;
}

// ────────────────────────────────────────────────────────────────
// Adjustment Modal - FIXED with better error handling
// ────────────────────────────────────────────────────────────────
const AdjustmentModal: React.FC<AdjustmentModalProps> = ({
  customer,
  invoices,
  parkedTotal,
  onClose,
  onSuccess,
}) => {
  const [fromType, setFromType] = useState<'ADVANCE' | 'ON_ACCOUNT'>('ON_ACCOUNT');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [remarks, setRemarks] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const STORAGE_KEY = 'user';

  function getStoredUser(): { company_key?: string; username?: string; name?: string; email?: string } | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      // adjust this path to match your actual stored shape, e.g. parsed.company?.company_key
      return {
        company_key: parsed?.company?.company_key ?? parsed?.company_key,
        username: parsed?.username,
        name: parsed?.name,
        email: parsed?.email,
      };
    } catch {
      return null;
    }
  }

  const available = fromType === 'ADVANCE'
    ? Number(customer.advance_amount ?? 0)
    : Number(customer.on_account_amount ?? 0);

  const selectedInvoice = useMemo(() => {
    if (!selectedInvoiceId) return null;
    return invoices.find((inv) => 
      String(inv.invoice_state_id ?? inv.id) === selectedInvoiceId
    );
  }, [selectedInvoiceId, invoices]);

  const maxPossible = selectedInvoice
    ? Math.min(available, Number(selectedInvoice.outstanding_amount ?? 0))
    : available;

  const numericAmount = Number(amount || 0);

  const canSubmit = !submitting &&
    selectedInvoiceId !== '' &&
    selectedInvoice !== null &&
    numericAmount > 0 &&
    numericAmount <= maxPossible;

    const handleSubmit = async () => {
      if (!canSubmit || !selectedInvoice) {
        return toast.error('Please select an invoice and valid amount');
      }

      const storedUser = getStoredUser();
      const companyKey = storedUser?.company_key;
      const performedBy = storedUser?.username || storedUser?.email || storedUser?.name;

      if (!companyKey) {
        return toast.error('Missing company information — please log in again.');
      }

      setSubmitting(true);
      const toastId = toast.loading('Processing adjustment...');

      try {
        const invoiceStateId = selectedInvoice.invoice_state_id
          ? Number(selectedInvoice.invoice_state_id)
          : Number(selectedInvoice.id);

        await api.post('/ar/manual-adjust', {
          client_id: Number(customer.id),
          invoice_state_id: invoiceStateId,
          amount: numericAmount,
          from_type: fromType,
          company_key: companyKey,
          created_by: performedBy,          // ← NEW
          remarks: remarks.trim() || undefined,
        });

        toast.success('Adjustment completed successfully!', { id: toastId });
        onSuccess();
        onClose();
      } catch (err: any) {
        const errorMessage = parseErrorDetail(err, 'Failed to process adjustment');
        toast.error(errorMessage, { id: toastId });
      } finally {
        setSubmitting(false);
      }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-3xl shadow-2xl max-w-lg w-full overflow-hidden">
        <div className="p-6 border-b">
          <h2 className="text-xl font-bold">Manual Adjustment</h2>
          <p className="text-sm text-slate-600 mt-1">
            Move parked funds ({formatCurrency(parkedTotal)}) to invoices
          </p>
        </div>

        <div className="p-6 space-y-6">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Source of Funds</label>
            <select
              value={fromType}
              onChange={(e) => {
                setFromType(e.target.value as 'ADVANCE' | 'ON_ACCOUNT');
                setSelectedInvoiceId('');
                setAmount('');
              }}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ON_ACCOUNT">
                On Account ({formatCurrency(customer.on_account_amount)})
              </option>
              <option value="ADVANCE">
                Advance ({formatCurrency(customer.advance_amount)})
              </option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Target Invoice <span className="text-xs text-slate-500">(only open invoices shown)</span>
            </label>
            <select
              value={selectedInvoiceId}
              onChange={(e) => setSelectedInvoiceId(e.target.value)}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">— Select Invoice —</option>
              {invoices.map((inv) => {
                const val = String(inv.invoice_state_id ?? inv.id);
                return (
                  <option key={val} value={val}>
                    {inv.sales_inv_no} • Outstanding: {formatCurrency(Number(inv.outstanding_amount), false)}
                  </option>
                );
              })}
            </select>

            {selectedInvoice && (
              <p className="mt-1 text-emerald-600 text-sm">
                ✓ Selected: {selectedInvoice.sales_inv_no}
              </p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Amount to Adjust</label>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`Max: ${maxPossible.toFixed(2)}`}
              min="0.01"
              step="0.01"
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono"
            />
            <p className="text-xs text-slate-500 mt-1.5">
              Available: {available.toLocaleString('en-US', { minimumFractionDigits: 2 })} • 
              Max: {maxPossible.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">Remarks (optional)</label>
            <textarea
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              rows={2}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
              placeholder="Reason for manual adjustment..."
            />
          </div>
        </div>

        <div className="px-6 py-4 border-t flex justify-end gap-3">
          <button
            onClick={onClose}
            disabled={submitting}
            className="px-5 py-2.5 border border-slate-300 rounded-lg hover:bg-slate-50 transition disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!canSubmit}
            className={`px-6 py-2.5 rounded-lg text-white transition min-w-[140px] flex items-center justify-center gap-2 ${
              canSubmit ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-indigo-300 cursor-not-allowed'
            }`}
          >
            {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
            {submitting ? 'Processing...' : 'Apply Adjustment'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ARCustomerDetails;