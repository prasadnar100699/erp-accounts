// src/features/expenses/ExpenseManagement.tsx
import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  RefreshCw,
  Download,
  Home,
  ChevronRight,
  ChevronLeft,
  Settings2,
  Eye,
  Receipt,
  User,
} from 'lucide-react';
import api from '@/lib/api';
import { AppRoute } from '@/types/types';

// Debug log (optional - can remove later)
console.log('[ExpenseManagement] API Base:', import.meta.env.VITE_API_BASE_URL);

const STATUS_COLORS: Record<string, { bg: string; text: string }> = {
  Draft: { bg: 'bg-slate-100', text: 'text-slate-700' },
  Submitted: { bg: 'bg-yellow-100', text: 'text-yellow-700' },
  Approved: { bg: 'bg-green-100', text: 'text-green-700' },
  Paid: { bg: 'bg-blue-100', text: 'text-blue-700' },
  Rejected: { bg: 'bg-red-100', text: 'text-red-700' },
  Cancelled: { bg: 'bg-slate-200', text: 'text-slate-600' },
};

interface ExpenseClaim {
  id: number;
  hrms_claim_id: string;
  employee_id: string;
  employee_name: string;
  claim_date: string;
  amount: number;
  currency: string;
  category: string;
  status: string;
}

interface ClaimsResponse {
  total: number;
  skip: number;
  limit: number;
  data: ExpenseClaim[];
}

