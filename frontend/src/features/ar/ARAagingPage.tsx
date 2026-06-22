// frontend/src/features/ar/ARAgingPage.tsx
import { useState, useMemo } from 'react';
import { Download, Search, ChevronDown, ChevronUp } from 'lucide-react';
import { mockARAgingData } from '../../lib/ar-mock-data';
import { formatCurrency } from '../../lib/ar-utils';

interface ARAgingPageProps {
  onCustomerClick?: (customerId: string) => void;
}

type AgingBucket = 'all' | '0-30' | '31-60' | '61-90' | '90+';

export const ARAgingPage: React.FC<ARAgingPageProps> = ({ onCustomerClick }) => {
  const [search, setSearch] = useState('');
  const [agingFilter, setAgingFilter] = useState<AgingBucket>('all');
  const [sortBy, setSortBy] = useState<'outstanding' | 'name' | 'oldest'>('outstanding');
  const [sortOrder, setSortOrder] = useState<'desc' | 'asc'>('desc');

  // Totals
  const totals = useMemo(() => {
    const res = { '0-30': 0, '31-60': 0, '61-90': 0, '90+': 0 };
    mockARAgingData.forEach(d => {
      res['0-30'] += d.amount_0_30;
      res['31-60'] += d.amount_31_60;
      res['61-90'] += d.amount_61_90;
      res['90+'] += d.amount_90plus;
    });
    return res;
  }, []);

  const totalAR = totals['0-30'] + totals['31-60'] + totals['61-90'] + totals['90+'];
  const overdue = totals['61-90'] + totals['90+'];
  const overduePct = totalAR > 0 ? Math.round((overdue / totalAR) * 100) : 0;
  const atRisk = mockARAgingData.filter(d => d.amount_61_90 > 0 || d.amount_90plus > 0).length;

  // Filtered & sorted data
  const filteredData = useMemo(() => {
    let res = [...mockARAgingData];

    if (search.trim()) {
      const q = search.toLowerCase();
      res = res.filter(d => d.customerName.toLowerCase().includes(q));
    }

    if (agingFilter !== 'all') {
      res = res.filter(d => {
        if (agingFilter === '90+') return d.amount_90plus > 0;
        if (agingFilter === '61-90') return d.amount_61_90 > 0 || d.amount_90plus > 0;
        if (agingFilter === '31-60') return d.amount_31_60 > 0 || d.amount_61_90 > 0 || d.amount_90plus > 0;
        return true;
      });
    }

    res.sort((a, b) => {
      let va = 0, vb = 0;
      if (sortBy === 'outstanding') {
        va = a.amount_0_30 + a.amount_31_60 + a.amount_61_90 + a.amount_90plus;
        vb = b.amount_0_30 + b.amount_31_60 + b.amount_61_90 + b.amount_90plus;
      } else if (sortBy === 'name') {
        return sortOrder === 'asc'
          ? a.customerName.localeCompare(b.customerName)
          : b.customerName.localeCompare(a.customerName);
      } else if (sortBy === 'oldest') {
        va = a.amount_90plus > 0 ? 4 : a.amount_61_90 > 0 ? 3 : a.amount_31_60 > 0 ? 2 : 1;
        vb = b.amount_90plus > 0 ? 4 : b.amount_61_90 > 0 ? 3 : b.amount_31_60 > 0 ? 2 : 1;
      }
      return (sortOrder === 'asc' ? va - vb : vb - va) || 0;
    });

    return res;
  }, [search, agingFilter, sortBy, sortOrder]);

  const exportCSV = () => {
    const headers = ['Customer', '0-30', '31-60', '61-90', '90+', 'Total', 'Oldest'];
    const rows = filteredData.map(d => {
      const tot = d.amount_0_30 + d.amount_31_60 + d.amount_61_90 + d.amount_90plus;
      const oldest = d.amount_90plus > 0 ? '90+' : d.amount_61_90 > 0 ? '61-90' : d.amount_31_60 > 0 ? '31-60' : 'Current';
      return [
        d.customerName,
        d.amount_0_30.toFixed(2),
        d.amount_31_60.toFixed(2),
        d.amount_61_90.toFixed(2),
        d.amount_90plus.toFixed(2),
        tot.toFixed(2),
        oldest,
      ];
    });

    const totalRow = ['TOTAL', ...Object.values(totals).map(v => v.toFixed(2)), totalAR.toFixed(2), ''];

    const csv = [headers, ...rows, [], totalRow]
      .map(row => row.map(v => `"${v}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `aging-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Fixed top: Toolbar + KPI Strip */}
      <div className="flex-shrink-0 sticky top-0 z-30 bg-white border-b border-slate-200">
        {/* Toolbar - Single Row */}
        <div className="px-5 py-2 flex items-center gap-3 bg-slate-50 border-b border-slate-100">
          <div className="flex-1 max-w-sm relative">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search customer..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-1.5 border border-slate-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white"
            />
          </div>

          <select
            value={agingFilter}
            onChange={e => setAgingFilter(e.target.value as AgingBucket)}
            className="px-3 py-1.5 border border-slate-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white"
          >
            <option value="all">All Buckets</option>
            <option value="0-30">Current (0-30)</option>
            <option value="31-60">31–60 Days</option>
            <option value="61-90">61–90 Days</option>
            <option value="90+">Over 90 Days</option>
          </select>

          <select
            value={sortBy}
            onChange={e => setSortBy(e.target.value as 'outstanding' | 'name' | 'oldest')}
            className="px-3 py-1.5 border border-slate-300 rounded text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 bg-white"
          >
            <option value="outstanding">Outstanding</option>
            <option value="name">Name</option>
            <option value="oldest">Oldest Bucket</option>
          </select>

          <button
            onClick={() => setSortOrder(sortOrder === 'asc' ? 'desc' : 'asc')}
            className="p-1.5 border border-slate-300 rounded hover:bg-slate-100 transition text-slate-600"
          >
            {sortOrder === 'asc' ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>

          <button
            onClick={exportCSV}
            className="ml-auto flex items-center gap-1.5 px-3.5 py-1.5 bg-blue-600 text-white rounded hover:bg-blue-700 transition text-sm font-medium"
          >
            <Download size={14} />
            Export CSV
          </button>
        </div>

        {/* KPI Strip */}
        <div className="px-5 py-2 bg-white">
          <div className="flex items-center gap-8 text-sm">
            <div className="flex items-center gap-2">
              <span className="text-slate-600">Current:</span>
              <span className="font-semibold text-emerald-700 font-mono">{formatCurrency(totals['0-30'])}</span>
              <span className="text-xs text-slate-500">({Math.round((totals['0-30'] / totalAR) * 100)}%)</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-600">31–60:</span>
              <span className="font-semibold text-amber-700 font-mono">{formatCurrency(totals['31-60'])}</span>
              <span className="text-xs text-slate-500">({Math.round((totals['31-60'] / totalAR) * 100)}%)</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-600">61–90:</span>
              <span className="font-semibold text-orange-700 font-mono">{formatCurrency(totals['61-90'])}</span>
              <span className="text-xs text-slate-500">({Math.round((totals['61-90'] / totalAR) * 100)}%)</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="text-slate-600">&gt;90:</span>
              <span className="font-semibold text-red-700 font-mono">{formatCurrency(totals['90+'])}</span>
              <span className="text-xs text-slate-500">({Math.round((totals['90+'] / totalAR) * 100)}%)</span>
            </div>

            <div className="flex items-center gap-2 pl-8 border-l border-slate-200">
              <span className="text-slate-600 font-medium">Total AR:</span>
              <span className="font-bold text-slate-900 font-mono">{formatCurrency(totalAR)}</span>
            </div>
          </div>

          {/* Secondary Metrics */}
          <div className="mt-1 text-xs text-slate-600 flex gap-8">
            <span>
              Overdue: <span className="font-semibold text-red-700 font-mono">{formatCurrency(overdue)}</span> <span className="font-medium">({overduePct}%)</span>
            </span>
            <span>
              At-Risk Debtors: <span className="font-semibold text-orange-700">{atRisk}</span>
            </span>
          </div>
        </div>
      </div>

      {/* Table area */}
      <div className="flex-1 overflow-hidden flex flex-col">
        <div className="flex-1 overflow-y-auto">
          {/* Sticky table header */}
          <div className="sticky top-0 bg-slate-100 border-b border-slate-300 z-10">
            <div className="grid grid-cols-[2.5fr,1fr,1fr,1fr,1fr,1.2fr] px-5 py-2 text-xs font-semibold text-slate-700 uppercase tracking-wide">
              <div>Debtor</div>
              <div className="text-right">Current</div>
              <div className="text-right">31–60</div>
              <div className="text-right">61–90</div>
              <div className="text-right">&gt;90</div>
              <div className="text-right">Total O/S</div>
            </div>
          </div>

          {filteredData.length === 0 ? (
            <div className="p-12 text-center text-slate-500 text-sm">
              No records match the current filters
            </div>
          ) : (
            filteredData.map(d => {
              const total = d.amount_0_30 + d.amount_31_60 + d.amount_61_90 + d.amount_90plus;
              const oldest = d.amount_90plus > 0 ? '90+' : d.amount_61_90 > 0 ? '61-90' : d.amount_31_60 > 0 ? '31-60' : 'Current';
              const isOverdue = d.amount_90plus > 0;

              return (
                <div
                  key={d.customerId}
                  onClick={() => onCustomerClick?.(d.customerId)}
                  className={`grid grid-cols-[2.5fr,1fr,1fr,1fr,1fr,1.2fr] px-5 py-2 items-center cursor-pointer transition border-b border-slate-100 hover:bg-slate-50 ${
                    isOverdue ? 'bg-red-50/20' : ''
                  }`}
                >
                  <div>
                    <div className="font-medium text-slate-900 text-sm">{d.customerName}</div>
                    <div className="text-xs text-slate-500 mt-0.5">Oldest: {oldest}</div>
                  </div>
                  <div className="text-right font-mono text-sm font-medium text-emerald-700">
                    {formatCurrency(d.amount_0_30)}
                  </div>
                  <div className="text-right font-mono text-sm font-medium text-amber-700">
                    {formatCurrency(d.amount_31_60)}
                  </div>
                  <div className="text-right font-mono text-sm font-medium text-orange-700">
                    {formatCurrency(d.amount_61_90)}
                  </div>
                  <div className={`text-right font-mono text-sm font-medium ${isOverdue ? 'text-red-700 font-bold' : 'text-slate-600'}`}>
                    {formatCurrency(d.amount_90plus)}
                  </div>
                  <div className="text-right font-mono text-sm font-bold text-slate-900">
                    {formatCurrency(total)}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Fixed totals footer */}
        <div className="flex-shrink-0 border-t-2 border-slate-800 bg-slate-50 sticky bottom-0 z-20 shadow-[0_-4px_8px_rgba(0,0,0,0.06)]">
          <div className="grid grid-cols-[2.5fr,1fr,1fr,1fr,1fr,1.2fr] px-5 py-2 text-sm font-semibold">
            <div className="text-slate-900">TOTAL</div>
            <div className="text-right font-mono text-emerald-800">{formatCurrency(totals['0-30'])}</div>
            <div className="text-right font-mono text-amber-800">{formatCurrency(totals['31-60'])}</div>
            <div className="text-right font-mono text-orange-800">{formatCurrency(totals['61-90'])}</div>
            <div className="text-right font-mono text-red-800">{formatCurrency(totals['90+'])}</div>
            <div className="text-right font-mono text-slate-950">{formatCurrency(totalAR)}</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ARAgingPage;