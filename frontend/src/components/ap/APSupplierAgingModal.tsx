import React, { useState, useEffect } from 'react';
import { X, ChevronDown, Search, Download } from 'lucide-react';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';

interface Invoice {
  invoice_number: string;
  invoice_date: string;
  days_old: number;
  total_amount: number;
  paid_amount: number;
  outstanding_amount: number;
  aging_bucket: string;
  currency: string;
}

interface SupplierInfo {
  supplier_name: string;
  supplier_key: string;
  currency: string;
  invoice_count: number;
  aging_summary: {
    '0-30': number;
    '31-60': number;
    '61-90': number;
    '91+': number;
    overdue: number;
    total: number;
  };
}

interface APSupplierAgingModalProps {
  isOpen: boolean;
  onClose: () => void;
  supplierKey?: string;
  selectedDate?: string;
}

const getBucketColor = (bucket: string): string => {
  switch (bucket) {
    case '0-30':
      return 'bg-green-50 border-green-200';
    case '31-60':
      return 'bg-orange-50 border-orange-200';
    case '61-90':
      return 'bg-amber-50 border-amber-200';
    case '91+':
      return 'bg-red-50 border-red-200';
    default:
      return 'bg-neutral-50 border-neutral-200';
  }
};

const getBucketTextColor = (bucket: string): string => {
  switch (bucket) {
    case '0-30':
      return 'text-green-700';
    case '31-60':
      return 'text-orange-700';
    case '61-90':
      return 'text-amber-700';
    case '91+':
      return 'text-red-700';
    default:
      return 'text-neutral-700';
  }
};

const formatINR = (val: number, currencyCode?: string) =>
  val > 0 ? formatCurrency(val, { currencyCode }) : '-';

