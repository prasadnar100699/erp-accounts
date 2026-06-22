// frontend/src/features/ar/ARCustomersList.tsx
import { useState, useMemo } from 'react';
import { ChevronDown, Download, Eye, Send, Search, Filter, X } from 'lucide-react';
import { ARCustomer, AgingBucket } from '../../types/ar.types';
import {
  mockCustomers,
  calculateARSummary,
} from '../../lib/ar-mock-data';
import {
  formatCurrency,
  filterCustomersBySearch,
  filterCustomersByAgingBucket,
  filterCustomersByOutstandingRange,
  filterCustomersByCreditUtilization,
  getAgingBucketColor,
  getAgingBucketLabel,
  calculateCreditUtilization,
  daysSinceLastPayment,
  generateCSVFromCustomers,
  sortCustomersByOutstanding,
  sortCustomersByName,
} from '../../lib/ar-utils';

interface Filters {
  search: string;
  agingBucket: AgingBucket | null;
  minOutstanding: number;
  maxOutstanding: number;
  minCreditUtilization: number;
  maxCreditUtilization: number;
}

interface ARCustomersListProps {
  onReceivePayment?: (customer: ARCustomer) => void;
  onViewCustomerDetails?: (customerId: string) => void;
}

const ARCustomersList: React.FC<ARCustomersListProps> = ({
  onReceivePayment,
  onViewCustomerDetails,
}) => {
  const [filters, setFilters] = useState<Filters>({
    search: '',
    agingBucket: null,
    minOutstanding: 0,
    maxOutstanding: Infinity,
    minCreditUtilization: 0,
    maxCreditUtilization: 100,
  });

  const [showFilters, setShowFilters] = useState(false);
  const [sortBy, setSortBy] = useState<'name' | 'outstanding'>('name');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Apply filters and sorting
  const filteredCustomers = useMemo(() => {
    let result = [...mockCustomers];

    // Apply search filter
    if (filters.search) {
      result = filterCustomersBySearch(result, filters.search);
    }

    // Apply aging bucket filter
    if (filters.agingBucket) {
      result = filterCustomersByAgingBucket(result, filters.agingBucket);
    }

    // Apply outstanding amount filter
    result = filterCustomersByOutstandingRange(
      result,
      filters.minOutstanding,
      filters.maxOutstanding,
    );

    // Apply credit utilization filter
    result = filterCustomersByCreditUtilization(
      result,
      filters.minCreditUtilization,
      filters.maxCreditUtilization,
    );

    // Apply sorting
    if (sortBy === 'name') {
      result = sortCustomersByName(result, sortOrder === 'asc');
    } else if (sortBy === 'outstanding') {
      result = sortCustomersByOutstanding(result, sortOrder === 'asc');
    }

    return result;
  }, [filters, sortBy, sortOrder]);

  const summary = calculateARSummary();

  const handleDownloadCSV = () => {
    const csv = generateCSVFromCustomers(filteredCustomers);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ar-customers-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  const clearFilters = () => {
    setFilters({
      search: '',
      agingBucket: null,
      minOutstanding: 0,
      maxOutstanding: Infinity,
      minCreditUtilization: 0,
      maxCreditUtilization: 100,
    });
  };

  const hasActiveFilters =
    filters.search ||
    filters.agingBucket ||
    filters.minOutstanding > 0 ||
    filters.maxOutstanding < Infinity ||
    filters.minCreditUtilization > 0 ||
    filters.maxCreditUtilization < 100;

  return (
    <div className="space-y-6 bg-white rounded-lg">
      {/* Header */}
      <div className="border-b border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h1 className="text-2xl font-bold text-gray-900">Accounts Receivable</h1>
            <p className="text-sm text-gray-600 mt-1">Customers & Outstanding Balances</p>
          </div>
          <button
            onClick={handleDownloadCSV}
            className="flex items-center gap-2 px-4 py-2 bg-blue-50 text-blue-700 rounded-lg hover:bg-blue-100 transition"
          >
            <Download size={18} />
            <span className="text-sm font-medium">Export</span>
          </button>
        </div>

        {/* Summary Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="bg-gradient-to-br from-blue-50 to-blue-100 p-4 rounded-lg">
            <p className="text-xs text-gray-600 font-medium">Total Outstanding</p>
            <p className="text-xl font-bold text-blue-900 mt-2">
              {formatCurrency(summary.totalOutstanding)}
            </p>
            <p className="text-xs text-gray-600 mt-2">{summary.openInvoicesCount} Invoices</p>
          </div>
          <div className="bg-gradient-to-br from-green-50 to-green-100 p-4 rounded-lg">
            <p className="text-xs text-gray-600 font-medium">Total Debit</p>
            <p className="text-xl font-bold text-green-900 mt-2">
              {formatCurrency(summary.totalDebitAmount)}
            </p>
            <p className="text-xs text-gray-600 mt-2">{summary.activeCustomersCount} Customers</p>
          </div>
          <div className="bg-gradient-to-br from-amber-50 to-amber-100 p-4 rounded-lg">
            <p className="text-xs text-gray-600 font-medium">Total Credit Limit</p>
            <p className="text-xl font-bold text-amber-900 mt-2">
              {formatCurrency(summary.totalCreditLimit)}
            </p>
          </div>
          <div className="bg-gradient-to-br from-red-50 to-red-100 p-4 rounded-lg">
            <p className="text-xs text-gray-600 font-medium">Total Overdue</p>
            <p className="text-xl font-bold text-red-900 mt-2">
              {formatCurrency(summary.totalOverdue)}
            </p>
          </div>
        </div>
      </div>

      {/* Filters Section */}
      <div className="px-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex-1">
            <div className="relative">
              <Search className="absolute left-3 top-3 text-gray-400" size={18} />
              <input
                type="text"
                placeholder="Search customer name, code, or email..."
                value={filters.search}
                onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>
          <button
            onClick={() => setShowFilters(!showFilters)}
            className="ml-3 px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition flex items-center gap-2"
          >
            <Filter size={18} />
            <span className="text-sm font-medium">Filters</span>
            {hasActiveFilters && (
              <span className="ml-1 px-2 py-0.5 bg-blue-500 text-white text-xs rounded-full">
                {Object.values(filters).filter((f) => f && f !== Infinity).length}
              </span>
            )}
          </button>
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="ml-2 px-3 py-2 text-gray-600 hover:text-red-600 rounded-lg hover:bg-red-50 transition"
            >
              <X size={18} />
            </button>
          )}
        </div>

        {/* Advanced Filters */}
        {showFilters && (
          <div className="border border-gray-200 rounded-lg p-4 bg-gray-50 space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Aging Status
                </label>
                <select
                  multiple
                  value={filters.agingBucket ? [filters.agingBucket] : []}
                  onChange={(e) => {
                    const selected = e.target.value as AgingBucket;
                    setFilters({
                      ...filters,
                      agingBucket:
                        filters.agingBucket === selected ? null : (selected as AgingBucket),
                    });
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">All</option>
                  <option value="0-30">0-30 Days</option>
                  <option value="31-60">31-60 Days</option>
                  <option value="61-90">61-90 Days</option>
                  <option value="90+">90+ Days</option>
                </select>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Outstanding Amount (₹)
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    placeholder="Min"
                    value={filters.minOutstanding === 0 ? '' : filters.minOutstanding}
                    onChange={(e) =>
                      setFilters({
                        ...filters,
                        minOutstanding: Number(e.target.value) || 0,
                      })
                    }
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <input
                    type="number"
                    placeholder="Max"
                    value={filters.maxOutstanding === Infinity ? '' : filters.maxOutstanding}
                    onChange={(e) =>
                      setFilters({
                        ...filters,
                        maxOutstanding: Number(e.target.value) || Infinity,
                      })
                    }
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">
                  Credit Utilization (%)
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min="0"
                    max="100"
                    placeholder="Min"
                    value={filters.minCreditUtilization}
                    onChange={(e) =>
                      setFilters({
                        ...filters,
                        minCreditUtilization: Number(e.target.value) || 0,
                      })
                    }
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                  <input
                    type="number"
                    min="0"
                    max="100"
                    placeholder="Max"
                    value={filters.maxCreditUtilization}
                    onChange={(e) =>
                      setFilters({
                        ...filters,
                        maxCreditUtilization: Number(e.target.value) || 100,
                      })
                    }
                    className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Sort Controls */}
        <div className="flex items-center justify-between border-b border-gray-200 pb-4">
          <div className="flex items-center gap-2 text-sm text-gray-600">
            <span>Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'name' | 'outstanding')}
              className="px-2 py-1 border border-gray-300 rounded bg-white text-sm"
            >
              <option value="name">Name</option>
              <option value="outstanding">Outstanding Amount</option>
            </select>
            <button
              onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
              className="px-2 py-1 border border-gray-300 rounded hover:bg-gray-50"
            >
              <ChevronDown
                size={16}
                style={{ transform: sortOrder === 'asc' ? 'rotate(180deg)' : 'rotate(0deg)' }}
              />
            </button>
          </div>
          <span className="text-sm text-gray-600">
            Showing {filteredCustomers.length} of {mockCustomers.length} customers
          </span>
        </div>
      </div>

      {/* Customers Table */}
      <div className="px-6 pb-6">
        <div className="overflow-x-auto border border-gray-200 rounded-lg">
          <table className="w-full">
            <thead className="bg-gray-50 border-b border-gray-200 sticky top-0">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wide">
                  Customer Name
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wide">
                  Credit Limit
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wide">
                  Outstanding
                </th>
                <th className="px-4 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wide">
                  Advance
                </th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 uppercase tracking-wide">
                  Utilization
                </th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 uppercase tracking-wide">
                  Aging
                </th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 uppercase tracking-wide">
                  Open Inv.
                </th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 uppercase tracking-wide">
                  Last Payment
                </th>
                <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 uppercase tracking-wide">
                  Actions
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-200">
              {filteredCustomers.length > 0 ? (
                filteredCustomers.map((customer) => {
                  const utilization = calculateCreditUtilization(customer);
                  const daysSincePayment = daysSinceLastPayment(customer.lastPaymentDate);

                  return (
                    <tr key={customer.id} className="hover:bg-gray-50 transition">
                      <td className="px-4 py-3 text-sm">
                        <div>
                          <button
                            onClick={() => onViewCustomerDetails?.(customer.id)}
                            className="font-medium text-blue-600 hover:text-blue-800 transition"
                          >
                            {customer.name}
                          </button>
                          <p className="text-xs text-gray-500">{customer.code}</p>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-medium">
                        {formatCurrency(customer.creditLimit, false)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm font-semibold text-red-600">
                        {formatCurrency(customer.totalOutstanding, false)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm text-gray-600">
                        {formatCurrency(customer.advanceAmount, false)}
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="w-full bg-gray-200 rounded-full h-2" >
                          <div
                            className={`h-2 rounded-full transition ${
                              utilization > 100
                                ? 'bg-red-500'
                                : utilization > 80
                                  ? 'bg-yellow-500'
                                  : 'bg-green-500'
                            }`}
                            style={{ width: `${Math.min(utilization, 100)}%` }}
                          ></div>
                        </div>
                        <p className="text-xs text-gray-600 mt-1">{utilization.toFixed(0)}%</p>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <span
                          className={`inline-block px-3 py-1 rounded-full text-xs font-medium ${getAgingBucketColor(customer.agingStatus)}`}
                        >
                          {getAgingBucketLabel(customer.agingStatus)}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center text-sm font-medium">
                        <span className="bg-blue-50 text-blue-700 px-2 py-1 rounded">
                          {customer.openInvoicesCount}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-center text-sm text-gray-600">
                        <div>
                          <p className="font-medium">{daysSincePayment} days ago</p>
                          <p className="text-xs text-gray-500">{customer.lastPaymentDate}</p>
                        </div>
                      </td>
                      <td className="px-4 py-3 text-center">
                        <div className="flex justify-center gap-2">
                          <button
                            onClick={() => onReceivePayment?.(customer)}
                            title="Receive Payment"
                            className="p-2 text-green-600 hover:bg-green-50 rounded-lg transition"
                          >
                            <Send size={16} />
                          </button>
                          <button
                            onClick={() => onViewCustomerDetails?.(customer.id)}
                            title="View Details"
                            className="p-2 text-blue-600 hover:bg-blue-50 rounded-lg transition"
                          >
                            <Eye size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center">
                    <p className="text-gray-500">No customers found matching your filters</p>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Footer Summary */}
        <div className="mt-6 border-t-2 border-gray-900 pt-4">
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 font-bold">
            <div className="text-sm text-gray-600">
              <p className="text-gray-500 text-xs mb-1">Total Selected Customers</p>
              <p className="text-lg text-gray-900">{filteredCustomers.length}</p>
            </div>
            <div className="text-right">
              <p className="text-gray-500 text-xs mb-1">Total Credit Limit</p>
              <p className="text-lg text-gray-900">
                {formatCurrency(
                  filteredCustomers.reduce((sum, c) => sum + c.creditLimit, 0),
                  false,
                )}
              </p>
            </div>
            <div className="text-right">
              <p className="text-gray-500 text-xs mb-1">Total Outstanding</p>
              <p className="text-lg text-red-600">
                {formatCurrency(
                  filteredCustomers.reduce((sum, c) => sum + c.totalOutstanding, 0),
                  false,
                )}
              </p>
            </div>
            <div className="text-right">
              <p className="text-gray-500 text-xs mb-1">Total Advance</p>
              <p className="text-lg text-blue-600">
                {formatCurrency(
                  filteredCustomers.reduce((sum, c) => sum + c.advanceAmount, 0),
                  false,
                )}
              </p>
            </div>
            <div className="text-right">
              <p className="text-gray-500 text-xs mb-1">Total Open Invoices</p>
              <p className="text-lg text-gray-900">
                {filteredCustomers.reduce((sum, c) => sum + c.openInvoicesCount, 0)}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ARCustomersList;
