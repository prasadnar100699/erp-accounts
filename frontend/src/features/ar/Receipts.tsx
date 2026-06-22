// src/features/ar/Receipts.tsx
import React, { useState, useMemo } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { 
  Download, 
  AlertCircle, 
  Filter, 
  CheckCircle, 
  XCircle, 
  FileDown,
  RefreshCw
} from 'lucide-react';
import api from '@/lib/api';
import toast from 'react-hot-toast';

import ReceiptPreviewModal from './ReceiptPreviewModal';   // ← Create this file (code below)

interface Receipt {
  receipt_id: number;
  receipt_no: string;
  receipt_date: string;
  client_name: string;
  receipt_amount: number;
  allocated_amount: number;
  unallocated_amount: number;
  receipt_mode: string;
  payment_type: string;
  receipt_status: string;
}

type DateFilter = 'all' | 'today' | 'yesterday' | 'thisMonth' | 'last30' | 'custom';

export default function Receipts() {
  const queryClient = useQueryClient();
  const [previewReceipt, setPreviewReceipt] = useState<Receipt | null>(null);

  const [dateFilter, setDateFilter] = useState<DateFilter>('all');
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [modeFilter, setModeFilter] = useState('all');
  const [typeFilter, setTypeFilter] = useState('all');

  const { 
    data: allReceipts = [], 
    isLoading, 
    error,
    isFetching,
    refetch 
  } = useQuery<Receipt[]>({
    queryKey: ['receipts'],
    queryFn: async () => {
      const res = await api.get('/ar/receipts?limit=100');
      return res.data.data ?? res.data ?? [];
    },
  });

  const [processingIds, setProcessingIds] = useState<Set<number>>(new Set());

  const normalizeType = (type: string | undefined): string => {
    if (!type) return '';
    return type
      .toUpperCase()
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const getTypeBadge = (rawType: string | undefined) => {
    const norm = normalizeType(rawType);
    if (norm.includes('AGAINST INVOICE')) return { label: 'Against Invoice', className: 'bg-green-100 text-green-800 border border-green-300' };
    if (norm.includes('ON ACCOUNT')) return { label: 'On Account', className: 'bg-blue-100 text-blue-800 border border-blue-300' };
    if (norm.includes('ADVANCE')) return { label: 'Advance', className: 'bg-purple-100 text-purple-800 border border-purple-300' };
    return { label: norm || '—', className: 'bg-gray-100 text-gray-700 border border-gray-200' };
  };

  const getStatusBadge = (status: string | undefined) => {
    const norm = (status || '').replace('RECEIPT_', '').replace('_', ' ').toUpperCase();
    if (norm === 'CONFIRMED') return { label: 'Confirmed', className: 'bg-green-100 text-green-800 border border-green-300' };
    if (norm === 'CREATED') return { label: 'Pending Approval', className: 'bg-yellow-100 text-yellow-800 border border-yellow-300 animate-pulse' };
    if (norm === 'REVERSED') return { label: 'Reversed', className: 'bg-red-100 text-red-800 border border-red-300' };
    return { label: norm || 'Unknown', className: 'bg-gray-100 text-gray-700 border border-gray-200' };
  };

  const filteredReceipts = useMemo(() => {
    let list = [...allReceipts];

    if (modeFilter !== 'all') {
      const term = modeFilter.toLowerCase();
      list = list.filter((r) => (r.receipt_mode || '').toLowerCase().includes(term));
    }

    if (typeFilter !== 'all') {
      const target = normalizeType(typeFilter);
      list = list.filter((r) => normalizeType(r.payment_type).includes(target));
    }

    if (dateFilter !== 'all') {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      let start: Date | null = null;
      let end = new Date(today);
      end.setHours(23, 59, 59, 999);

      if (dateFilter === 'today') start = new Date(today);
      else if (dateFilter === 'yesterday') { start = new Date(today); start.setDate(today.getDate() - 1); }
      else if (dateFilter === 'thisMonth') start = new Date(today.getFullYear(), today.getMonth(), 1);
      else if (dateFilter === 'last30') { start = new Date(today); start.setDate(today.getDate() - 30); }
      else if (dateFilter === 'custom' && customFrom && customTo) {
        start = new Date(customFrom);
        end = new Date(customTo);
      }

      if (start) {
        list = list.filter((r) => {
          if (!r.receipt_date) return false;
          const d = new Date(r.receipt_date);
          const receiptDateOnly = new Date(d.getFullYear(), d.getMonth(), d.getDate());
          return receiptDateOnly >= start! && receiptDateOnly <= end;
        });
      }
    }

    return list;
  }, [allReceipts, dateFilter, customFrom, customTo, modeFilter, typeFilter]);

  const totals = useMemo(() => ({
    amount: filteredReceipts.reduce((sum, r) => sum + (r.receipt_amount || 0), 0),
    allocated: filteredReceipts.reduce((sum, r) => sum + (r.allocated_amount || 0), 0),
    unallocated: filteredReceipts.reduce((sum, r) => sum + (r.unallocated_amount || 0), 0),
  }), [filteredReceipts]);

  const formatNum = (n: number) => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const formatDate = (iso: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    } catch {
      return iso.split('T')[0] || 'Invalid';
    }
  };

  const handleApprove = async (receiptId: number) => {
    if (!window.confirm('Approve this receipt? This will post it to the ledger.')) return;

    setProcessingIds(prev => new Set([...prev, receiptId]));
    const toastId = toast.loading('Approving receipt...');

    try {
      await api.post(`/ar/receipts/${receiptId}/approve`);
      toast.success('Receipt approved successfully', { id: toastId });

      queryClient.setQueryData<Receipt[]>(['receipts'], old =>
        old?.map(r => r.receipt_id === receiptId ? { ...r, receipt_status: 'RECEIPT_CONFIRMED' } : r)
      );
      await queryClient.invalidateQueries({ queryKey: ['receipts'] });
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to approve receipt', { id: toastId });
    } finally {
      setProcessingIds(prev => {
        const next = new Set(prev);
        next.delete(receiptId);
        return next;
      });
    }
  };

  const handleReject = async (receiptId: number) => {
    const reason = window.prompt('Reason for rejection (optional):');
    if (reason === null) return;

    setProcessingIds(prev => new Set([...prev, receiptId]));
    const toastId = toast.loading('Rejecting receipt...');

    try {
      await api.post(`/ar/receipts/${receiptId}/reject`, { reason: reason || 'No reason provided' });
      toast.success('Receipt rejected', { id: toastId });

      queryClient.setQueryData<Receipt[]>(['receipts'], old =>
        old?.map(r => r.receipt_id === receiptId ? { ...r, receipt_status: 'RECEIPT_REVERSED' } : r)
      );
      await queryClient.invalidateQueries({ queryKey: ['receipts'] });
    } catch (err: any) {
      toast.error(err.response?.data?.detail || 'Failed to reject receipt', { id: toastId });
    } finally {
      setProcessingIds(prev => {
        const next = new Set(prev);
        next.delete(receiptId);
        return next;
      });
    }
  };

  if (isLoading) {
    return (
      <div className="flex h-full items-center justify-center text-slate-500">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500" />
        <span className="ml-4">Loading receipts...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex h-full flex-col items-center justify-center text-red-600 p-8 text-center">
        <AlertCircle size={64} className="mb-6 opacity-80" />
        <h3 className="text-2xl font-semibold mb-3">Failed to load receipts</h3>
        <p className="mb-6 max-w-md">{(error as any)?.message || 'Server error - check logs'}</p>
        <button onClick={() => window.location.reload()} className="px-6 py-3 bg-red-600 text-white rounded-lg hover:bg-red-700 transition">
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Filter Bar */}
      <div className="border-b bg-slate-50 px-6 py-4 flex items-center gap-4 flex-wrap shadow-sm">
        <div className="flex items-center gap-2 text-slate-700 font-medium">
          <Filter size={18} />
          <span>Filters</span>
        </div>

        <select value={dateFilter} onChange={e => setDateFilter(e.target.value as DateFilter)}
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white shadow-sm min-w-[150px]">
          <option value="all">All Dates</option>
          <option value="today">Today</option>
          <option value="yesterday">Yesterday</option>
          <option value="thisMonth">This Month</option>
          <option value="last30">Last 30 Days</option>
          <option value="custom">Custom Range</option>
        </select>

        {dateFilter === 'custom' && (
          <div className="flex items-center gap-3">
            <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white shadow-sm" />
            <span className="text-slate-500">to</span>
            <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
              className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white shadow-sm" />
          </div>
        )}

        <select value={modeFilter} onChange={e => setModeFilter(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white shadow-sm min-w-[160px]">
          <option value="all">All Modes</option>
          <option value="CASH">Cash</option>
          <option value="UPI">UPI</option>
          <option value="CHEQUE">Cheque</option>
          <option value="DD">Demand Draft</option>
          <option value="BANK_TRANSFER">Bank Transfer</option>
        </select>

        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value)}
          className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white shadow-sm min-w-[160px]">
          <option value="all">All Types</option>
          <option value="AGAINST INVOICE">Against Invoice</option>
          <option value="ON ACCOUNT">On Account</option>
          <option value="ADVANCE">Advance</option>
        </select>

        <div className="ml-auto flex items-center gap-3">
          <button onClick={() => refetch()} disabled={isFetching}
            className="flex items-center gap-2 px-4 py-2 border border-slate-300 rounded-lg hover:bg-slate-100 transition text-sm font-medium shadow-sm">
            <RefreshCw size={16} className={isFetching ? 'animate-spin' : ''} />
            Refresh
          </button>

          <button className="flex items-center gap-2 px-5 py-2 border border-emerald-600 text-emerald-700 rounded-lg hover:bg-emerald-50 transition text-sm font-medium shadow-sm">
            <Download size={16} />
            Export
          </button>
        </div>
      </div>

      {/* Totals */}
      <div className="px-6 py-4 border-b bg-white flex items-center gap-12 text-sm shadow-sm">
        <div><span className="text-slate-600 font-medium">Total Receipts:</span> <span className="font-bold text-slate-900">{formatNum(totals.amount)}</span></div>
        <div><span className="text-slate-600 font-medium">Allocated:</span> <span className="font-bold text-emerald-700">{formatNum(totals.allocated)}</span></div>
        <div><span className="text-slate-600 font-medium">Unallocated:</span> <span className="font-bold text-orange-600">{formatNum(totals.unallocated)}</span></div>
        <div className="ml-auto text-slate-500 text-sm font-medium">Showing {filteredReceipts.length} receipts</div>
      </div>

      {/* Table */}
      <div className="flex-1 overflow-auto">
        <table className="w-full border-collapse text-sm">
          <thead className="bg-slate-100 sticky top-0 z-10 border-b shadow-sm">
            <tr className="text-xs font-semibold text-slate-700 uppercase tracking-wider">
              <th className="px-6 py-4 text-left">RECEIPT NO</th>
              <th className="px-4 py-4 text-left">DATE</th>
              <th className="px-4 py-4 text-left">CUSTOMER</th>
              <th className="px-4 py-4 text-right">AMOUNT</th>
              <th className="px-4 py-4 text-right">ALLOCATED</th>
              <th className="px-4 py-4 text-right">UNALLOCATED</th>
              <th className="px-4 py-4 text-left">MODE</th>
              <th className="px-4 py-4 text-left">TYPE</th>
              <th className="px-4 py-4 text-left">STATUS</th>
              <th className="px-4 py-4 text-center">ACTIONS</th>
            </tr>
          </thead>
          <tbody>
            {filteredReceipts.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-20 text-center text-slate-500 italic">
                  No receipts match the selected filters
                </td>
              </tr>
            ) : (
              filteredReceipts.map((r) => {
                const typeBadge = getTypeBadge(r.payment_type);
                const statusBadge = getStatusBadge(r.receipt_status);
                const isPending = r.receipt_status === 'RECEIPT_CREATED';
                const isConfirmed = r.receipt_status === 'RECEIPT_CONFIRMED';
                const isProcessing = processingIds.has(r.receipt_id);

                return (
                  <tr key={r.receipt_id} className="border-b hover:bg-slate-50/80 transition-colors">
                    <td className="px-6 py-4 font-medium text-slate-900">{r.receipt_no}</td>
                    <td className="px-4 py-4 text-slate-700">{formatDate(r.receipt_date)}</td>
                    <td className="px-4 py-4 text-slate-800 font-medium">{r.client_name}</td>
                    <td className="px-4 py-4 text-right font-semibold text-slate-900">{formatNum(r.receipt_amount)}</td>
                    <td className="px-4 py-4 text-right font-semibold text-emerald-700">{formatNum(r.allocated_amount)}</td>
                    <td className="px-4 py-4 text-right font-semibold">
                      {r.unallocated_amount > 0 ? <span className="text-orange-600">{formatNum(r.unallocated_amount)}</span> : '—'}
                    </td>
                    <td className="px-4 py-4 uppercase text-xs font-medium text-slate-700">
                      {(r.receipt_mode || '—').replace('_', ' ')}
                    </td>
                    <td className="px-4 py-4">
                      <span className={`px-2.5 py-1 text-xs font-medium rounded-full ${typeBadge.className}`}>
                        {typeBadge.label}
                      </span>
                    </td>
                    <td className="px-4 py-4">
                      <span className={`px-2.5 py-1 text-xs font-medium rounded-full ${statusBadge.className}`}>
                        {statusBadge.label}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-center">
                      {isPending ? (
                        <div className="flex justify-center gap-3">
                          <button
                            onClick={() => handleApprove(r.receipt_id)}
                            disabled={isProcessing}
                            title="Approve receipt"
                            className={`p-1.5 rounded-full transition ${isProcessing ? 'bg-gray-200 cursor-not-allowed' : 'bg-green-100 hover:bg-green-200 text-green-700'}`}
                          >
                            <CheckCircle size={18} />
                          </button>
                          <button
                            onClick={() => handleReject(r.receipt_id)}
                            disabled={isProcessing}
                            title="Reject receipt"
                            className={`p-1.5 rounded-full transition ${isProcessing ? 'bg-gray-200 cursor-not-allowed' : 'bg-red-100 hover:bg-red-200 text-red-700'}`}
                          >
                            <XCircle size={18} />
                          </button>
                        </div>
                      ) : isConfirmed && (
                        <button
                          onClick={() => setPreviewReceipt(r)}
                          title="Preview & Download Receipt"
                          className="p-1.5 rounded-full hover:bg-indigo-100 text-indigo-700 transition"
                        >
                          <FileDown size={18} />
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>

          {filteredReceipts.length > 0 && (
            <tfoot className="bg-slate-50 font-semibold border-t-2 border-slate-200 sticky bottom-0 z-10">
              <tr>
                <td className="px-6 py-4 text-slate-900">TOTAL</td>
                <td colSpan={2} />
                <td className="px-4 py-4 text-right text-slate-900">{formatNum(totals.amount)}</td>
                <td className="px-4 py-4 text-right text-emerald-700">{formatNum(totals.allocated)}</td>
                <td className="px-4 py-4 text-right text-orange-600">{formatNum(totals.unallocated)}</td>
                <td colSpan={4} />
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* PDF Preview Modal */}
      {previewReceipt && (
        <ReceiptPreviewModal
          receipt={previewReceipt}
          onClose={() => setPreviewReceipt(null)}
        />
      )}
    </div>
  );
}