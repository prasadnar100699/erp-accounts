// frontend/src/features/ar/ARCustomerDetails.tsx
import { useState, useEffect } from 'react';
import { 
  ArrowLeft, 
  AlertCircle, 
  Loader2, 
  Send, 
  FileText, 
  TrendingUp,
  Info
} from 'lucide-react';
import { formatDate, getStatusColor } from '../../lib/ar-utils';
import { getCustomerDetail } from '../../lib/api';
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
  lastPaymentDate?: string;
}

interface Invoice {
  id: string;
  sales_inv_no: string;
  invoice_date: string;
  due_date: string;
  final_amount: number;
  received_amount: number;
  outstanding_amount: number;
  payment_status: string;
}

interface CustomerDetailsProps {
  customerId: string;
  onBack?: () => void;
  onViewLedger?: (customerId: string) => void;
}

// ────────────────────────────────────────────────────────────────
// Component
// ────────────────────────────────────────────────────────────────
const ARCustomerDetails: React.FC<CustomerDetailsProps> = ({
  customerId,
  onBack,
  onViewLedger,
}) => {
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [isAdjustModalOpen, setIsAdjustModalOpen] = useState(false);

  const fetchCustomer = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await getCustomerDetail(customerId);
      if (!data?.debtor) throw new Error('Debtor data missing');
      
      setCustomer(data.debtor);
      setInvoices(data.invoices || []);
    } catch (err: any) {
      setError(err.response?.data?.detail || err.message || 'Failed to load debtor details');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (customerId) fetchCustomer();
  }, [customerId]);

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-slate-500">
          <Loader2 className="h-10 w-10 animate-spin" />
          <p>Loading debtor details...</p>
        </div>
      </div>
    );
  }

  if (error || !customer) {
    return (
      <div className="flex h-full items-center justify-center text-red-600 bg-slate-50">
        <div className="text-center max-w-md px-6">
          <AlertCircle size={48} className="mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">Debtor not found</h2>
          <p className="text-sm mb-6">{error || 'The requested debtor could not be loaded.'}</p>
          {onBack && (
            <button
              onClick={onBack}
              className="px-6 py-2.5 bg-slate-700 text-white rounded-md hover:bg-slate-800 transition"
            >
              ← Back to List
            </button>
          )}
        </div>
      </div>
    );
  }

  // Derived values
  const outstanding = Number(customer.outstanding || 0);
  const onAccount   = Number(customer.on_account_amount || 0);
  const advance     = Number(customer.advance_amount || 0);
  const totalReceived = Number(customer.creditTotal || 0);

  const netReceivable = outstanding - onAccount - advance;
  const netColor = 
    netReceivable <= 0 ? 'text-emerald-700' :
    netReceivable < 5000 ? 'text-amber-700' :
    'text-red-700';

  const parkedTotal = onAccount + advance;
  const hasParkedMoney = parkedTotal > 0;

  const creditUtilization = customer.credit_limit > 0 
    ? Math.min(100, Math.max(0, (outstanding / customer.credit_limit) * 100))
    : 0;

  const utilColor = 
    creditUtilization > 90 ? 'bg-red-500' :
    creditUtilization > 70 ? 'bg-amber-500' :
    'bg-emerald-500';

  // ────────────────────────────────────────────────────────────────
  // Render
  // ────────────────────────────────────────────────────────────────
  return (
    <div className="flex flex-col h-full bg-white text-[13px]">
      {/* Sticky Header */}
      <div className="sticky top-0 z-20 border-b border-slate-200 bg-white px-5 py-3 shadow-sm flex-shrink-0">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {onBack && (
              <button 
                onClick={onBack} 
                className="p-2 hover:bg-slate-100 rounded-full transition"
                title="Back to customers list"
              >
                <ArrowLeft size={18} className="text-slate-600" />
              </button>
            )}
            <div>
              <h1 className="text-xl font-bold text-slate-900 truncate max-w-[300px]">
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
            <div className="text-2xl font-bold text-red-700">
              {outstanding.toLocaleString('en-US', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-xs text-slate-500 mt-1">
              Outstanding • Last payment: {formatDate(customer.lastPaymentDate) || '—'}
            </div>
          </div>
        </div>

        {/* Metadata + Utilization */}
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-600">
          <div>
            <span className="font-medium">Credit Limit:</span>{' '}
            {customer.credit_limit?.toLocaleString() || '—'}
          </div>
          <div className="max-w-[260px] truncate">
            {customer.address || 'No address available'}
          </div>
        </div>

        <div className="mt-3">
          <div className="flex justify-between text-xs text-slate-500 mb-1">
            <span>Credit Utilization</span>
            <span>{creditUtilization.toFixed(1)}%</span>
          </div>
          <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
            <div 
              className={`h-full transition-all ${utilColor}`} 
              style={{ width: `${creditUtilization}%` }} 
            />
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className="flex-1 overflow-y-auto px-5 py-6 space-y-6">
        {/* Summary Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-4">
          <SummaryCard label="Outstanding" value={outstanding} color="text-red-700" />
          <SummaryCard label="On Account" value={onAccount} color="text-blue-700" />
          <SummaryCard label="Advance" value={advance} color="text-purple-700" />
          <SummaryCard label="Net Receivable" value={netReceivable} color={netColor} />
          <SummaryCard label="Total Received" value={totalReceived} color="text-emerald-700" />
        </div>

        {/* Invoices Section */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold text-slate-900 flex items-center gap-3">
              Invoices ({invoices.length})
              {hasParkedMoney && (
                <span className="text-sm font-medium px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full border border-emerald-200">
                  {parkedTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })} available
                </span>
              )}
            </h2>
          </div>

          <div className="border border-slate-200 rounded-xl overflow-hidden shadow-sm bg-white">
            {/* Table Header */}
            <div className="bg-gradient-to-r from-slate-50 to-slate-100 border-b border-slate-200 sticky top-0 z-10">
              <div className="grid grid-cols-[minmax(180px,2.5fr),120px,120px,130px,130px,130px,160px] px-6 py-3.5 text-xs font-semibold text-slate-700 uppercase tracking-wider">
                <div className="pl-1">Invoice No</div>
                <div>Date</div>
                <div>Due Date</div>
                <div className="text-right">Invoice Amt</div>
                <div className="text-right">Received</div>
                <div className="text-right">Outstanding</div>
                <div className="text-center">Status</div>
              </div>
            </div>

            {/* Table Body */}
            {invoices.length === 0 ? (
              <div className="py-16 text-center text-slate-500 bg-slate-50/40">
                No invoices found for this customer
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {invoices.map((inv, index) => (
                  <div 
                    key={inv.id}
                    className={`grid grid-cols-[minmax(180px,2.5fr),120px,120px,130px,130px,130px,160px] px-6 py-4 items-center hover:bg-blue-50/30 transition-colors text-sm ${
                      index % 2 === 0 ? 'bg-white' : 'bg-slate-50/20'
                    }`}
                  >
                    <div className="font-medium text-slate-900 truncate">
                      {inv.sales_inv_no || '—'}
                    </div>
                    <div className="text-slate-700">
                      {formatDate(inv.invoice_date) || '—'}
                    </div>
                    <div className="text-slate-700">
                      {formatDate(inv.due_date) || '—'}
                    </div>
                    <div className="text-right font-mono font-semibold text-slate-900">
                      {Number(inv.final_amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-right font-mono font-semibold text-emerald-700">
                      {Number(inv.received_amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-right font-mono font-bold text-red-700">
                      {Number(inv.outstanding_amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                    <div className="text-center">
                      <span 
                        className={`inline-block px-4 py-1 text-xs font-medium rounded-full border ${getStatusColor(inv.payment_status)}`}
                      >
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
          color="bg-emerald-600 hover:bg-emerald-700"
        />

        <ActionButton
          onClick={() => setIsAdjustModalOpen(true)}
          icon={<TrendingUp size={16} />}
          label={`Adjust ${parkedTotal.toLocaleString('en-US', { minimumFractionDigits: 2 })}`}
          color="bg-indigo-600 hover:bg-indigo-700"
          disabled={!hasParkedMoney}
          title={hasParkedMoney ? "Manually adjust on-account/advance to invoices" : "No parked funds available"}
        />

        <ActionButton
          onClick={() => onViewLedger?.(customerId)}
          icon={<FileText size={16} />}
          label="View Ledger"
          color="bg-slate-700 hover:bg-slate-800"
        />
      </div>

      {/* Modals */}
      {isReceiveModalOpen && (
        <ReceivePaymentModalFinal
          customer={customer}
          isOpen={isReceiveModalOpen}
          onClose={() => setIsReceiveModalOpen(false)}
          onSuccess={() => {
            fetchCustomer();
            // toast.success("Payment recorded successfully!");
            alert("Payment recorded successfully!"); // ← replace with real toast
          }}
        />
      )}

      {isAdjustModalOpen && (
        <AdjustmentModal
          customer={customer}
          invoices={invoices.filter(i => Number(i.outstanding_amount) > 0)}
          parkedTotal={parkedTotal}
          onClose={() => setIsAdjustModalOpen(false)}
          onSuccess={() => {
            fetchCustomer();
            // toast.success("Adjustment completed successfully!");
            alert("Adjustment completed successfully!"); // ← replace with real toast
          }}
        />
      )}
    </div>
  );
};

// ────────────────────────────────────────────────────────────────
// Reusable Components
// ────────────────────────────────────────────────────────────────
const SummaryCard = ({ label, value, color }: { 
  label: string; 
  value: number; 
  color: string 
}) => (
  <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-sm">
    <p className="text-[11px] text-slate-600 mb-1">{label}</p>
    <p className={`text-2xl font-bold ${color}`}>
      {value.toLocaleString('en-US', { minimumFractionDigits: 2 })}
    </p>
  </div>
);

const ActionButton = ({ 
  onClick, 
  icon, 
  label, 
  color, 
  disabled = false,
  title 
}: { 
  onClick: () => void; 
  icon: React.ReactNode; 
  label: string; 
  color: string; 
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
        : `${color} text-white hover:opacity-90`
    }`}
  >
    {icon}
    {label}
  </button>
);

// ────────────────────────────────────────────────────────────────
// Placeholder Adjustment Modal (extract to separate file later)
// ────────────────────────────────────────────────────────────────
interface AdjustmentModalProps {
  customer: Customer;
  invoices: Invoice[];
  parkedTotal: number;
  onClose: () => void;
  onSuccess: () => void;
}

const AdjustmentModal: React.FC<AdjustmentModalProps> = ({
  customer,
  invoices,
  parkedTotal,
  onClose,
  onSuccess
}) => {
  const [fromType, setFromType] = useState<'ADVANCE' | 'ON_ACCOUNT'>('ON_ACCOUNT');
  const [selectedInvoiceId, setSelectedInvoiceId] = useState<string>('');
  const [amount, setAmount] = useState<string>('');
  const [remarks, setRemarks] = useState('');

  const available = fromType === 'ADVANCE' 
    ? customer.advance_amount 
    : customer.on_account_amount;

  const selectedInvoice = invoices.find(i => i.id === selectedInvoiceId);
  const maxPossible = selectedInvoice 
    ? Math.min(available, Number(selectedInvoice.outstanding_amount || 0))
    : available;

  const handleSubmit = async () => {
    const adjAmount = Number(amount);
    if (!adjAmount || adjAmount <= 0) {
      alert("Please enter a valid amount");
      return;
    }
    if (adjAmount > maxPossible) {
      alert(`Cannot adjust more than ${maxPossible.toFixed(2)}`);
      return;
    }
    if (!selectedInvoiceId) {
      alert("Please select an invoice");
      return;
    }

    try {
      // TODO: Call real API endpoint
      // await api.post('/ar/manual-adjust', {
      //   client_id: customer.id,
      //   company_key: "ABC", // ← get from context or customer
      //   invoice_state_id: selectedInvoiceId,
      //   amount: adjAmount,
      //   from_type: fromType,
      //   remarks
      // });

      console.log("Adjustment submitted:", {
        client_id: customer.id,
        invoice: selectedInvoice?.sales_inv_no,
        amount: adjAmount,
        from: fromType,
        remarks
      });

      onSuccess();
      onClose();
    } catch (err) {
      alert("Failed to process adjustment");
      console.error(err);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto">
        <div className="p-6 border-b">
          <h2 className="text-xl font-bold text-slate-900">
            Manual Adjustment
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Move parked funds to reduce invoice outstanding
          </p>
        </div>

        <div className="p-6 space-y-6">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Source of Funds
            </label>
            <select
              value={fromType}
              onChange={(e) => setFromType(e.target.value as 'ADVANCE' | 'ON_ACCOUNT')}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
            >
              <option value="ON_ACCOUNT">On Account ({customer.on_account_amount.toLocaleString()})</option>
              <option value="ADVANCE">Advance ({customer.advance_amount.toLocaleString()})</option>
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2 flex items-center gap-2">
              Target Invoice
              <span className="text-xs text-slate-500">(only open invoices shown)</span>
            </label>
            <select
              value={selectedInvoiceId}
              onChange={(e) => setSelectedInvoiceId(e.target.value)}
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500"
            >
              <option value="">— Select Invoice —</option>
              {invoices.map(inv => (
                <option key={inv.id} value={inv.id}>
                  {inv.sales_inv_no} • Outstanding: {Number(inv.outstanding_amount).toLocaleString()}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Amount to Adjust
            </label>
            <input
              type="number"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder={`Max: ${maxPossible.toFixed(2)}`}
              min="0"
              step="0.01"
              className="w-full px-4 py-2.5 border border-slate-300 rounded-lg focus:ring-2 focus:ring-indigo-500 font-mono"
            />
            <p className="text-xs text-slate-500 mt-1.5">
              Available: {available.toLocaleString()} • Max for selected invoice: {maxPossible.toLocaleString()}
            </p>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-2">
              Narattion (optional)
            </label>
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
            className="px-5 py-2.5 border border-slate-300 rounded-lg hover:bg-slate-50 transition"
          >
            Cancel
          </button>
          <button
            onClick={handleSubmit}
            disabled={!amount || !selectedInvoiceId}
            className="px-6 py-2.5 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 transition disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Apply Adjustment
          </button>
        </div>
      </div>
    </div>
  );
};

export default ARCustomerDetails;