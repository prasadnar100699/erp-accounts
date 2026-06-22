// frontend/src/features/ar/ARClientsPage.tsx
import { useState, useMemo, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Eye, Send, FileText, Search, ChevronDown, ChevronUp, AlertCircle } from 'lucide-react';
import {
  formatCurrency,
  getAgingBucketColor,
  getAgingBucketLabel,
  sortCustomersByOutstanding,
  sortCustomersByName,
} from '../../lib/ar-utils';

import { ARCustomer as ARCustomerType } from '../../types/ar.types';

// Local row type – matches exactly what the API returns + some derived fields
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
  agingStatus?: string; // derived
};

interface ARClientsPageProps {
  onReceivePayment?: (customer: ARCustomer) => void;
  onViewLedger?: (customerId: string) => void;
  onViewDetails?: (customerId: string) => void;
}

export const ARClientsPage: React.FC<ARClientsPageProps> = ({
  onReceivePayment,
  onViewLedger,
  onViewDetails,
}) => {
  const navigate = useNavigate();
  const [customers, setCustomers] = useState<ARCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [agingFilter, setAgingFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'outstanding' | 'name'>('outstanding');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  // Fetch real data
  useEffect(() => {
    const fetchCustomers = async () => {
      try {
        setLoading(true);
        setError(null);

        const response = await fetch('/api/v1/ar/customers');

        if (!response.ok) {
          throw new Error(`API error: ${response.status} ${response.statusText}`);
        }

        const data: ARCustomer[] = await response.json();

        // Enrich / normalize data (API already gives good names now)
        const enriched = data.map((c) => ({
          ...c,
          code: c.code || c.id?.padStart(6, '0') || '—',
          debitTotal: Number(c.debitTotal ?? 0),
          creditTotal: Number(c.creditTotal ?? 0),
          unallocatedAmount: Number(c.unallocated_amount ?? 0),
          totalOutstanding: Number(c.totalOutstanding ?? 0),
          openInvoicesCount: Number(c.openInvoices ?? 0),
          agingStatus: c.hasOverdue ? '90+' : '0-30',
          hasOverdue: !!c.hasOverdue,
        }));

        setCustomers(enriched);
      } catch (err) {
        console.error('Failed to load customers:', err);
        setError('Failed to load debtors. Please try again later.');
      } finally {
        setLoading(false);
      }
    };

    fetchCustomers();
  }, []);

  // Filter & sort
  const filteredCustomers = useMemo(() => {
    let result = [...customers];

    // Search
    if (search.trim()) {
      const lower = search.toLowerCase();
      result = result.filter(
        (c) =>
          c.name.toLowerCase().includes(lower) ||
          (c.code || '').toLowerCase().includes(lower)
      );
    }

    // Aging filter
    if (agingFilter !== 'all') {
      result = result.filter((c) => c.agingStatus === agingFilter);
    }

    // Sort
    if (sortBy === 'name') {
      result = sortCustomersByName(result, sortOrder === 'asc');
    } else {
      result = sortCustomersByOutstanding(result, sortOrder === 'asc');
    }

    return result;
  }, [customers, search, agingFilter, sortBy, sortOrder]);

  // Totals
  const totals = useMemo(
    () => ({
      creditLimit: filteredCustomers.reduce((sum, c) => sum + (c.creditLimit || 0), 0),
      debit: filteredCustomers.reduce((sum, c) => sum + (c.debitTotal || 0), 0),
      credit: filteredCustomers.reduce((sum, c) => sum + (c.creditTotal || 0), 0),
      unallocated: filteredCustomers.reduce((sum, c) => sum + (c.unallocatedAmount || 0), 0),
      outstanding: filteredCustomers.reduce((sum, c) => sum + (c.totalOutstanding || 0), 0),
      openInvoices: filteredCustomers.reduce((sum, c) => sum + (c.openInvoicesCount || 0), 0),
    }),
    [filteredCustomers]
  );

  const exportCSV = () => {
    const headers = ['Debtor', 'Code', 'Credit Limit', 'Debit', 'Credit', 'Unallocated', 'Outstanding', 'Open Invoices', 'Aging'];
    const rows = filteredCustomers.map((c) => [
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

        <div className="min-w-[140px]">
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
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm text-slate-600 whitespace-nowrap">Sort:</span>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'outstanding' | 'name')}
            className="px-3 py-1.5 bg-white border border-slate-300 rounded text-sm focus:outline-none focus:border-blue-500"
          >
            <option value="outstanding">Outstanding</option>
            <option value="name">Name</option>
          </select>

          <button
            onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
            className="p-1.5 hover:bg-slate-200 rounded transition"
            title={sortOrder === 'asc' ? 'Ascending' : 'Descending'}
          >
            {sortOrder === 'asc' ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
          </button>
        </div>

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
        <div className="bg-slate-100 border-b border-slate-300 sticky top-0 z-10">
          <div className="grid grid-cols-[minmax(200px,2fr),90px,110px,100px,100px,120px,130px,70px,100px,90px] text-xs font-semibold text-slate-600 uppercase tracking-wide">
            <div className="px-5 py-3">Debtor Name</div>
            <div className="px-3 py-3 text-center">Code</div>
            <div className="px-3 py-3 text-right">Credit Limit</div>
            <div className="px-3 py-3 text-right">Debit</div>
            <div className="px-3 py-3 text-right">Credit</div>
            <div className="px-3 py-3 text-right">Unallocated</div>
            <div className="px-3 py-3 text-right font-semibold text-slate-800">Outstanding</div>
            <div className="px-3 py-3 text-center">Open</div>
            <div className="px-3 py-3 text-center">Aging</div>
            <div className="px-3 py-3 text-center">Actions</div>
          </div>
        </div>

        <div className="flex-1 overflow-auto">
          {filteredCustomers.length === 0 ? (
            <div className="p-12 text-center text-slate-500">
              {customers.length === 0 ? 'No debtors found' : 'No debtors match the current filters'}
            </div>
          ) : (
            filteredCustomers.map((customer) => (
              <div
                key={customer.id}
                className="grid grid-cols-[minmax(200px,2fr),90px,110px,100px,100px,120px,130px,70px,100px,90px] items-center border-b border-slate-100 hover:bg-slate-50/70 transition"
              >
                <div className="px-5 py-3">
                  <button
                    onClick={() => onViewLedger?.(customer.id) || navigate(`/ar-demo/ledger/${customer.id}`)}
                    className="font-medium text-blue-600 hover:text-blue-800 hover:underline text-left transition"
                  >
                    {customer.name}
                  </button>
                </div>

                <div className="px-3 py-3 text-center font-mono text-slate-600">
                  {customer.code || '-'}
                </div>

                <div className="px-3 py-3 text-right font-mono text-slate-700">
                  {formatCurrency(customer.creditLimit, false)}
                </div>

                <div className="px-3 py-3 text-right font-mono text-red-700">
                  {formatCurrency(customer.debitTotal || 0, false)}
                </div>

                <div className="px-3 py-3 text-right font-mono text-emerald-700">
                  {formatCurrency(customer.creditTotal || 0, false)}
                </div>

                <div className="px-3 py-3 text-right font-mono text-blue-700">
                  {formatCurrency(customer.unallocatedAmount || 0, false)}
                </div>

                <div className="px-3 py-3 text-right font-bold text-slate-900 font-mono">
                  {formatCurrency(customer.totalOutstanding || 0, false)}
                </div>

                <div className="px-3 py-3 text-center font-medium text-slate-700">
                  {customer.openInvoicesCount || 0}
                </div>

                <div className="px-3 py-3 text-center">
                  <span
                    className={`inline-block px-2.5 py-0.5 text-xs font-medium rounded-full ${getAgingBucketColor(
                      customer.agingStatus || '0-30'
                    )}`}
                  >
                    {getAgingBucketLabel(customer.agingStatus || '0-30')}
                  </span>
                </div>

                <div className="px-3 py-3 flex justify-center gap-3 text-slate-500">
                  <button
                    onClick={() => onViewDetails?.(customer.id)}
                    title="View details"
                    className="hover:text-blue-600 transition"
                  >
                    <Eye size={16} />
                  </button>

                  <button
                    onClick={() => onViewLedger?.(customer.id) || navigate(`/ar-demo/ledger/${customer.id}`)}
                    title="View ledger"
                    className="hover:text-slate-800 transition"
                  >
                    <FileText size={16} />
                  </button>

                  <button
                    onClick={() => onReceivePayment?.(customer)}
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
          <div className="grid grid-cols-[minmax(200px,2fr),90px,110px,100px,100px,120px,130px,70px,100px,90px] text-sm font-medium">
            <div className="px-5 py-3 font-semibold text-slate-900">TOTAL</div>
            <div className="px-3 py-3"></div>
            <div className="px-3 py-3 text-right font-mono text-slate-800">
              {formatCurrency(totals.creditLimit, false)}
            </div>
            <div className="px-3 py-3 text-right font-mono text-red-800">
              {formatCurrency(totals.debit, false)}
            </div>
            <div className="px-3 py-3 text-right font-mono text-emerald-800">
              {formatCurrency(totals.credit, false)}
            </div>
            <div className="px-3 py-3 text-right font-mono text-blue-800">
              {formatCurrency(totals.unallocated, false)}
            </div>
            <div className="px-3 py-3 text-right font-bold font-mono text-slate-950">
              {formatCurrency(totals.outstanding, false)}
            </div>
            <div className="px-3 py-3 text-center font-semibold text-slate-900">
              {totals.openInvoices}
            </div>
            <div className="px-3 py-3"></div>
            <div className="px-3 py-3"></div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ARClientsPage;