export const APSupplierAgingModal: React.FC<APSupplierAgingModalProps> = ({
  isOpen,
  onClose,
  supplierKey,
  selectedDate,
}) => {
  const [loading, setLoading] = useState(false);
  const [supplierInfo, setSupplierInfo] = useState<SupplierInfo | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortField, setSortField] = useState<'invoice_number' | 'invoice_date' | 'outstanding_amount' | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc' | null>(null);
  const [expandedBuckets, setExpandedBuckets] = useState<Set<string>>(new Set(['0-30', '31-60', '61-90', '91+']));

  useEffect(() => {
    if (isOpen && supplierKey) {
      loadSupplierInvoices();
    }
  }, [isOpen, supplierKey, selectedDate]);

  const loadSupplierInvoices = async () => {
    setLoading(true);
    try {
      const params = selectedDate ? { date_str: selectedDate } : {};
      const response = await api.get(`/ap/aging/${supplierKey}/invoices`, { params });
      setSupplierInfo(response.data.supplier_info);
      setInvoices(response.data.invoices || []);
    } catch (error) {
      console.error('Failed to load supplier invoices:', error);
    } finally {
      setLoading(false);
    }
  };

  const filteredInvoices = invoices.filter(inv =>
    !searchQuery.trim() || inv.invoice_number.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  let sortedInvoices = [...filteredInvoices];
  if (sortField && sortOrder) {
    sortedInvoices.sort((a, b) => {
      let aVal, bVal;
      if (sortField === 'invoice_number') {
        aVal = a.invoice_number;
        bVal = b.invoice_number;
        return sortOrder === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      } else if (sortField === 'invoice_date') {
        aVal = new Date(a.invoice_date).getTime();
        bVal = new Date(b.invoice_date).getTime();
        return sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
      } else if (sortField === 'outstanding_amount') {
        aVal = a.outstanding_amount;
        bVal = b.outstanding_amount;
        return sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
      }
      return 0;
    });
  }

  const groupedByBucket = {
    '0-30': sortedInvoices.filter(inv => inv.aging_bucket === '0-30'),
    '31-60': sortedInvoices.filter(inv => inv.aging_bucket === '31-60'),
    '61-90': sortedInvoices.filter(inv => inv.aging_bucket === '61-90'),
    '91+': sortedInvoices.filter(inv => inv.aging_bucket === '91+'),
  };

  const toggleBucket = (bucket: string) => {
    const newExpanded = new Set(expandedBuckets);
    if (newExpanded.has(bucket)) {
      newExpanded.delete(bucket);
    } else {
      newExpanded.add(bucket);
    }
    setExpandedBuckets(newExpanded);
  };

  const exportCSV = () => {
    if (!supplierInfo) return;

    const headers = ['Invoice Number', 'Invoice Date', 'Days Old', 'Total Amount', 'Paid Amount', 'Outstanding', 'Aging Bucket'];
    const rows = sortedInvoices.map(inv => [
      inv.invoice_number,
      inv.invoice_date,
      inv.days_old,
      inv.total_amount,
      inv.paid_amount,
      inv.outstanding_amount,
      inv.aging_bucket,
    ]);

    const csv = [headers, ...rows].map(row => row.map(v => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ap_aging_${supplierInfo.supplier_key}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-xl max-w-5xl w-full max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-neutral-200 flex-shrink-0">
          <div>
            <h2 className="text-xl font-bold text-neutral-900">
              {supplierInfo?.supplier_name || 'Supplier Aging Details'}
            </h2>
            <p className="text-xs text-neutral-500 mt-1">Supplier Key: {supplierInfo?.supplier_key}</p>
          </div>
          <button
            onClick={onClose}
            className="text-neutral-400 hover:text-neutral-600 transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        {/* Summary Cards */}
        {supplierInfo && (
          <div className="px-6 py-4 bg-neutral-50 border-b border-neutral-200 flex-shrink-0">
            <div className="grid grid-cols-5 gap-3">
              <div className="bg-white rounded p-3 border border-green-200">
                <div className="text-xs text-neutral-600 font-medium">Current (0-30)</div>
                <div className="text-sm font-bold text-green-700 mt-1">{formatINR(supplierInfo.aging_summary['0-30'], supplierInfo.currency)}</div>
              </div>
              <div className="bg-white rounded p-3 border border-orange-200">
                <div className="text-xs text-neutral-600 font-medium">31-60</div>
                <div className="text-sm font-bold text-orange-700 mt-1">{formatINR(supplierInfo.aging_summary['31-60'], supplierInfo.currency)}</div>
              </div>
              <div className="bg-white rounded p-3 border border-amber-200">
                <div className="text-xs text-neutral-600 font-medium">61-90</div>
                <div className="text-sm font-bold text-amber-700 mt-1">{formatINR(supplierInfo.aging_summary['61-90'], supplierInfo.currency)}</div>
              </div>
              <div className="bg-white rounded p-3 border border-red-200">
                <div className="text-xs text-neutral-600 font-medium">90+</div>
                <div className="text-sm font-bold text-red-700 mt-1">{formatINR(supplierInfo.aging_summary['91+'], supplierInfo.currency)}</div>
              </div>
              <div className="bg-white rounded p-3 border border-neutral-300">
                <div className="text-xs text-neutral-600 font-medium">Total O/S</div>
                <div className="text-sm font-bold text-neutral-900 mt-1">{formatINR(supplierInfo.aging_summary.total, supplierInfo.currency)}</div>
              </div>
            </div>
          </div>
        )}

        {/* Search and Export */}
        <div className="px-6 py-3 border-b border-neutral-200 flex items-center justify-between gap-3 flex-shrink-0">
          <div className="relative flex-1 min-w-[250px]">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search by invoice number..."
              className="w-full pl-8 pr-3 py-1.5 border border-neutral-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 focus:border-blue-400 bg-neutral-50"
            />
          </div>
          <button
            onClick={exportCSV}
            className="flex items-center gap-1 px-3 py-1.5 text-xs border border-neutral-200 rounded hover:bg-neutral-100 transition-colors text-neutral-700 font-medium"
          >
            <Download size={14} />
            Export CSV
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center py-16">
              <div className="text-neutral-400">Loading invoices...</div>
            </div>
          ) : invoices.length === 0 ? (
            <div className="flex items-center justify-center py-16">
              <div className="text-neutral-400">No invoices found</div>
            </div>
          ) : (
            <div className="divide-y divide-neutral-200">
              {Object.entries(groupedByBucket).map(([bucket, bucketInvoices]) => (
                <div key={bucket} className={`${getBucketColor(bucket)}`}>
                  {/* Bucket Header */}
                  <button
                    onClick={() => toggleBucket(bucket)}
                    className="w-full px-6 py-3 flex items-center justify-between hover:bg-opacity-75 transition-colors"
                  >
                    <div className="flex items-center gap-3">
                      <ChevronDown
                        size={16}
                        className={`transition-transform ${expandedBuckets.has(bucket) ? '' : '-rotate-90'}`}
                      />
                      <span className={`font-semibold text-sm ${getBucketTextColor(bucket)}`}>
                        {bucket === '0-30' ? 'Current (0-30 days)' : `${bucket} days`}
                      </span>
                      <span className="text-xs text-neutral-600 ml-2">
                        ({bucketInvoices.length} invoices)
                      </span>
                    </div>
                    <span className={`font-bold ${getBucketTextColor(bucket)}`}>
                      {formatINR(bucketInvoices.reduce((sum, inv) => sum + inv.outstanding_amount, 0), supplierInfo.currency)}
                    </span>
                  </button>

                  {/* Invoices in bucket */}
                  {expandedBuckets.has(bucket) && bucketInvoices.length > 0 && (
                    <div className="px-6 pb-3 space-y-2">
                      {bucketInvoices.map((inv, idx) => (
                        <div
                          key={idx}
                          className="bg-white rounded border border-neutral-200 p-3 flex items-center justify-between hover:shadow-sm transition-shadow"
                        >
                          <div className="flex-1">
                            <div className="text-sm font-semibold text-neutral-900">{inv.invoice_number}</div>
                            <div className="text-xs text-neutral-500 mt-1">
                              Invoice Date: {inv.invoice_date} • {inv.days_old} days old
                            </div>
                          </div>
                          <div className="text-right ml-4">
                            <div className="text-xs text-neutral-600 mb-1">Outstanding</div>
                            <div className="text-sm font-bold text-neutral-900">
                              {formatINR(inv.outstanding_amount, inv.currency)}
                            </div>
                            <div className="text-xs text-neutral-500 mt-1">
                              Paid: {formatINR(inv.paid_amount, inv.currency)} / Total: {formatINR(inv.total_amount, inv.currency)}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-neutral-200 flex justify-end gap-2 flex-shrink-0">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm border border-neutral-200 rounded hover:bg-neutral-50 transition-colors text-neutral-700 font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default APSupplierAgingModal;
