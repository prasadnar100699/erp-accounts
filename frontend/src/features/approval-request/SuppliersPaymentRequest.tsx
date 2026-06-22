// frontend/src/features/approval-request/SuppliersPaymentRequest.tsx
import React, { useState, useEffect } from 'react';
import {
  Search,
  Download,
  Filter,
  CheckCircle2,
  Clock,
  XCircle,
  Eye,
  Edit2,
  Trash2,
  ChevronDown,
  ChevronUp,
  DollarSign,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import api from '@/lib/api';

interface ApprovalRequestItem {
  id: number;
  invoice_id: number;
  invoice_number: string;
  invoice_total: number;
  outstanding_amount: number;
  allocated_amount: number;
  remaining_amount: number;
  allocation_order: number;
}

interface SupplierPaymentRequest {
  id: number;
  request_uuid: string;
  supplier_id: number;
  currency: string;
  total_invoice_amount: number;
  total_outstanding_amount: number;
  requested_payment_amount: number;
  remaining_after_request: number;
  allocation_method: string;
  status: 'pending' | 'approved' | 'rejected';
  requested_by: number;
  requested_at: string;
  approved_by?: number;
  approved_at?: string;
  rejected_by?: number;
  rejected_at?: string;
  rejection_reason?: string;
  remarks?: string;
  items: ApprovalRequestItem[];
  supplierName?: string;
}

const getStatusColor = (status: string) => {
  switch (status?.toLowerCase()) {
    case 'pending':
      return 'bg-yellow-50 dark:bg-yellow-900/20 text-yellow-700 dark:text-yellow-400 border border-yellow-200 dark:border-yellow-800';
    case 'approved':
      return 'bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-800';
    case 'rejected':
      return 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 border border-red-200 dark:border-red-800';
    default:
      return 'bg-gray-50 dark:bg-gray-900/20 text-gray-700 dark:text-gray-400';
  }
};

const getStatusIcon = (status: string) => {
  switch (status?.toLowerCase()) {
    case 'pending':
      return <Clock className="w-4 h-4" />;
    case 'approved':
      return <CheckCircle2 className="w-4 h-4" />;
    case 'rejected':
      return <XCircle className="w-4 h-4" />;
    default:
      return null;
  }
};

const getStatusLabel = (status: string) => {
  switch (status?.toLowerCase()) {
    case 'pending':
      return 'Pending';
    case 'approved':
      return 'Approved';
    case 'rejected':
      return 'Rejected';
    default:
      return status;
  }
};

const SuppliersPaymentRequest: React.FC = () => {
  const [requests, setRequests] = useState<SupplierPaymentRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'All' | 'pending' | 'approved' | 'rejected'>('All');
  const [showFilters, setShowFilters] = useState(false);
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [decimals, setDecimals] = useState(2);

  // Fetch approval requests from backend
  useEffect(() => {
    const fetchRequests = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await api.get<SupplierPaymentRequest[]>('/ap/invoice-approval-requests');
        // TODO: Fetch supplier names for each request
        setRequests(response.data);
      } catch (err: any) {
        console.error('Failed to fetch approval requests:', err);
        setError(err.response?.data?.detail || 'Failed to load approval requests. Please try again later.');
        setRequests([]);
      } finally {
        setLoading(false);
      }
    };

    fetchRequests();
  }, []);

  const formatAmount = (amount: number) => {
    return amount.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  };

  const formatDate = (dateString: string) => {
    try {
      return new Date(dateString).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      });
    } catch {
      return dateString;
    }
  };

  const filteredRequests = requests.filter((req) => {
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      req.request_uuid.toLowerCase().includes(q) ||
      (req.supplierName && req.supplierName.toLowerCase().includes(q));
    const matchesStatus = statusFilter === 'All' || req.status === statusFilter;
    return matchesQuery && matchesStatus;
  });

  const stats = {
    total: requests.length,
    pending: requests.filter((r) => r.status === 'pending').length,
    approved: requests.filter((r) => r.status === 'approved').length,
    rejected: requests.filter((r) => r.status === 'rejected').length,
    totalAmount: requests.reduce((sum, r) => sum + r.requested_payment_amount, 0),
  };

  const handleApprove = async (requestId: number) => {
    setActionLoading(requestId);
    setActionError(null);
    try {
      await api.put(`/ap/invoice-approval-requests/${requestId}/approve`);
      // Update the request in state
      setRequests(prev =>
        prev.map(req =>
          req.id === requestId
            ? { ...req, status: 'approved', approved_at: new Date().toISOString() }
            : req
        )
      );
    } catch (err: any) {
      setActionError(err.response?.data?.detail || 'Failed to approve request');
    } finally {
      setActionLoading(null);
    }
  };

  const handleReject = async (requestId: number, reason?: string) => {
    setActionLoading(requestId);
    setActionError(null);
    try {
      await api.put(`/ap/invoice-approval-requests/${requestId}/reject`, {
        rejection_reason: reason,
      });
      // Update the request in state
      setRequests(prev =>
        prev.map(req =>
          req.id === requestId
            ? { ...req, status: 'rejected', rejected_at: new Date().toISOString() }
            : req
        )
      );
    } catch (err: any) {
      setActionError(err.response?.data?.detail || 'Failed to reject request');
    } finally {
      setActionLoading(null);
    }
  };

  const handleExport = () => {
    const csv = [
      ['Request ID', 'Supplier', 'Currency', 'Invoice Amount', 'Outstanding Amount', 'Requested Amount', 'Remaining', 'Status', 'Date'],
      ...filteredRequests.map((r) => [
        r.request_uuid,
        r.supplierName || `Supplier ${r.supplier_id}`,
        r.currency,
        formatAmount(r.total_invoice_amount),
        formatAmount(r.total_outstanding_amount),
        formatAmount(r.requested_payment_amount),
        formatAmount(r.remaining_after_request),
        getStatusLabel(r.status),
        formatDate(r.requested_at),
      ]),
    ]
      .map((row) => row.join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `approval-requests-${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleRefresh = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.get<SupplierPaymentRequest[]>('/ap/invoice-approval-requests');
      setRequests(response.data);
    } catch (err: any) {
      setError(err.response?.data?.detail || 'Failed to refresh requests');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 p-6">
      <div className="max-w-7xl mx-auto">
        {/* Header */}
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-slate-900 dark:text-white mb-2">
            Supplier Payment Approval Requests
          </h1>
          <p className="text-slate-600 dark:text-slate-400">
            Review and approve supplier payment requests with FIFO allocation
          </p>
        </div>

        {error && (
          <div className="mb-6 px-4 py-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg flex items-start gap-3">
            <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
            <p>{error}</p>
          </div>
        )}

        {actionError && (
          <div className="mb-6 px-4 py-3 bg-red-50 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-lg flex items-start gap-3">
            <AlertCircle className="w-5 h-5 mt-0.5 flex-shrink-0" />
            <p>{actionError}</p>
          </div>
        )}

        {/* Summary Cards */}
        <div className="grid grid-cols-1 md:grid-cols-5 gap-4 mb-8">
          <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Total Requests</p>
                <p className="text-2xl font-bold text-slate-900 dark:text-white mt-1">{stats.total}</p>
              </div>
              <DollarSign className="w-8 h-8 text-slate-400" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Pending</p>
                <p className="text-2xl font-bold text-yellow-600 dark:text-yellow-400 mt-1">{stats.pending}</p>
              </div>
              <Clock className="w-8 h-8 text-yellow-400" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Approved</p>
                <p className="text-2xl font-bold text-green-600 dark:text-green-400 mt-1">{stats.approved}</p>
              </div>
              <CheckCircle2 className="w-8 h-8 text-green-400" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Rejected</p>
                <p className="text-2xl font-bold text-red-600 dark:text-red-400 mt-1">{stats.rejected}</p>
              </div>
              <XCircle className="w-8 h-8 text-red-400" />
            </div>
          </div>

          <div className="bg-white dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Total Amount</p>
                <p className="text-xl font-bold text-slate-900 dark:text-white mt-1">{formatAmount(stats.totalAmount)}</p>
              </div>
              <DollarSign className="w-8 h-8 text-blue-400" />
            </div>
          </div>
        </div>

        {/* Controls */}
        <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 p-4 mb-6">
          <div className="flex flex-col md:flex-row gap-4 mb-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-2.5 w-5 h-5 text-slate-400" />
              <input
                type="text"
                placeholder="Search by request ID or supplier..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-700 text-slate-900 dark:text-white placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-500 dark:focus:ring-blue-500"
              />
            </div>

            <button
              onClick={() => setShowFilters(!showFilters)}
              className="flex items-center gap-2 px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
            >
              <Filter className="w-5 h-5" />
              Filters
            </button>

            <button
              onClick={handleRefresh}
              disabled={loading}
              className="flex items-center gap-2 px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors disabled:opacity-50"
            >
              <RefreshCw className="w-5 h-5" />
              Refresh
            </button>

            <button
              onClick={handleExport}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
            >
              <Download className="w-5 h-5" />
              Export
            </button>
          </div>

          {showFilters && (
            <div className="pt-4 border-t border-slate-200 dark:border-slate-700">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-3">Status</label>
              <div className="flex flex-wrap gap-2">
                {['All', 'pending', 'approved', 'rejected'].map((status) => (
                  <button
                    key={status}
                    onClick={() => setStatusFilter(status as any)}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors ${
                      statusFilter === status
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-100 dark:bg-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-600'
                    }`}
                  >
                    {status.charAt(0).toUpperCase() + status.slice(1)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Requests List */}
        {loading ? (
          <div className="flex items-center justify-center h-96">
            <div className="text-center">
              <div className="w-8 h-8 border-4 border-slate-200 dark:border-slate-700 border-t-blue-500 rounded-full animate-spin mx-auto mb-4"></div>
              <p className="text-slate-600 dark:text-slate-400">Loading approval requests...</p>
            </div>
          </div>
        ) : filteredRequests.length > 0 ? (
          <div className="space-y-4">
            {filteredRequests.map((request) => (
              <div
                key={request.id}
                className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden hover:shadow-lg transition-shadow"
              >
                {/* Request Header */}
                <div
                  className="p-4 border-b border-slate-200 dark:border-slate-700 cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-700/50"
                  onClick={() => setExpandedId(expandedId === request.id ? null : request.id)}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-4 flex-1">
                      <button className="flex-shrink-0">
                        {expandedId === request.id ? (
                          <ChevronUp className="w-5 h-5 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-5 h-5 text-slate-400" />
                        )}
                      </button>
                      <div className="flex-1">
                        <div className="flex items-center gap-3">
                          <p className="text-sm font-semibold text-slate-600 dark:text-slate-400 uppercase">
                            {request.request_uuid.substring(0, 8)}...
                          </p>
                          <span className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(request.status)}`}>
                            {getStatusIcon(request.status)}
                            {getStatusLabel(request.status)}
                          </span>
                        </div>
                        <p className="text-lg font-bold text-slate-900 dark:text-white mt-1">
                          {request.supplierName || `Supplier ${request.supplier_id}`}
                        </p>
                      </div>
                    </div>
                    <div className="text-right flex-shrink-0">
                      <p className="text-2xl font-bold text-slate-900 dark:text-white">
                        {formatAmount(request.requested_payment_amount)}
                      </p>
                      <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">{request.currency}</p>
                    </div>
                  </div>
                </div>

                {/* Request Details - Expanded */}
                {expandedId === request.id && (
                  <div className="p-6 bg-slate-50 dark:bg-slate-900/50 space-y-6">
                    {/* Summary Grid */}
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                      <div className="bg-white dark:bg-slate-800 rounded-lg p-3 border border-slate-200 dark:border-slate-700">
                        <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Invoice Total</p>
                        <p className="text-lg font-bold text-slate-900 dark:text-white mt-1">
                          {formatAmount(request.total_invoice_amount)}
                        </p>
                      </div>
                      <div className="bg-white dark:bg-slate-800 rounded-lg p-3 border border-slate-200 dark:border-slate-700">
                        <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Outstanding</p>
                        <p className="text-lg font-bold text-slate-900 dark:text-white mt-1">
                          {formatAmount(request.total_outstanding_amount)}
                        </p>
                      </div>
                      <div className="bg-white dark:bg-slate-800 rounded-lg p-3 border border-slate-200 dark:border-slate-700">
                        <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Requested</p>
                        <p className="text-lg font-bold text-slate-900 dark:text-white mt-1">
                          {formatAmount(request.requested_payment_amount)}
                        </p>
                      </div>
                      <div className="bg-white dark:bg-slate-800 rounded-lg p-3 border border-slate-200 dark:border-slate-700">
                        <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Remaining</p>
                        <p className="text-lg font-bold text-slate-900 dark:text-white mt-1">
                          {formatAmount(request.remaining_after_request)}
                        </p>
                      </div>
                    </div>

                    {/* Line Items */}
                    {request.items && request.items.length > 0 && (
                      <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden">
                        <div className="px-4 py-3 bg-slate-100 dark:bg-slate-700 border-b border-slate-200 dark:border-slate-700">
                          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">Invoices ({request.items.length})</p>
                        </div>
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead className="bg-slate-50 dark:bg-slate-700/50 border-b border-slate-200 dark:border-slate-700">
                              <tr>
                                <th className="text-left px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-400">Invoice #</th>
                                <th className="text-right px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-400">Total</th>
                                <th className="text-right px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-400">Outstanding</th>
                                <th className="text-right px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-400">Allocated</th>
                                <th className="text-right px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-400">Remaining</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-slate-200 dark:divide-slate-700">
                              {request.items.map((item) => (
                                <tr key={item.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                                  <td className="px-4 py-3 text-slate-900 dark:text-white font-medium">{item.invoice_number}</td>
                                  <td className="px-4 py-3 text-right text-slate-900 dark:text-white">
                                    {formatAmount(item.invoice_total)}
                                  </td>
                                  <td className="px-4 py-3 text-right text-slate-900 dark:text-white">
                                    {formatAmount(item.outstanding_amount)}
                                  </td>
                                  <td className="px-4 py-3 text-right text-green-600 dark:text-green-400 font-medium">
                                    {formatAmount(item.allocated_amount)}
                                  </td>
                                  <td className="px-4 py-3 text-right text-slate-900 dark:text-white">
                                    {formatAmount(item.remaining_amount)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Metadata */}
                    <div className="grid grid-cols-2 md:grid-cols-3 gap-4 text-sm">
                      <div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Requested Date</p>
                        <p className="text-slate-900 dark:text-white mt-1">{formatDate(request.requested_at)}</p>
                      </div>
                      <div>
                        <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Allocation Method</p>
                        <p className="text-slate-900 dark:text-white mt-1">{request.allocation_method}</p>
                      </div>
                      {request.remarks && (
                        <div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 font-semibold uppercase">Narration</p>
                          <p className="text-slate-900 dark:text-white mt-1">{request.remarks}</p>
                        </div>
                      )}
                    </div>

                    {/* Action Buttons */}
                    {request.status === 'pending' && (
                      <div className="flex gap-3 pt-4 border-t border-slate-200 dark:border-slate-700">
                        <button
                          onClick={() => handleApprove(request.id)}
                          disabled={actionLoading === request.id}
                          className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-green-600/50 text-white font-medium rounded-lg transition-colors"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          {actionLoading === request.id ? 'Approving...' : 'Approve'}
                        </button>
                        <button
                          onClick={() => handleReject(request.id)}
                          disabled={actionLoading === request.id}
                          className="flex-1 flex items-center justify-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 disabled:bg-red-600/50 text-white font-medium rounded-lg transition-colors"
                        >
                          <XCircle className="w-4 h-4" />
                          {actionLoading === request.id ? 'Rejecting...' : 'Reject'}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        ) : (
          <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 p-12 text-center">
            <DollarSign className="w-12 h-12 text-slate-400 mx-auto mb-4 opacity-50" />
            <p className="text-lg text-slate-600 dark:text-slate-400">No approval requests found</p>
            <p className="text-sm text-slate-500 dark:text-slate-500 mt-2">
              Send invoices for approval from the Supplier Details page to create requests
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export default SuppliersPaymentRequest;
