// frontend/src/features/ar/ARClientsPage.tsx
import { useState, useMemo, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Eye, Send, Search, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import {
  formatCurrency,
  // getAgingBucketColor,
  // getAgingBucketLabel,
} from '../../lib/ar-utils';
import { useFiscalPeriod } from '../../context/FiscalPeriodContext';
import api from '../../lib/api';

import { ARCustomer as ARCustomerType } from '../../types/ar.types';
import { toast } from 'react-hot-toast';
import { ReceivePaymentModalFinal } from './ReceivePaymentModalFinal';

// Local row type
type ARCustomer = {
  id: string;
  name: string;
  code?: string;
  creditLimit: number;
  totalOutstanding: number;
  openInvoices?: number;
  hasOverdue?: boolean;
  overdueStatus?: string;
  currency?: string;
  debitTotal: number;
  creditTotal: number;
  unallocated_amount: number;
  credit_days?: number;
  type?: string;
  agingStatus?: string;
  client_id?: number;
};

interface ARClientsPageProps {
  onReceivePayment?: (customer: ARCustomer) => void;
  onViewLedger?: (customerId: string) => void;
  onViewDetails?: (customerId: string) => void;
}

// Wider columns optimized for accounting (amounts fully visible)
const GRID_COLS = 'grid grid-cols-[minmax(190px,2fr),80px,160px,160px,120px,120px,160px,60px,90px]';

export const ARClientsPage: React.FC<ARClientsPageProps> = ({
  onReceivePayment,
  onViewLedger,
  onViewDetails,
}) => {
  const navigate = useNavigate();
  const { currentFiscalPeriod } = useFiscalPeriod();
  const [customers, setCustomers] = useState<ARCustomer[]>([]);
  const prevCustomersRef = useRef<ARCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  // const [agingFilter, setAgingFilter] = useState<string>('all');
  const [sortColumn, setSortColumn] = useState<'name' | 'outstanding' | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc' | null>(null);

  const [selectedCustomerForPayment, setSelectedCustomerForPayment] = useState<ARCustomer | null>(null);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);

  const openReceivePaymentModal = (customer: ARCustomer) => {
    setSelectedCustomerForPayment(customer);
    setIsPaymentModalOpen(true);
  };

  const closeReceivePaymentModal = () => {
    setIsPaymentModalOpen(false);
  };

  const handlePaymentSuccess = () => {
    setIsPaymentModalOpen(false);
    toast.success('Payment recorded successfully');
    // Refetch after payment
    window.location.reload(); // Simple way - you can improve this later
  };

  // Fetch customers
  useEffect(() => {
    const fetchCustomers = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await api.get('/ar/customers');
        const data: ARCustomer[] = response.data;

        // Fetch aging data
        // let agingMap: { [key: number]: string } = {};
        // try {
        //   const agingResponse = await api.get('/ar/aging/customers');
        //   const agingData = agingResponse.data || [];
        //   agingMap = agingData.reduce((acc: any, aging: any) => {
        //     acc[aging.client_id] =
        //       aging.amount_90plus > 0 ? '90+' :
        //       aging.amount_61_90 > 0 ? '61-90' :
        //       aging.amount_31_60 > 0 ? '31-60' : '0-30';
        //     return acc;
        //   }, {});
        // } catch (err) {
        //   console.error('Failed to fetch aging data:', err);
        // }

        const enriched = data.map((c) => ({
          ...c,
          code: c.code || c.id?.padStart(6, '0') || '—',
          debitTotal: Number(c.debitTotal ?? 0),
          creditTotal: Number(c.creditTotal ?? 0),
          unallocatedAmount: Number(c.unallocated_amount ?? 0),
          totalOutstanding: Number(c.totalOutstanding ?? 0),
          openInvoicesCount: Number(c.openInvoices ?? 0),
          // agingStatus: agingMap[c.id] || '0-30',
          hasOverdue: !!c.hasOverdue,
        }));

        setCustomers(enriched);
        prevCustomersRef.current = enriched;
      } catch (err) {
        console.error('Failed to load customers:', err);
        setError('Failed to load debtors. Please try again later.');
      } finally {
        setLoading(false);
      }
    };

    fetchCustomers();
  }, [currentFiscalPeriod]);

  // Filter & sort
  const filteredCustomers = useMemo(() => {
    let result = [...customers];

    if (search.trim()) {
      const lower = search.toLowerCase();
      result = result.filter(
        (c) =>
          c.name.toLowerCase().includes(lower) ||
          (c.code || '').toLowerCase().includes(lower)
      );
    }

    // if (agingFilter !== 'all') {
    //   result = result.filter((c) => c.agingStatus === agingFilter);
    // }

    return result;
  }, [customers, search, /*agingFilter*/]);

  const sortedCustomers = useMemo(() => {
    if (!sortColumn || !sortDirection) return filteredCustomers;

    return [...filteredCustomers].sort((a, b) => {
      if (sortColumn === 'name') {
        const aVal = a.name.toLowerCase();
        const bVal = b.name.toLowerCase();
        return sortDirection === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      } else {
        const aVal = a.totalOutstanding || 0;
        const bVal = b.totalOutstanding || 0;
        return sortDirection === 'asc' ? aVal - bVal : bVal - aVal;
      }
    });
  }, [filteredCustomers, sortColumn, sortDirection]);

  // Totals
  const totals = useMemo(
    () => ({
      creditLimit: sortedCustomers.reduce((sum, c) => sum + (c.creditLimit || 0), 0),
      debit: sortedCustomers.reduce((sum, c) => sum + (c.debitTotal || 0), 0),
      credit: sortedCustomers.reduce((sum, c) => sum + (c.creditTotal || 0), 0),
      unallocated: sortedCustomers.reduce((sum, c) => sum + (c.unallocatedAmount || 0), 0),
      outstanding: sortedCustomers.reduce((sum, c) => sum + (c.totalOutstanding || 0), 0),
      openInvoices: sortedCustomers.reduce((sum, c) => sum + (c.openInvoicesCount || 0), 0),
    }),
    [sortedCustomers]
  );

  const exportCSV = () => {
    const headers = ['Debtor', 'Code', 'Credit Limit', 'Debit', 'Credit', 'Unallocated', 'Outstanding', 'Open Invoices', 'Aging'];
    const rows = sortedCustomers.map((c) => [
      c.name,
      c.code || '',
      c.creditLimit.toFixed(2),
      (c.debitTotal || 0).toFixed(2),
      (c.creditTotal || 0).toFixed(2),
      (c.unallocatedAmount || 0).toFixed(2),
      (c.totalOutstanding || 0).toFixed(2),
      c.openInvoicesCount || 0,
      getAgingBucketLabel(c.agingStatus || '0-30'),
    ]);

    const csv = [headers, ...rows].map((row) => row.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `receivables-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="flex flex-col h-full items-center justify-center text-slate-500">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500 mb-4"></div>
        <p>Loading debtors...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col h-full items-center justify-center text-red-600 p-6 text-center">
        <AlertCircle size={48} className="mb-4" />
        <h3 className="text-lg font-semibold mb-2">Failed to load data</h3>
        <p className="mb-4">{error}</p>
        <button
          onClick={() => window.location.reload()}
          className="px-4 py-2 bg-blue-600 text-white rounded hover:bg-blue-700 transition"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white text-sm">
      {/* Control Bar */}
      <div className="border-b border-slate-200 bg-slate-50/70 px-5 py-2.5 flex items-center gap-4 flex-shrink-0">
        <div className="flex-1 max-w-md relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Debtor name, code..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-4 py-1.5 bg-white border border-slate-300 rounded text-sm focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500"
          />
        </div>

        {/* <div className="min-w-[160px]">
          <select
            value={agingFilter}
            onChange={(e) => setAgingFilter(e.target.value)}
            className="w-full px-3 py-1.5 bg-white border border-slate-300 rounded text-sm focus:outline-none focus:border-blue-500"
          >
            <option value="all">All Aging</option>
            <option value="0-30">Current (0-30)</option>
            <option value="31-60">31-60 days</option>
            <option value="61-90">61-90 days</option>
            <option value="90+">Over 90 days</option>
          </select>
        </div> */}

        <button
          onClick={exportCSV}
          className="ml-auto flex items-center gap-1.5 px-3 py-1.5 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded hover:bg-emerald-100 transition text-sm font-medium"
          disabled={filteredCustomers.length === 0}
        >
          <Download size={15} />
          Export CSV
        </button>
      </div>

      {/* Totals Strip */}
      <div className="bg-slate-50 border-b border-slate-200 px-5 py-2.5 flex items-center gap-8 text-sm flex-shrink-0">
        <div>
          <span className="text-slate-500 mr-1.5">Total Credit Limit:</span>
          <span className="font-medium text-slate-700">{formatCurrency(totals.creditLimit)}</span>
        </div>
        <div>
          <span className="text-slate-500 mr-1.5">Total Debit:</span>
          <span className="font-medium text-red-700">{formatCurrency(totals.debit)}</span>
        </div>
        <div>
          <span className="text-slate-500 mr-1.5">Total Credit:</span>
          <span className="font-medium text-emerald-700">{formatCurrency(totals.credit)}</span>
        </div>
        <div>
          <span className="text-slate-500 mr-1.5">Unallocated:</span>
          <span className="font-medium text-blue-700">{formatCurrency(totals.unallocated)}</span>
        </div>
        <div>
          <span className="text-slate-500 mr-1.5">Outstanding:</span>
          <span className="font-bold text-slate-900">{formatCurrency(totals.outstanding)}</span>
        </div>
        <div className="ml-auto text-slate-500 text-xs">
          Showing {filteredCustomers.length} of {customers.length}
        </div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-hidden flex flex-col">
        {/* Header */}
        <div className="bg-slate-100 border-b border-slate-300 sticky top-0 z-10">
          <div className={`${GRID_COLS} text-xs font-semibold text-slate-600 uppercase tracking-wide`}>
            <div
              className="px-5 py-3 cursor-pointer select-none group"
              onClick={() => {
                if (sortColumn === 'name') {
                  if (sortDirection === 'asc') setSortDirection('desc');
                  else if (sortDirection === 'desc') { setSortColumn(null); setSortDirection(null); }
                  else setSortDirection('asc');
                } else { setSortColumn('name'); setSortDirection('asc'); }
              }}
            >
              Debtor Name
              {sortColumn === 'name' && (sortDirection === 'asc' ? <ChevronUp className="inline w-3 h-3 ml-1" /> : <ChevronDown className="inline w-3 h-3 ml-1" />)}
            </div>
            <div className="px-3 py-3 text-center">Code</div>
            <div className="px-3 py-3 text-right">Credit Limit</div>
            <div className="px-3 py-3 text-right">Debit</div>
            <div className="px-3 py-3 text-right">Credit</div>
            <div className="px-3 py-3 text-right">Unallocated</div>
            <div
              className="px-3 py-3 text-right font-semibold text-slate-800 cursor-pointer select-none group"
              onClick={() => {
                if (sortColumn === 'outstanding') {
                  if (sortDirection === 'asc') setSortDirection('desc');
                  else if (sortDirection === 'desc') { setSortColumn(null); setSortDirection(null); }
                  else setSortDirection('asc');
                } else { setSortColumn('outstanding'); setSortDirection('asc'); }
              }}
            >
              Outstanding
              {sortColumn === 'outstanding' && (sortDirection === 'asc' ? <ChevronUp className="inline w-3 h-3 ml-1" /> : <ChevronDown className="inline w-3 h-3 ml-1" />)}
            </div>
            <div className="px-3 py-3 text-center">Open</div>
            {/* <div className="px-3 py-3 text-center">Aging</div> */}
            <div className="px-3 py-3 text-center">Actions</div>
          </div>
        </div>

        {/* Rows */}
        <div className="flex-1 overflow-auto">
          {sortedCustomers.length === 0 ? (
            <div className="p-12 text-center text-slate-500">
              {customers.length === 0 ? 'No debtors found' : 'No debtors match the current filters'}
            </div>
          ) : (
            sortedCustomers.map((customer) => (
              <div
                key={customer.id}
                className={`${GRID_COLS} items-center border-b border-slate-100 hover:bg-slate-50/70 transition py-0.5`}
              >
                <div className="px-5 py-3">
                  <span className="font-medium text-slate-900">{customer.name}</span>
                </div>

                <div className="px-3 py-3 text-center font-mono text-slate-600">
                  {customer.code || '-'}
                </div>

                <div className="px-3 py-3 text-right font-mono text-slate-700" title={formatCurrency(customer.creditLimit, false)}>
                  {formatCurrency(customer.creditLimit, false)}
                </div>

                <div className="px-3 py-3 text-right font-mono text-red-700" title={formatCurrency(customer.debitTotal || 0, false)}>
                  {formatCurrency(customer.debitTotal || 0, false)}
                </div>

                <div className="px-3 py-3 text-right font-mono text-emerald-700" title={formatCurrency(customer.creditTotal || 0, false)}>
                  {formatCurrency(customer.creditTotal || 0, false)}
                </div>

                <div className="px-3 py-3 text-right font-mono text-blue-700" title={formatCurrency(customer.unallocatedAmount || 0, false)}>
                  {formatCurrency(customer.unallocatedAmount || 0, false)}
                </div>

                <div className="px-3 py-3 text-right font-bold text-slate-900 font-mono" title={formatCurrency(customer.totalOutstanding || 0, false)}>
                  {formatCurrency(customer.totalOutstanding || 0, false)}
                </div>

                <div className="px-3 py-3 text-center font-medium text-slate-700">
                  {customer.openInvoicesCount || 0}
                </div>

                {/* <div className="px-3 py-3 text-center">
                  <span
                    className={`inline-block px-2.5 py-0.5 text-xs font-medium rounded-full ${getAgingBucketColor(
                      customer.agingStatus || '0-30'
                    )}`}
                  >
                    {getAgingBucketLabel(customer.agingStatus || '0-30')}
                  </span>
                </div> */}

                <div className="px-3 py-3 flex justify-center gap-3 text-slate-500">
                  <button
                    onClick={() => {
                      const numericId = customer.client_id ?? Number(customer.id);
                      if (isNaN(numericId)) {
                        toast.error('Invalid customer ID – please contact support');
                        return;
                      }
                      onViewDetails?.(numericId.toString());
                      navigate(`/receivables/customers/${numericId}`);
                    }}
                    title="View details"
                    className="hover:text-blue-600 transition"
                  >
                    <Eye size={16} />
                  </button>

                  <button
                    onClick={() => {
                      openReceivePaymentModal(customer);
                      onReceivePayment?.(customer);
                    }}
                    title="Generate Receipt"
                    className="hover:text-emerald-600 transition"
                  >
                    <Send size={16} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer Totals */}
        <div className="bg-slate-100 border-t-2 border-slate-800 sticky bottom-0 z-10">
          <div className={`${GRID_COLS} text-sm font-medium`}>
            <div className="px-5 py-3 font-semibold text-slate-900">TOTAL</div>
            { <div className="px-3 py-3" /> }

            <div className="px-3 py-3 text-right font-mono text-slate-800" title={formatCurrency(totals.creditLimit, false)}>
              {formatCurrency(totals.creditLimit, false)}
            </div>

            <div className="px-3 py-3 text-right font-mono text-red-800" title={formatCurrency(totals.debit, false)}>
              {formatCurrency(totals.debit, false)}
            </div>

            <div className="px-3 py-3 text-right font-mono text-emerald-800" title={formatCurrency(totals.credit, false)}>
              {formatCurrency(totals.credit, false)}
            </div>

            <div className="px-3 py-3 text-right font-mono text-blue-800" title={formatCurrency(totals.unallocated, false)}>
              {formatCurrency(totals.unallocated, false)}
            </div>

            <div className="px-3 py-3 text-right font-bold font-mono text-slate-950" title={formatCurrency(totals.outstanding, false)}>
              {formatCurrency(totals.outstanding, false)}
            </div>

            <div className="px-3 py-3 text-center font-semibold text-slate-900">
              {totals.openInvoices}
            </div>

            <div className="px-3 py-3" />
            <div className="px-3 py-3" />
          </div>
        </div>
      </div>

      <ReceivePaymentModalFinal
        customer={selectedCustomerForPayment}
        isOpen={isPaymentModalOpen}
        onClose={closeReceivePaymentModal}
        onSuccess={handlePaymentSuccess}
      />
    </div>
  );
};

export default ARClientsPage;