import React, { useState, useEffect } from 'react';
import { getSuppliers } from '@/lib/api';
import api from '@/lib/api';
import { Search, FileSpreadsheet, Calendar, AlertTriangle, TrendingUp } from 'lucide-react';
import { APSupplierAgingModal } from '@/components/ap/APSupplierAgingModal';
import { formatCurrency } from '@/lib/currencyFormatting';
import { todayYmd } from '@/lib/dateFormat';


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
  const [searchQuery, setSearchQuery] = useState('');
  const [agingData, setAgingData] = useState<AgingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedDate, setSelectedDate] = useState<string>(todayYmd);
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [selectedSupplier, setSelectedSupplier] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const dateRef = React.useRef<HTMLDivElement>(null);


  useEffect(() => {
    setLoading(true);
    const params = selectedDate ? { date: selectedDate } : {};
    api.get('/ap/aging', { params })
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

  const formatINR = (val: number, currencyCode?: string) =>
    formatCurrency(val, { currencyCode });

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
      {/* Header Section - Clean Control Bar */}
      <div className="bg-white border-b border-neutral-200 shadow-xs">
        {/* KPI Cards */}
        <div className="px-4 py-3 grid grid-cols-3 md:grid-cols-6 gap-2 border-b border-neutral-100 bg-neutral-50/50">
          <div className="bg-green-50 rounded p-2 border border-green-200">
            <div className="text-[10px] text-green-700 font-semibold uppercase">Current ( 0-30 )</div>
            <div className="text-sm font-bold text-green-900 mt-1">{formatINR(totals.current)}</div>
            <div className="text-[10px] text-green-600 mt-0.5">{percent(totals.current)}</div>
          </div>
          <div className="bg-orange-50 rounded p-2 border border-orange-200">
            <div className="text-[10px] text-orange-700 font-semibold uppercase">31-60</div>
            <div className="text-sm font-bold text-orange-900 mt-1">{formatINR(totals.days31_60)}</div>
            <div className="text-[10px] text-orange-600 mt-0.5">{percent(totals.days31_60)}</div>
          </div>
          <div className="bg-amber-50 rounded p-2 border border-amber-200">
            <div className="text-[10px] text-amber-700 font-semibold uppercase">61-90</div>
            <div className="text-sm font-bold text-amber-900 mt-1">{formatINR(totals.days61_90)}</div>
            <div className="text-[10px] text-amber-600 mt-0.5">{percent(totals.days61_90)}</div>
          </div>
          <div className="bg-red-50 rounded p-2 border border-red-200">
            <div className="text-[10px] text-red-700 font-semibold uppercase">90+</div>
            <div className="text-sm font-bold text-red-900 mt-1">{formatINR(totals.over90)}</div>
            <div className="text-[10px] text-red-600 mt-0.5">{percent(totals.over90)}</div>
          </div>
          <div className="bg-rose-50 rounded p-2 border border-rose-300">
            <div className="text-[10px] text-rose-700 font-semibold uppercase flex items-center gap-0.5">
              <AlertTriangle size={10} /> Overdue
            </div>
            <div className="text-sm font-bold text-rose-900 mt-1">{formatINR(overdue)}</div>
            <div className="text-[10px] text-rose-600 mt-0.5">{overduePercent}%</div>
          </div>
          <div className="bg-blue-50 rounded p-2 border border-blue-200">
            <div className="text-[10px] text-blue-700 font-semibold uppercase flex items-center gap-0.5">
              <TrendingUp size={10} /> At Risk
            </div>
            <div className="text-sm font-bold text-blue-900 mt-1">{filteredData.filter(r => r.over90 > 0 || r.days61_90 > 0).length}</div>
            <div className="text-[10px] text-blue-600 mt-0.5">Suppliers</div>
          </div>
        </div>

        {/* Controls Bar */}
        <div className="px-3 md:px-4 py-3 flex flex-col md:flex-row items-stretch md:items-center gap-3 border-b border-neutral-100 bg-gradient-to-r from-slate-50 to-transparent">
          {/* Left: Search Bar */}
          <div className="relative flex-1 md:w-80">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Search suppliers..."
              className="w-full pl-9 pr-3 py-2.5 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent bg-white transition-all shadow-md hover:shadow-lg hover:border-slate-400"
            />
          </div>

          {/* Spacer */}
          <div className="hidden md:flex-1 md:flex"></div>

          {/* Right: Filters Buttons */}
          <div className="flex items-center gap-2 md:gap-3 w-full md:w-auto">
            {/* Date Filter */}
            <div className="relative" ref={dateRef}>
              <button
                className="flex items-center gap-2 px-3.5 py-2.5 text-xs border border-slate-300 rounded-lg hover:bg-slate-100 hover:border-slate-400 transition-all text-slate-700 font-semibold bg-white shadow-md hover:shadow-lg active:shadow-sm active:bg-slate-50"
                onClick={() => setShowDatePicker(v => !v)}
              >
                <Calendar size={15} className="text-slate-500" />
                {selectedDate ? (
                  <span className="font-bold text-slate-900">{selectedDate}</span>
                ) : (
                  <span className="text-slate-600">Today</span>
                )}
              </button>
              {showDatePicker && (
                <div className="absolute top-full right-0 mt-2 bg-white border border-neutral-300 rounded-lg shadow-2xl z-50 p-4 w-72 md:w-80 max-h-72 overflow-auto">
                  {/* Header */}
                  <div className="mb-4">
                    <label className="text-xs font-bold text-neutral-700 uppercase tracking-wide">Select Period</label>
                  </div>
                  
                  {/* Date Input and Buttons */}
                  <div className="flex flex-col gap-3">
                    <input
                      type="date"
                      value={selectedDate}
                      onChange={e => {
                        setSelectedDate(e.target.value);
                        setShowDatePicker(false);
                      }}
                      className="border border-neutral-300 rounded-lg px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-transparent bg-white font-medium"
                    />
                    
                    {/* Action Buttons */}
                    <div className="flex gap-2 pt-2">
                      <button
                        className="flex-1 px-3 py-2 text-xs font-semibold border border-neutral-300 rounded-lg hover:bg-neutral-100 text-neutral-700 transition-colors bg-white"
                        onClick={() => {
                          setSelectedDate('');
                          setShowDatePicker(false);
                        }}
                      >
                        Reset
                      </button>
                      <button
                        className="flex-1 px-3 py-2 text-xs font-semibold rounded-lg bg-blue-600 text-white hover:bg-blue-700 transition-colors"
                        onClick={() => setShowDatePicker(false)}
                      >
                        Apply
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Export Button */}
            <button
              onClick={exportCSV}
              className="flex items-center gap-2 px-3.5 py-2.5 text-xs border border-slate-300 rounded-lg hover:bg-slate-100 hover:border-slate-400 transition-all text-slate-700 font-semibold bg-white shadow-md hover:shadow-lg active:shadow-sm active:bg-slate-50"
            >
              <FileSpreadsheet size={15} className="text-slate-500" />
              Export
            </button>
          </div>
        </div>
      </div>

      {/* Table Section */}
      <div className="flex-1 flex flex-col min-h-0 relative">
        {/* Scrollable data area */}
        <div className="flex-1 overflow-y-auto">
          <table className="w-full border-collapse text-xs min-w-[1000px]">
            <thead className="bg-neutral-100 sticky top-0 z-20 border-b border-neutral-300 shadow-xs">
              <tr className="text-[11px] font-bold text-neutral-700 uppercase tracking-wider">
                <th className="px-4 py-2 text-left w-80 cursor-pointer select-none hover:bg-neutral-200 transition-colors"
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
                  <div className="flex items-center gap-2">
                    Supplier
                    {sortField === 'supplier' && (sortOrder === 'asc' ? '▲' : sortOrder === 'desc' ? '▼' : '')}
                  </div>
                </th>
                <th className="px-4 py-2 text-right">Current<br /><span className="text-[9px] font-normal text-neutral-500">(0-30)</span></th>
                <th className="px-4 py-2 text-right text-[11px]">31-60</th>
                <th className="px-4 py-2 text-right text-[11px]">61-90</th>
                <th className="px-4 py-2 text-right text-red-600 text-[11px]">90+</th>
                <th className="px-4 py-2 text-right cursor-pointer select-none hover:bg-neutral-200 transition-colors"
                  onClick={() => {
                    if (sortField !== 'total') {
                      setSortField('total'); setSortOrder('desc');
                    } else if (sortOrder === 'desc') {
                      setSortOrder('asc');
                    } else if (sortOrder === 'asc') {
                      setSortField(null); setSortOrder(null);
                    } else {
                      setSortOrder('desc');
                    }
                  }}
                >
                  <div className="flex items-center justify-end gap-2">
                    Total O/S
                    {sortField === 'total' && (sortOrder === 'asc' ? '▲' : sortOrder === 'desc' ? '▼' : '')}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {loading ? (
                <tr><td colSpan={6} className="py-12 text-center text-neutral-400 text-xs font-medium">Loading suppliers...</td></tr>
              ) : filteredData.length === 0 ? (
                <tr><td colSpan={6} className="py-12 text-center text-neutral-400 text-xs font-medium">No matching suppliers found</td></tr>
              ) : (
                filteredData.map((r, i) => {
                  let oldest = 'Current';
                  let riskLevel = 'none';
                  if (r.over90 > 0) {
                    oldest = '90+';
                    riskLevel = 'critical';
                  } else if (r.days61_90 > 0) {
                    oldest = '61-90';
                    riskLevel = 'high';
                  } else if (r.days31_60 > 0) {
                    oldest = '31-60';
                    riskLevel = 'medium';
                  }

                  const rowBgClass = riskLevel === 'critical' ? 'bg-red-25 hover:bg-red-50' : 
                                     riskLevel === 'high' ? 'bg-amber-25 hover:bg-amber-50' :
                                     riskLevel === 'medium' ? 'bg-orange-25 hover:bg-orange-50' :
                                     'hover:bg-blue-25';

                  return (
                    <tr
                      key={i}
                      className={`${rowBgClass} transition-all cursor-pointer border-l-4 border-l-transparent ${
                        riskLevel === 'critical' ? 'hover:border-l-red-500' :
                        riskLevel === 'high' ? 'hover:border-l-amber-500' :
                        riskLevel === 'medium' ? 'hover:border-l-orange-500' :
                        'hover:border-l-blue-500'
                      }`}
                      onClick={() => {
                        if (r.supplier_key) {
                          setSelectedSupplier(r.supplier_key);
                          setShowModal(true);
                        }
                      }}
                    >
                      <td className="px-4 py-2">
                        <div className="flex items-center gap-2">
                          {riskLevel === 'critical' && <div className="w-1.5 h-1.5 rounded-full bg-red-500"></div>}
                          {riskLevel === 'high' && <div className="w-1.5 h-1.5 rounded-full bg-amber-500"></div>}
                          {riskLevel === 'medium' && <div className="w-1.5 h-1.5 rounded-full bg-orange-500"></div>}
                          {riskLevel === 'none' && <div className="w-1.5 h-1.5 rounded-full bg-green-500"></div>}
                          <div>
                            <div className="font-semibold text-neutral-900 text-xs">{r.supplier}</div>
                            <div className="text-[10px] text-neutral-500 mt-0.5">Oldest: {oldest}</div>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="font-medium text-green-700 text-xs">{formatINR(r.current, r.currency)}</div>
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="font-medium text-orange-700 text-xs">{formatINR(r.days31_60, r.currency)}</div>
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="font-medium text-amber-700 text-xs">{formatINR(r.days61_90, r.currency)}</div>
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="font-bold text-red-700 text-xs">{formatINR(r.over90, r.currency)}</div>
                      </td>
                      <td className="px-4 py-2 text-right">
                        <div className="font-bold text-neutral-900 text-sm">{formatINR(r.total, r.currency)}</div>
                      </td>
                    </tr>
                  );
                })
              )}
              {/* Spacer row */}
              <tr className="h-8 bg-transparent"><td colSpan={6} /></tr>
            </tbody>
          </table>
        </div>

        {/* Sticky TOTAL row – stays at bottom even when scrolling */}
        <div
          className="
            sticky bottom-0 left-0 right-0
            bg-neutral-900
            text-white border-t border-neutral-700
            shadow-[0_-2px_8px_rgba(0,0,0,0.1)]
            z-10
          "
        >
          <div className="px-4 py-2 flex text-xs font-bold items-center">
            <div className="w-80 flex items-center gap-1.5">
              <div className="w-2 h-2 rounded-full bg-blue-400"></div>
              TOTAL
            </div>
            <div className="flex-1 text-right text-green-300 text-[11px]">{formatINR(totals.current)}</div>
            <div className="flex-1 text-right text-orange-300 text-[11px]">{formatINR(totals.days31_60)}</div>
            <div className="flex-1 text-right text-amber-300 text-[11px]">{formatINR(totals.days61_90)}</div>
            <div className="flex-1 text-right text-red-300 text-[11px]">{formatINR(totals.over90)}</div>
            <div className="flex-1 text-right text-white font-bold">{formatINR(totals.total)}</div>
          </div>
        </div>
      </div>
      
      {/* Modal for supplier aging details */}
      <APSupplierAgingModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        supplierKey={selectedSupplier || ''}
        selectedDate={selectedDate}
      />
    </div>
  );
};

export default APAging;