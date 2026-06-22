import React, { useState, useEffect } from 'react';
import { getSuppliers } from '@/lib/api';
import api from '@/lib/api';
import { Search, FileSpreadsheet, Calendar } from 'lucide-react';
import { useNavigate } from 'react-router-dom';


interface AgingRecord {
  supplier: string;
  current: number;
  days31_60: number;
  days61_90: number;
  over90: number;
  total: number;
  currency?: string;
  supplier_key?: string;
}

interface Supplier {
  id: string;
  name: string;
}



export const APAging: React.FC = () => {
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState('');
  const [agingData, setAgingData] = useState<AgingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [showDatePicker, setShowDatePicker] = useState(false);
  const dateRef = React.useRef<HTMLDivElement>(null);


  useEffect(() => {
    setLoading(true);
    const params = selectedDate ? `?date=${selectedDate}` : '';
    api.get(`/ap/aging${params}`)
      .then(res => {
        const data = (res.data || []).map((item: any) => ({
          supplier: item.supplier_name?.toUpperCase() || '',
          current: item.aging?.['0-30'] || 0,
          days31_60: item.aging?.['31-60'] || 0,
          days61_90: item.aging?.['61-90'] || 0,
          over90: item.aging?.['91+'] || 0,
          total:
            (item.aging?.['0-30'] || 0) +
            (item.aging?.['31-60'] || 0) +
            (item.aging?.['61-90'] || 0) +
            (item.aging?.['91+'] || 0),
          currency: item.currency,
          supplier_key: item.supplier_key,
        }));
        setAgingData(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, [selectedDate]);



  const [sortField, setSortField] = useState<'supplier' | 'total' | null>(null);
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc' | null>(null);

  let filteredData = agingData.filter(r =>
    !searchQuery.trim() || r.supplier.toLowerCase().includes(searchQuery.trim().toLowerCase())
  );

  if (sortField && sortOrder) {
    filteredData = [...filteredData].sort((a, b) => {
      if (sortField === 'supplier') {
        if (sortOrder === 'asc') return a.supplier.localeCompare(b.supplier);
        else return b.supplier.localeCompare(a.supplier);
      } else if (sortField === 'total') {
        if (sortOrder === 'asc') return a.total - b.total;
        else return b.total - a.total;
      }
      return 0;
    });
  }

  const totals = filteredData.reduce(
    (acc, r) => ({
      current: acc.current + r.current,
      days31_60: acc.days31_60 + r.days31_60,
      days61_90: acc.days61_90 + r.days61_90,
      over90: acc.over90 + r.over90,
      total: acc.total + r.total,
    }),
    { current: 0, days31_60: 0, days61_90: 0, over90: 0, total: 0 }
  );

  const overdue = totals.days31_60 + totals.days61_90 + totals.over90;
  const overduePercent = totals.total > 0 ? Math.round((overdue / totals.total) * 100) : 0;

  const formatINR = (val: number) =>
    val > 0 ? `₹ ${val.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '-';

  const percent = (part: number) =>
    totals.total > 0 ? `(${Math.round((part / totals.total) * 100)}%)` : '(0%)';

  const exportCSV = () => {
    const headers = ['SUPPLIER', 'CURRENT', '31-60', '61-90', '>90', 'TOTAL O/S'];
    const rows = filteredData.map(r => [
      r.supplier,
      r.current || 0,
      r.days31_60 || 0,
      r.days61_90 || 0,
      r.over90 || 0,
      r.total,
    ]);
    const csv = [headers, ...rows].map(row => row.map(v => `"${v}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ap_aging.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full min-h-screen bg-neutral-50">
      {/* Top controls + search */}
      <div className="bg-white border-b border-neutral-200 px-4 py-2 flex items-center justify-between gap-2 flex-wrap shadow-sm">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-neutral-400 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="Search suppliers..."
            className="w-full pl-8 pr-3 py-1.5 border border-neutral-200 rounded text-xs focus:outline-none focus:ring-1 focus:ring-blue-400 focus:border-blue-400 bg-neutral-50"
          />
        </div>

        <div className="flex items-center gap-2">
          <div className="text-xs whitespace-nowrap text-neutral-600">
            At-Risk Suppliers: <span className="font-bold text-red-600">{filteredData.filter(r => r.over90 > 0 || r.days61_90 > 0).length}</span>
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
      </div>

      {/* Summary stats */}
      <div className="bg-white border-b border-neutral-200 px-4 py-2 flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold tracking-wide">
        <div className="flex items-baseline gap-1 text-green-700">
          Current: <span className="font-bold">{formatINR(totals.current)}</span>
          <span className="text-neutral-500">{percent(totals.current)}</span>
        </div>
        <div className="flex items-baseline gap-1 text-orange-600">
          31-60: <span className="font-bold">{formatINR(totals.days31_60)}</span>
          <span className="text-neutral-500">{percent(totals.days31_60)}</span>
        </div>
        <div className="flex items-baseline gap-1 text-amber-600">
          61-90: <span className="font-bold">{formatINR(totals.days61_90)}</span>
          <span className="text-neutral-500">{percent(totals.days61_90)}</span>
        </div>
        <div className="flex items-baseline gap-1 text-red-700">
          &gt;90: <span className="font-bold">{formatINR(totals.over90)}</span>
          <span className="text-neutral-500">{percent(totals.over90)}</span>
        </div>
        <div className="flex items-baseline gap-1 text-red-600 font-semibold">
          Overdue: <span className="font-bold">{formatINR(overdue)}</span>
          <span className="text-neutral-500">({overduePercent}%)</span>
        </div>
        <div className="flex items-baseline gap-1 text-neutral-900 font-bold">
          Total AP: <span className="font-bold">{formatINR(totals.total)}</span>
        </div>
      </div>

      {/* Table + sticky totals wrapper */}
      <div className="flex-1 flex flex-col min-h-0 relative">
        {/* Scrollable data area */}
        <div className="flex-1 overflow-y-auto">
          <table className="w-full border-separate border-spacing-0 text-xs min-w-[900px]">
            <thead className="bg-neutral-100 sticky top-0 z-20 border-b border-neutral-200 shadow-sm">
              <tr className="text-[11px] font-bold text-neutral-600 uppercase tracking-wider">
                <th
                  className="px-4 py-2 text-left w-72 cursor-pointer select-none"
                  onClick={() => {
                    if (sortField !== 'supplier') {
                      setSortField('supplier'); setSortOrder('asc');
                    } else if (sortOrder === 'asc') {
                      setSortOrder('desc');
                    } else if (sortOrder === 'desc') {
                      setSortField(null); setSortOrder(null);
                    } else {
                      setSortOrder('asc');
                    }
                  }}
                >
                  SUPPLIER
                  {sortField === 'supplier' && (sortOrder === 'asc' ? ' ▲' : sortOrder === 'desc' ? ' ▼' : '')}
                </th>
                <th className="px-4 py-2 text-right">CURRENT</th>
                <th className="px-4 py-2 text-right">31-60</th>
                <th className="px-4 py-2 text-right">61-90</th>
                <th className="px-4 py-2 text-right">&gt;90</th>
                <th
                  className="px-4 py-2 text-right pr-6 cursor-pointer select-none"
                  onClick={() => {
                    if (sortField !== 'total') {
                      setSortField('total'); setSortOrder('asc');
                    } else if (sortOrder === 'asc') {
                      setSortOrder('desc');
                    } else if (sortOrder === 'desc') {
                      setSortField(null); setSortOrder(null);
                    } else {
                      setSortOrder('asc');
                    }
                  }}
                >
                  TOTAL O/S
                  {sortField === 'total' && (sortOrder === 'asc' ? ' ▲' : sortOrder === 'desc' ? ' ▼' : '')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {loading ? (
                <tr><td colSpan={6} className="py-16 text-center text-neutral-400 text-xs">Loading suppliers...</td></tr>
              ) : filteredData.length === 0 ? (
                <tr><td colSpan={6} className="py-16 text-center text-neutral-400 text-xs">No matching suppliers</td></tr>
              ) : (
                filteredData.map((r, i) => {
                  let oldest = 'Current';
                  if (r.over90 > 0) oldest = '90+';
                  else if (r.days61_90 > 0) oldest = '61-90';
                  else if (r.days31_60 > 0) oldest = '31-60';

                  return (
                    <tr
                      key={i}
                      className="hover:bg-neutral-50 transition-colors cursor-pointer"
                      onClick={() => {
                        if (r.supplier_key) {
                          navigate(`/ap/supplier-invoices/${r.supplier_key}`);
                        }
                      }}
                    >
                      <td className="px-4 py-2 align-top min-w-[180px]">
                        <div className="font-semibold text-neutral-900 text-[13px] leading-tight">{r.supplier}</div>
                        <div className="text-[10px] text-neutral-400 mt-0.5">Oldest: {oldest}</div>
                      </td>
                      <td className="px-4 py-2 text-right text-green-700 font-medium">{formatINR(r.current)}</td>
                      <td className="px-4 py-2 text-right text-orange-600 font-medium">{formatINR(r.days31_60)}</td>
                      <td className="px-4 py-2 text-right text-amber-600 font-medium">{formatINR(r.days61_90)}</td>
                      <td className="px-4 py-2 text-right text-red-700 font-medium">{formatINR(r.over90)}</td>
                      <td className="px-4 py-2 text-right font-bold text-neutral-900 pr-6">{formatINR(r.total)}</td>
                    </tr>
                  );
                })
              )}
              {/* Extra padding row so totals don't overlap last data row when no scroll */}
              <tr className="h-10 bg-transparent"><td colSpan={6} /></tr>
            </tbody>
          </table>
        </div>

        {/* Sticky TOTAL row – stays at bottom even when scrolling */}
        <div
          className="
            sticky bottom-0 left-0 right-0
            bg-white border-t-2 border-neutral-200
            shadow-[0_-2px_8px_rgba(0,0,0,0.04)]
            z-10
          "
        >
          <div className="px-4 py-2 flex text-[13px] font-bold text-neutral-900">
            <div className="w-72">TOTAL</div>
            <div className="flex-1 text-right text-green-700">{formatINR(totals.current)}</div>
            <div className="flex-1 text-right text-orange-600">{formatINR(totals.days31_60)}</div>
            <div className="flex-1 text-right text-amber-600">{formatINR(totals.days61_90)}</div>
            <div className="flex-1 text-right text-red-700">{formatINR(totals.over90)}</div>
            <div className="flex-1 text-right pr-6">{formatINR(totals.total)}</div>
          </div>
        </div>
      </div>
      {/* No modal. Navigation handled below. */}
    </div>
  );
};

export default APAging;