import React, { useState, useEffect } from 'react';
import api from '@/lib/api';
import { Search, Calendar, FileSpreadsheet } from 'lucide-react';

interface InvoiceRecord {
  invoice_number: string;
  invoice_date: string;
  aging_bucket: string;
  outstanding: number;
  currency?: string;
}

interface SupplierInfo {
  supplier_name: string;
  invoice_count: number;
  aging: {
    '0-30': number;
    '31-60': number;
    '61-90': number;
    '91+': number;
    overdue: number;
    total: number;
  };
}

interface Props {
  supplier_key: string;
  onClose: () => void;
}

const SupplierInvoiceAging: React.FC<Props> = ({ supplier_key, onClose }) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [invoiceData, setInvoiceData] = useState<InvoiceRecord[]>([]);
  const [supplierInfo, setSupplierInfo] = useState<SupplierInfo | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const dateRef = React.useRef<HTMLDivElement>(null);

  useEffect(() => {
    setLoading(true);
    const params = selectedDate ? `?date=${selectedDate}` : '';
    api.get(`/ap/supplier-invoices/${supplier_key}${params}`)
      .then(res => {
        setInvoiceData(res.data.invoices || []);
        setSupplierInfo(res.data.supplierInfo || null);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [supplier_key, selectedDate]);

  let filteredData = invoiceData.filter(r =>
    !searchQuery.trim() || r.invoice_number.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  // Sorting logic can be added here if needed

  const exportCSV = () => {
    const headers = ['INVOICE NUMBER', 'INVOICE DATE', 'AGING BUCKET', 'OUTSTANDING', 'CURRENCY'];
    const rows = filteredData.map(r => [
      r.invoice_number,
      r.invoice_date,
      r.aging_bucket,
      r.outstanding,
      r.currency || '',
    ]);
    const csv = [headers, ...rows].map(row => row.map(v => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `supplier_${supplier_key}_invoice_aging.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-20 z-50 flex items-center justify-center">
      <div className="bg-white rounded shadow-lg w-[900px] max-w-full p-6 relative">
        <button className="absolute top-3 right-3 text-xs border border-neutral-200 rounded px-2 py-1 bg-neutral-50 hover:bg-neutral-100" onClick={onClose}>Close</button>
        {supplierInfo && (
          <div className="mb-4">
            <div className="text-lg font-bold text-neutral-900 mb-1">{supplierInfo.supplier_name}</div>
            <div className="text-xs text-neutral-700 mb-2">Invoices: <span className="font-semibold">{supplierInfo.invoice_count}</span></div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold tracking-wide mb-2">
              <div className="flex items-baseline gap-1 text-green-700">
                Current: <span className="font-bold">{supplierInfo.aging['0-30']}</span>
              </div>
              <div className="flex items-baseline gap-1 text-orange-600">
                31-60: <span className="font-bold">{supplierInfo.aging['31-60']}</span>
              </div>
              <div className="flex items-baseline gap-1 text-amber-600">
                61-90: <span className="font-bold">{supplierInfo.aging['61-90']}</span>
              </div>
              <div className="flex items-baseline gap-1 text-red-700">
                &gt;90: <span className="font-bold">{supplierInfo.aging['91+']}</span>
              </div>
              <div className="flex items-baseline gap-1 text-red-600 font-semibold">
                Overdue: <span className="font-bold">{supplierInfo.aging.overdue}</span>
              </div>
              <div className="flex items-baseline gap-1 text-neutral-900 font-bold">
                Total AP: <span className="font-bold">{supplierInfo.aging.total}</span>
              </div>
            </div>
          </div>
        )}
        <div className="flex items-center gap-2 mb-3">
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search invoices..."
              className="w-full pl-8 pr-3 py-1.5 border border-neutral-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 focus:border-blue-400 bg-neutral-50"
            />
          </div>
          <button
            onClick={exportCSV}
            className="flex items-center gap-1 px-3 py-1.5 text-xs border border-neutral-200 rounded hover:bg-neutral-100 transition-colors text-neutral-700 font-medium"
          >
            <FileSpreadsheet size={14} />
            Export CSV
          </button>
          <div className="relative" ref={dateRef}>
            <button
              className="flex items-center gap-1 px-3 py-1.5 text-xs border border-neutral-200 rounded hover:bg-neutral-100 transition-colors text-neutral-700 font-medium"
              onClick={() => setShowDatePicker(v => !v)}
            >
              <Calendar size={14} />
              {selectedDate ? (
                <span className="font-semibold text-blue-700">{selectedDate}</span>
              ) : (
                <span>Set Date</span>
              )}
            </button>
            {showDatePicker && (
              <div
                className="absolute top-full right-0 mt-1 bg-white border border-neutral-200 rounded shadow flex items-center z-50"
                style={{ minWidth: 0, width: 'auto', padding: '6px 12px' }}
              >
                <span className="text-xs text-neutral-700 mr-2">Date:</span>
                <input
                  type="date"
                  value={selectedDate}
                  onChange={e => {
                    setSelectedDate(e.target.value);
                    setShowDatePicker(false);
                  }}
                  className="border border-neutral-300 rounded px-2 py-1 text-xs focus:ring-blue-400 focus:border-blue-400"
                  style={{ width: 120 }}
                />
                <button
                  className="ml-2 px-2 py-1 text-xs border border-neutral-200 rounded bg-blue-50 hover:bg-blue-100 text-blue-700 font-medium"
                  onClick={() => setShowDatePicker(false)}
                >Close</button>
              </div>
            )}
          </div>
        </div>
        <div className="overflow-y-auto max-h-[400px]">
          <table className="w-full border-separate border-spacing-0 text-xs min-w-[700px]">
            <thead className="bg-neutral-100 sticky top-0 z-20 border-b border-neutral-200 shadow-sm">
              <tr className="text-[11px] font-bold text-neutral-600 uppercase tracking-wider">
                <th className="px-4 py-2 text-left">INVOICE NUMBER</th>
                <th className="px-4 py-2 text-left">INVOICE DATE</th>
                <th className="px-4 py-2 text-right">AGING BUCKET</th>
                <th className="px-4 py-2 text-right">OUTSTANDING</th>
                <th className="px-4 py-2 text-right">CURRENCY</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {loading ? (
                <tr><td colSpan={5} className="py-16 text-center text-neutral-400 text-xs">Loading invoices...</td></tr>
              ) : filteredData.length === 0 ? (
                <tr><td colSpan={5} className="py-16 text-center text-neutral-400 text-xs">No matching invoices</td></tr>
              ) : (
                filteredData.map((r, i) => (
                  <tr key={i} className="hover:bg-neutral-50 transition-colors">
                    <td className="px-4 py-2 text-left">{r.invoice_number}</td>
                    <td className="px-4 py-2 text-left">{r.invoice_date}</td>
                    <td className="px-4 py-2 text-right">{r.aging_bucket}</td>
                    <td className="px-4 py-2 text-right font-medium">{r.outstanding}</td>
                    <td className="px-4 py-2 text-right">{r.currency}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default SupplierInvoiceAging;
