import React, { useState, useEffect } from 'react';
import {
  Plus,
  Search,
  Filter,
  Download,
  Eye,
  RotateCcw,
  Info,
  AlertCircle,
  CheckCircle,
  Clock,
  Lock
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { AppRoute } from '../../types/types';
import api from '../../lib/api';

interface Journal {
  id: number;
  date: string;
  description: string;
  reference_type: string;
  reference_id: number;
  is_posted: boolean;
  is_system_generated: boolean;
  posted_at?: string;
  posted_by?: number;
  lines?: Array<{
    id: number;
    account_id: number;
    account_code: string;
    account_name: string;
    debit: number;
    credit: number;
    description: string;
  }>;
}

export const JournalEntries: React.FC = () => {
  const [journals, setJournals] = useState<Journal[]>([]);
  const [filteredJournals, setFilteredJournals] = useState<Journal[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  
  const [searchTerm, setSearchTerm] = useState('');
  const [sourceTypeFilter, setSourceTypeFilter] = useState('all');
  const [journalTypeFilter, setJournalTypeFilter] = useState('all'); // all, system, manual
  const [statusFilter, setStatusFilter] = useState('all'); // all, posted, draft

  // Fetch journals
  useEffect(() => {
    const fetchJournals = async () => {
      try {
        setLoading(true);
        const response = await api.get('/accounting/journals', { params: { limit: 500 } });
        const data = response.data.data || response.data || [];
        setJournals(data);
        setError(null);
      } catch (err) {
        setError('Failed to load journals');
        console.error(err);
      } finally {
        setLoading(false);
      }
    };
    
    fetchJournals();
  }, []);

  // Filter journals
  useEffect(() => {
    let result = [...journals];

    // Search filter
    if (searchTerm) {
      const lowerSearch = searchTerm.toLowerCase();
      result = result.filter(j => 
        j.id.toString().includes(lowerSearch) ||
        j.reference_id?.toString().includes(lowerSearch) ||
        j.description?.toLowerCase().includes(lowerSearch)
      );
    }

    // Source type filter
    if (sourceTypeFilter !== 'all') {
      result = result.filter(j => j.reference_type === sourceTypeFilter);
    }

    // Journal type filter (system vs manual)
    if (journalTypeFilter === 'system') {
      result = result.filter(j => j.is_system_generated);
    } else if (journalTypeFilter === 'manual') {
      result = result.filter(j => !j.is_system_generated);
    }

    // Status filter
    if (statusFilter === 'posted') {
      result = result.filter(j => j.is_posted);
    } else if (statusFilter === 'draft') {
      result = result.filter(j => !j.is_posted);
    }

    setFilteredJournals(result);
  }, [journals, searchTerm, sourceTypeFilter, journalTypeFilter, statusFilter]);

  const getReferenceTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      'SALES_INVOICE': 'Sales Invoice',
      'PURCHASE_INVOICE': 'Purchase Invoice',
      'CUSTOMER_PAYMENT': 'Customer Payment',
      'SUPPLIER_PAYMENT': 'Supplier Payment',
      'EXPENSE': 'Expense',
      'MANUAL': 'Manual Journal',
    };
    return labels[type] || type;
  };

  const getSourceTypeName = (type: string) => {
    return getReferenceTypeLabel(type);
  };

  return (
    <div className="p-8 space-y-6">

      {/* HEADER */}
      <div className="flex justify-between items-end">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">
            Journal Entries (Auto & Manual)
          </h2>
          <p className="text-slate-500 mt-1 max-w-2xl">
            System-generated journals from sales/purchases/payments auto-post to the ledger.
            Manual journals are for adjustments and corrections only.
          </p>
        </div>

        <div className="flex gap-3">
          <button className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-md text-sm font-medium hover:bg-slate-50 flex items-center gap-2">
            <Download className="w-4 h-4" /> Export
          </button>

          <Link
            to={`${AppRoute.JOURNAL_ENTRIES}/new`}
            className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700 shadow-sm flex items-center gap-2"
          >
            <Plus className="w-4 h-4" /> New Manual Journal
          </Link>
        </div>
      </div>

      {/* INFO BANNER */}
      <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm text-blue-900 flex gap-3">
        <Info className="w-5 h-5 mt-0.5" />
        <div>
          <p className="font-semibold">Accounting Flow</p>
          <ul className="list-disc ml-5 mt-1 space-y-1">
            <li><strong>System Journals:</strong> Auto-created from sales, purchases, payments, expenses. Posted immediately. Read-only.</li>
            <li><strong>Manual Journals:</strong> Created by you for adjustments. Can edit before posting.</li>
            <li>Posted journals cannot be edited or deleted — use reversal entries for corrections</li>
          </ul>
        </div>
      </div>

      {/* ERROR STATE */}
      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-900 flex gap-3">
          <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
          <div>
            <p className="font-semibold">Error loading journals</p>
            <p>{error}</p>
          </div>
        </div>
      )}

      {/* TABLE */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[calc(100vh-280px)]">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input
              type="text"
              placeholder="Search by Journal ID / Reference..."
              className="w-full max-w-md pl-10 pr-4 py-2 bg-white border border-slate-200 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          
          <select 
            className="px-3 py-2 bg-white border border-slate-200 rounded text-sm outline-none"
            value={journalTypeFilter}
            onChange={(e) => setJournalTypeFilter(e.target.value)}
          >
            <option value="all">All Types</option>
            <option value="system">System Journals</option>
            <option value="manual">Manual Journals</option>
          </select>

          <select 
            className="px-3 py-2 bg-white border border-slate-200 rounded text-sm outline-none"
            value={sourceTypeFilter}
            onChange={(e) => setSourceTypeFilter(e.target.value)}
          >
            <option value="all">All Sources</option>
            <option value="SALES_INVOICE">Sales Invoice</option>
            <option value="PURCHASE_INVOICE">Purchase Invoice</option>
            <option value="CUSTOMER_PAYMENT">Customer Payment</option>
            <option value="SUPPLIER_PAYMENT">Supplier Payment</option>
            <option value="EXPENSE">Expense</option>
            <option value="MANUAL">Manual</option>
          </select>

          <select 
            className="px-3 py-2 bg-white border border-slate-200 rounded text-sm outline-none"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">All Status</option>
            <option value="posted">Posted</option>
            <option value="draft">Draft</option>
          </select>

          <button className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded flex items-center gap-2 text-sm font-medium hover:bg-slate-50">
            <Filter className="w-4 h-4" /> More Filters
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600 mx-auto mb-2"></div>
                <p className="text-slate-500">Loading journals...</p>
              </div>
            </div>
          ) : filteredJournals.length === 0 ? (
            <div className="flex items-center justify-center h-full">
              <div className="text-center">
                <p className="text-slate-500">No journals found</p>
              </div>
            </div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 sticky top-0 z-10">
                <tr className="text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                  <th className="px-6 py-4">Journal ID</th>
                  <th className="px-6 py-4">Posting Date</th>
                  <th className="px-6 py-4">Type</th>
                  <th className="px-6 py-4">Source Type</th>
                  <th className="px-6 py-4">Description</th>
                  <th className="px-6 py-4">Status</th>
                  <th className="px-6 py-4 text-center">Action</th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100">
                {filteredJournals.map((journal) => (
                  <tr key={journal.id} className={journal.is_system_generated ? 'bg-blue-50/30' : 'hover:bg-slate-50'}>
                    <td className="px-6 py-4 font-mono font-bold text-blue-700">JRN-{String(journal.id).padStart(6, '0')}</td>
                    <td className="px-6 py-4 text-xs font-mono text-slate-500">
                      {new Date(journal.date).toLocaleDateString()}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold uppercase ${
                        journal.is_system_generated 
                          ? 'bg-green-100 text-green-700' 
                          : 'bg-purple-100 text-purple-700'
                      }`}>
                        {journal.is_system_generated ? (
                          <>
                            <CheckCircle className="w-3 h-3" /> Auto
                          </>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" /> Manual
                          </>
                        )}
                      </span>
                    </td>
                    <td className="px-6 py-4 font-semibold text-sm">
                      {getSourceTypeName(journal.reference_type || 'MANUAL')}
                    </td>
                    <td className="px-6 py-4 text-slate-700 truncate max-w-xs">
                      {journal.description}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-bold uppercase ${
                        journal.is_posted 
                          ? 'bg-green-100 text-green-700' 
                          : 'bg-yellow-100 text-yellow-700'
                      }`}>
                        {journal.is_posted ? (
                          <>
                            <CheckCircle className="w-3 h-3" /> Posted
                          </>
                        ) : (
                          <>
                            <Clock className="w-3 h-3" /> Draft
                          </>
                        )}
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex justify-center gap-1">
                        <button className="p-1.5 hover:bg-slate-100 rounded text-slate-500" title="View journal details">
                          <Eye className="w-4 h-4" />
                        </button>
                        {journal.is_posted && !journal.is_system_generated && (
                          <button className="p-1.5 hover:bg-red-50 rounded text-red-600" title="Reverse journal">
                            <RotateCcw className="w-4 h-4" />
                          </button>
                        )}
                        {journal.is_system_generated && (
                          <div className="p-1.5 rounded text-slate-400 cursor-not-allowed" title="System journals are read-only">
                            <Lock className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* FOOTER */}
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 text-xs text-slate-500 flex justify-between">
          <span>
            Showing {filteredJournals.length} of {journals.length} journals
          </span>
          <span>Posted journals are immutable. Corrections use reversal entries.</span>
        </div>
      </div>
    </div>
  );
};

export default JournalEntries;