export const ExpenseManagement: React.FC<{ type: 'claim' | 'manual' }> = ({ type }) => {
  const title = type === 'claim' ? 'Expense Claims' : 'Manual Expenses';
  const navigate = useNavigate();
  const searchRef = useRef<HTMLInputElement>(null);

  const [claims, setClaims] = useState<ExpenseClaim[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string | null>(null);
  const [filterCategory, setFilterCategory] = useState<string | null>(null);

  const [decimals, setDecimals] = useState(2);
  const [showSeparator, setShowSeparator] = useState(true);
  const [selected, setSelected] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState(1);
  const recordsPerPage = 20;

  const [stats, setStats] = useState({
    pendingReview: 0,
    approvedThisMonth: 0,
    rejected: 0,
  });

  const fetchClaims = async () => {
    setLoading(true);
    setError(null);

    try {
      const params: Record<string, any> = {
        skip: (currentPage - 1) * recordsPerPage,
        limit: recordsPerPage,
      };
      if (filterStatus) params.status = filterStatus;
      if (filterCategory) params.category = filterCategory;
      if (searchTerm.trim()) params.q = searchTerm.trim();

      const res = await api.get<ClaimsResponse>('/expenses/claims', { params });

      const processed = res.data.data.map(claim => ({
        ...claim,
        amount: typeof claim.amount === 'string' ? parseFloat(claim.amount) : Number(claim.amount ?? 0),
      }));

      setClaims(processed);
      setTotalCount(res.data.total || processed.length);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to load claims');
      setClaims([]);
      setTotalCount(0);
    } finally {
      setLoading(false);
    }
  };

  const fetchStats = async () => {
    try {
      const res = await api.get('/expenses/statistics');
      setStats({
        pendingReview: res.data?.by_status?.Submitted || 0,
        approvedThisMonth: res.data?.by_status?.Approved || 0,
        rejected: res.data?.by_status?.Rejected || 0,
      });
    } catch {}
  };

  const handleSync = async () => {
    setSyncing(true);
    setError(null);
    try {
      await api.post('/expenses/claims/sync');
      setTimeout(() => {
        fetchClaims();
        fetchStats();
      }, 1000);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Sync failed');
    } finally {
      setSyncing(false);
    }
  };

  useEffect(() => {
    if (type === 'claim') {
      fetchClaims();
      fetchStats();
    }
  }, [type, currentPage, filterStatus, filterCategory]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, filterStatus, filterCategory]);

  const formatAmount = (amt: number) =>
    amt.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: showSeparator,
    });

  const toggleSelectAll = () => {
    setSelected(selected.length === claims.length ? [] : claims.map(c => c.id.toString()));
  };

  const toggleSelectOne = (id: string) => {
    setSelected(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id]);
  };

  const totalSelectedAmount = selected.reduce((sum, id) => {
    const claim = claims.find(c => c.id.toString() === id);
    return sum + (claim ? claim.amount : 0);
  }, 0);

  const handleExport = () => {
    const headers = ['CLAIM ID', 'DATE', 'EMPLOYEE', 'CATEGORY', 'AMOUNT', 'CURRENCY', 'STATUS'];
    const rows = claims.map(c => [
      c.hrms_claim_id,
      c.claim_date,
      c.employee_name,
      c.category,
      c.amount,
      c.currency,
      c.status,
    ]);

    const csv = [headers, ...rows]
      .map(row => row.map(v => `"${String(v).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'expense-claims.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  if (type !== 'claim') {
    return <div className="p-8">Manual expenses coming soon...</div>;
  }

  return (
    <div className="flex flex-col h-full">
      {error && (
        <div className="mx-4 mt-3 p-3 bg-red-50 border border-red-200 text-red-700 rounded text-sm">
          {error}
        </div>
      )}

      {/* Header */}
      <div className="px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-10">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">


          {/* Controls - compact */}
          <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
            {/* Smaller search */}
            <div className="relative w-64 min-w-[180px]">
              <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
              <input
                ref={searchRef}
                type="text"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
                placeholder="Search by ID, employee or category..."
                className="w-full pl-9 pr-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-blue-400"
              />
            </div>

            {/* Filters */}
            <select
              value={filterStatus || ''}
              onChange={e => setFilterStatus(e.target.value || null)}
              className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-md text-sm min-w-[140px]"
            >
              <option value="">All Status</option>
              {Object.keys(STATUS_COLORS).map(s => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>

            <select
              value={filterCategory || ''}
              onChange={e => setFilterCategory(e.target.value || null)}
              className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-md text-sm min-w-[140px]"
            >
              <option value="">All Categories</option>
              <option value="Travel">Travel</option>
              <option value="Meals">Meals</option>
              <option value="Accommodation">Accommodation</option>
              <option value="Software">Software</option>
              <option value="Logistics">Logistics</option>
            </select>

            {/* Action buttons - Sync is icon only */}
            <div className="flex items-center gap-2">
              <button
                onClick={handleSync}
                disabled={syncing}
                title="Sync from HRMS"
                className={`p-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors ${
                  syncing ? 'text-purple-400 cursor-not-allowed' : 'text-purple-600 hover:text-purple-700'
                }`}
              >
                <RefreshCw className={`w-5 h-5 ${syncing ? 'animate-spin' : ''}`} />
              </button>

              <button
                onClick={handleExport}
                title="Export to CSV"
                className="p-2 rounded-md hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 transition-colors"
              >
                <Download className="w-5 h-5" />
              </button>

              {/* New Claim removed as requested */}
            </div>
          </div>
        </div>
      </div>

      {/* Loading overlay */}
      {loading && (
        <div className="flex-1 flex items-center justify-center">
          <div className="text-center">
            <div className="w-10 h-10 border-4 border-slate-200 border-t-blue-600 rounded-full animate-spin mx-auto mb-3" />
            <p className="text-slate-500 dark:text-slate-400">Loading claims...</p>
          </div>
        </div>
      )}

      {/* Table */}
      {!loading && (
        <div className="flex-1 overflow-auto">
          <table className="w-full text-sm border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">
              <tr className="text-left text-xs font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                <th className="px-6 py-3 w-10">
                  <input
                    type="checkbox"
                    checked={claims.length > 0 && selected.length === claims.length}
                    onChange={toggleSelectAll}
                    className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                  />
                </th>
                <th className="px-6 py-3">CLAIM ID</th>
                <th className="px-6 py-3">DATE</th>
                <th className="px-6 py-3">EMPLOYEE</th>
                <th className="px-6 py-3">CATEGORY</th>
                <th className="px-6 py-3 text-right">AMOUNT</th>
                <th className="px-6 py-3 text-center">CURRENCY</th>
                <th className="px-6 py-3">STATUS</th>
                <th className="px-6 py-3 text-center">ACTIONS</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {claims.map(claim => {
                const color = STATUS_COLORS[claim.status] || STATUS_COLORS.Draft;
                return (
                  <tr key={claim.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                    <td className="px-6 py-3">
                      <input
                        type="checkbox"
                        checked={selected.includes(claim.id.toString())}
                        onChange={() => toggleSelectOne(claim.id.toString())}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                    </td>
                    <td className="px-6 py-3 font-medium text-blue-700 dark:text-blue-400">
                      {claim.hrms_claim_id}
                    </td>
                    <td className="px-6 py-3 text-slate-600 dark:text-slate-400">
                      {claim.claim_date}
                    </td>
                    <td className="px-6 py-3">
                      <div className="flex items-center gap-2">
                        <User className="w-4 h-4 text-slate-400" />
                        {claim.employee_name}
                      </div>
                    </td>
                    <td className="px-6 py-3 text-slate-600 dark:text-slate-400">
                      {claim.category}
                    </td>
                    <td className="px-6 py-3 text-right font-medium">
                      {formatAmount(claim.amount)}
                    </td>
                    <td className="px-6 py-3 text-center">
                      <span className="px-2 py-0.5 bg-slate-100 dark:bg-slate-700 rounded text-xs font-bold">
                        {claim.currency}
                      </span>
                    </td>
                    <td className="px-6 py-3">
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${color.bg} ${color.text}`}>
                        {claim.status}
                      </span>
                    </td>
                    <td className="px-6 py-3 text-center">
                      <div className="flex justify-center gap-2">
                        <button title="View" className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded">
                          <Eye className="w-4 h-4 text-slate-500" />
                        </button>
                        <button title="Receipt" className="p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800 rounded">
                          <Receipt className="w-4 h-4 text-slate-500" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {claims.length === 0 && !loading && (
            <div className="flex items-center justify-center h-64 text-slate-500 dark:text-slate-400">
              No expense claims found
            </div>
          )}
        </div>
      )}

      {/* Footer pagination */}
      <div className="px-6 py-3 bg-slate-50 dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 flex justify-between items-center text-sm">
        <div className="text-slate-600 dark:text-slate-400">
          Showing {claims.length} of {totalCount} claims
        </div>

        <div className="flex items-center gap-4">
          <button
            onClick={() => setCurrentPage(p => Math.max(1, p - 1))}
            disabled={currentPage === 1}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>

          <span className="font-medium">
            Page {currentPage} {totalCount > 0 && `of ${Math.ceil(totalCount / recordsPerPage)}`}
          </span>

          <button
            onClick={() => setCurrentPage(p => p + 1)}
            disabled={claims.length < recordsPerPage}
            className="p-1.5 rounded hover:bg-slate-200 dark:hover:bg-slate-700 disabled:opacity-40"
          >
            <ChevronRight className="w-5 h-5" />
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExpenseManagement;