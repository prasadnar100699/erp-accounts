import React, { useState, useEffect } from 'react';
import { X, Download, ChevronDown, ChevronUp } from 'lucide-react';
import api from '@/lib/api';
import { formatCurrency } from '@/lib/currencyFormatting';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  clientId: number | null;
  selectedDate?: string;
}

interface Invoice {
  invoice_state_id: number;
  invoice_number: string;
  invoice_date: string;
  days_old: number;
  outstanding_amount: number;
  aging_bucket: string;
  currency: string;
}

interface CustomerInfo {
  client_id: number;
  customer_name: string;
  currency: string;
  invoice_count: number;
  aging_summary: {
    '0-30': number;
    '31-60': number;
    '61-90': number;
    '91+': number;
    total: number;
  };
}

export const ARCustomerAgingModal: React.FC<Props> = ({
  isOpen,
  onClose,
  clientId,
  selectedDate,
}) => {
  const [loading, setLoading] = useState(false);
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedBuckets, setExpandedBuckets] = useState<{
    [key: string]: boolean;
  }>({
    '0-30': true,
    '31-60': true,
    '61-90': true,
    '91+': true,
  });

  useEffect(() => {
    if (!isOpen || !clientId) return;

    setLoading(true);
    const params = selectedDate ? { date_str: selectedDate } : {};
    
    api
      .get(`/ar/aging/${clientId}/invoices`, { params })
      .then((res) => {
        setCustomerInfo(res.data.customer_info);
        setInvoices(res.data.invoices);
      })
      .catch((err) => {
        console.error('Error fetching AR aging invoices:', err);
        setInvoices([]);
        setCustomerInfo(null);
      })
      .finally(() => setLoading(false));
  }, [isOpen, clientId, selectedDate]);

  const bucketInvoices = {
    '0-30': invoices.filter((inv) => inv.aging_bucket === '0-30'),
    '31-60': invoices.filter((inv) => inv.aging_bucket === '31-60'),
    '61-90': invoices.filter((inv) => inv.aging_bucket === '61-90'),
    '91+': invoices.filter((inv) => inv.aging_bucket === '91+'),
  };

  const filteredInvoices = Object.entries(bucketInvoices)
    .map(([bucket, invs]) => [
      bucket,
      invs.filter(
        (inv) =>
          !searchQuery.trim() ||
          inv.invoice_number.toLowerCase().includes(searchQuery.trim().toLowerCase())
      ),
    ])
    .reduce((acc, [bucket, invs]) => ({ ...acc, [bucket]: invs }), {} as { [key: string]: Invoice[] });

  const exportCSV = () => {
    if (!customerInfo) return;
    
    const headers = [
      'CUSTOMER',
      'INVOICE_NUMBER',
      'INVOICE_DATE',
      'DAYS_OLD',
      'OUTSTANDING_AMOUNT',
      'AGING_BUCKET',
    ];
    
    const rows = invoices.map((inv) => [
      customerInfo.customer_name,
      inv.invoice_number,
      new Date(inv.invoice_date).toLocaleDateString('en-IN'),
      inv.days_old,
      inv.outstanding_amount,
      inv.aging_bucket,
    ]);
    
    const csv = [headers, ...rows].map((row) => row.map((v) => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ar_aging_${customerInfo.customer_name}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const formatINR = (val: number, currencyCode?: string) =>
    val > 0 ? formatCurrency(val, { currencyCode }) : '-';

  const getBucketColor = (bucket: string) => {
    if (bucket === '0-30') return 'bg-green-50 border-green-200 text-green-700';
    if (bucket === '31-60') return 'bg-orange-50 border-orange-200 text-orange-700';
    if (bucket === '61-90') return 'bg-amber-50 border-amber-200 text-amber-700';
    return 'bg-red-50 border-red-200 text-red-700';
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-white rounded-lg shadow-2xl max-w-4xl w-full max-h-[90vh] overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-neutral-200 bg-neutral-50">
          <div>
            <h2 className="text-xl font-bold text-neutral-900">
              {customerInfo?.customer_name || 'Customer Aging Details'}
            </h2>
            <p className="text-sm text-neutral-500 mt-1">
              Invoice aging breakdown - {invoices.length} invoices
            </p>
          </div>
          <button
            onClick={onClose}
            className="p-2 hover:bg-neutral-200 rounded-lg transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Summary Cards */}
        {customerInfo && (
          <div className="border-b border-neutral-200 px-6 py-4">
            <div className="grid grid-cols-5 gap-3">
              <div className="bg-green-50 rounded-lg p-3 border border-green-200">
                <div className="text-xs font-semibold text-green-700 uppercase">0-30</div>
                <div className="text-base font-bold text-green-900 mt-1">
                  {formatINR(customerInfo.aging_summary['0-30'], customerInfo.currency)}
                </div>
              </div>
              <div className="bg-orange-50 rounded-lg p-3 border border-orange-200">
                <div className="text-xs font-semibold text-orange-700 uppercase">31-60</div>
                <div className="text-base font-bold text-orange-900 mt-1">
                  {formatINR(customerInfo.aging_summary['31-60'], customerInfo.currency)}
                </div>
              </div>
              <div className="bg-amber-50 rounded-lg p-3 border border-amber-200">
                <div className="text-xs font-semibold text-amber-700 uppercase">61-90</div>
                <div className="text-base font-bold text-amber-900 mt-1">
                  {formatINR(customerInfo.aging_summary['61-90'], customerInfo.currency)}
                </div>
              </div>
              <div className="bg-red-50 rounded-lg p-3 border border-red-200">
                <div className="text-xs font-semibold text-red-700 uppercase">90+</div>
                <div className="text-base font-bold text-red-900 mt-1">
                  {formatINR(customerInfo.aging_summary['91+'], customerInfo.currency)}
                </div>
              </div>
              <div className="bg-neutral-100 rounded-lg p-3 border border-neutral-300">
                <div className="text-xs font-semibold text-neutral-700 uppercase">Total</div>
                <div className="text-base font-bold text-neutral-900 mt-1">
                  {formatINR(customerInfo.aging_summary.total, customerInfo.currency)}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Search & Export */}
        <div className="px-6 py-3 bg-neutral-50 border-b border-neutral-200 flex items-center gap-3">
          <input
            type="text"
            placeholder="Search invoice..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="flex-1 px-3 py-1.5 border border-neutral-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-400"
          />
          <button
            onClick={exportCSV}
            className="flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Download size={14} />
            Export
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto">
          {loading ? (
            <div className="flex items-center justify-center h-40 text-neutral-500">
              Loading invoices...
            </div>
          ) : invoices.length === 0 ? (
            <div className="flex items-center justify-center h-40 text-neutral-500">
              No invoices found
            </div>
          ) : (
            <div className="p-6 space-y-4">
              {Object.entries(filteredInvoices).map(([bucket, buckInvoices]) => (
                <div key={bucket}>
                  {/* Bucket Header */}
                  <button
                    onClick={() =>
                      setExpandedBuckets((prev) => ({
                        ...prev,
                        [bucket]: !prev[bucket],
                      }))
                    }
                    className={`w-full p-3 rounded-lg border flex items-center justify-between font-semibold text-sm ${getBucketColor(
                      bucket
                    )}`}
                  >
                    <span>{bucket} Days ({buckInvoices.length})</span>
                    {expandedBuckets[bucket] ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                  </button>

                  {/* Invoices List */}
                  {expandedBuckets[bucket] && buckInvoices.length > 0 && (
                    <div className="mt-2 space-y-1 ml-2 pl-4 border-l-2 border-neutral-200">
                      {buckInvoices.map((inv) => (
                        <div key={inv.invoice_state_id} className="py-2 text-xs">
                          <div className="flex justify-between items-start">
                            <div className="flex-1">
                              <div className="font-semibold text-neutral-900">
                                {inv.invoice_number}
                              </div>
                              <div className="text-neutral-500 mt-0.5">
                                {new Date(inv.invoice_date).toLocaleDateString('en-IN')} ({inv.days_old}d)
                              </div>
                            </div>
                            <div className="text-right font-semibold text-neutral-900">
                              {formatINR(inv.outstanding_amount, inv.currency)}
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
        <div className="border-t border-neutral-200 px-6 py-3 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium border border-neutral-300 rounded-lg hover:bg-neutral-100 transition-colors"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

export default ARCustomerAgingModal;
