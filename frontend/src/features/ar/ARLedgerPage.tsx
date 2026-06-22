// frontend/src/features/ar/ARLedgerPage.tsx
import { useState, useMemo, useEffect } from 'react';
import { Download, Calendar } from 'lucide-react';
import { mockCustomers, mockCustomerLedger } from '../../lib/ar-mock-data';
import { formatCurrency, formatDate } from '../../lib/ar-utils';

interface ARLedgerPageProps {
  preSelectedCustomerId?: string;
}

export const ARLedgerPage: React.FC<ARLedgerPageProps> = ({ preSelectedCustomerId }) => {
  const [selectedCustomerId, setSelectedCustomerId] = useState(preSelectedCustomerId || '');
  const [fromDate, setFromDate] = useState(
    new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString().split('T')[0]
  );
  const [toDate, setToDate] = useState(new Date().toISOString().split('T')[0]);

  useEffect(() => {
    if (preSelectedCustomerId) setSelectedCustomerId(preSelectedCustomerId);
  }, [preSelectedCustomerId]);

  const customer = mockCustomers.find((c) => c.id === selectedCustomerId);
  const ledgerEntries = selectedCustomerId ? mockCustomerLedger[selectedCustomerId] || [] : [];

  // If a preSelectedCustomerId was provided but doesn't match mock data,
  // create a lightweight fallback customer so the UI shows the selection.
  const effectiveCustomer = customer || (selectedCustomerId ? {
    id: selectedCustomerId,
    name: `Debtor ${selectedCustomerId}`,
    code: selectedCustomerId,
    creditLimit: 0,
    totalOutstanding: 0,
  } : null as any);

  const filteredEntries = useMemo(() => {
    return ledgerEntries.filter((entry) => {
      const entryDate = new Date(entry.date);
      return entryDate >= new Date(fromDate) && entryDate <= new Date(toDate);
    });
  }, [ledgerEntries, fromDate, toDate]);

  const entriesWithBalance = useMemo(() => {
    let runningBalance = customer?.totalOutstanding || 0; // start from current outstanding if needed
    return filteredEntries.map((entry) => {
      runningBalance += entry.debit - entry.credit;
      return { ...entry, runningBalance };
    });
  }, [filteredEntries, customer]);

  const totals = {
    debit: entriesWithBalance.reduce((sum, e) => sum + e.debit, 0),
    credit: entriesWithBalance.reduce((sum, e) => sum + e.credit, 0),
    closingBalance: entriesWithBalance.length > 0 
      ? entriesWithBalance[entriesWithBalance.length - 1].runningBalance 
      : customer?.totalOutstanding || 0,
  };

  const handleExportCSV = () => {
    if (!selectedCustomerId) return;

    const headers = ['Date', 'Particulars', 'Description', 'Debit', 'Credit', 'Balance'];
    const rows = entriesWithBalance.map((e) => [
      e.date,
      e.particulars,
      e.description,
      e.debit > 0 ? e.debit.toFixed(2) : '',
      e.credit > 0 ? e.credit.toFixed(2) : '',
      e.runningBalance.toFixed(2),
    ]);

    const totalRow = ['', 'TOTAL', '', totals.debit.toFixed(2), totals.credit.toFixed(2), totals.closingBalance.toFixed(2)];

    const csv = [headers, ...rows, [], totalRow]
      .map((row) => row.map((cell) => `"${cell}"`).join(','))
      .join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ledger-${customer?.code || 'all'}-${toDate}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col h-full bg-white text-[13px] font-sans">
      {/* FIXED HEADER CONTROLS */}
      <div className="flex-shrink-0 border-b border-slate-200 bg-white sticky top-0 z-20">
        <div className="flex items-center justify-between px-5 py-2.5 gap-4">
          {/* Customer Selector */}
          <div className="flex-1 min-w-[240px]">
            <select
              value={selectedCustomerId}
              onChange={(e) => setSelectedCustomerId(e.target.value)}
              className="w-full px-3 py-1.5 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 focus:border-blue-500"
            >
              <option value="">Select Debtor...</option>
              {mockCustomers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </select>
          </div>

          {/* Date Range */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2">
              <Calendar size={14} className="text-slate-500" />
              <input
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="px-2 py-1.5 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
            <span className="text-slate-500">to</span>
            <div className="flex items-center gap-2">
              <input
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="px-2 py-1.5 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-blue-500"
              />
            </div>
          </div>

          {/* Actions */}
          <div className="flex items-center gap-3">
            {effectiveCustomer && (
              <div className="text-right">
                <div className="text-xs text-slate-500">Credit Limit</div>
                <div className="font-mono font-semibold text-slate-900">
                  {formatCurrency(effectiveCustomer.creditLimit)}
                </div>
              </div>
            )}
            <button
              onClick={handleExportCSV}
              disabled={!selectedCustomerId}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white rounded-md hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-medium transition"
            >
              <Download size={14} />
              Export CSV
            </button>
          </div>
        </div>
      </div>

      {/* MAIN CONTENT */}
            {selectedCustomerId && effectiveCustomer ? (
        <div className="flex-1 flex flex-col overflow-hidden">
          {/* Scrollable Ledger Table */}
          <div className="flex-1 overflow-y-auto">
            {entriesWithBalance.length > 0 ? (
              <>
                {/* Sticky Table Header */}
                <div className="sticky top-0 bg-slate-100 border-b border-slate-300 z-10">
                  <div className="grid grid-cols-[90px_140px_1fr_110px_110px_140px] px-5 py-2.5 text-xs font-semibold text-slate-700 uppercase tracking-wide">
                    <div>Date</div>
                    <div>Particulars</div>
                    <div>Description</div>
                    <div className="text-right">Debit</div>
                    <div className="text-right">Credit</div>
                    <div className="text-right">Balance</div>
                  </div>
                </div>

                {/* Rows */}
                <div className="divide-y divide-slate-100">
                  {entriesWithBalance.map((entry, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-[90px_140px_1fr_110px_110px_140px] px-5 py-2.5 items-center hover:bg-blue-50/30 transition text-sm"
                    >
                      <div className="text-slate-600 font-medium">{formatDate(entry.date)}</div>
                      <div className="font-medium text-slate-900">{entry.particulars}</div>
                      <div className="text-slate-600 truncate">{entry.description}</div>
                      <div className="text-right font-mono text-red-700 font-semibold">
                        {entry.debit > 0 ? formatCurrency(entry.debit, false) : '—'}
                      </div>
                      <div className="text-right font-mono text-emerald-700 font-semibold">
                        {entry.credit > 0 ? formatCurrency(entry.credit, false) : '—'}
                      </div>
                      <div className="text-right font-mono font-bold text-slate-900">
                        {formatCurrency(entry.runningBalance, false)}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="flex flex-col items-center justify-center h-full text-slate-500">
                <p className="text-lg">No transactions in selected period</p>
                <p className="text-sm mt-2">Try adjusting the date range</p>
              </div>
            )}
          </div>

          {/* STICKY TOTALS FOOTER */}
          <div className="flex-shrink-0 border-t-2 border-slate-800 bg-slate-50 sticky bottom-0 z-20">
            <div className="grid grid-cols-[90px_140px_1fr_110px_110px_140px] px-5 py-3 text-sm font-semibold">
              <div></div>
              <div></div>
              <div className="text-slate-800">TOTAL (this period)</div>
              <div className="text-right font-mono text-red-800">{formatCurrency(totals.debit, false)}</div>
              <div className="text-right font-mono text-emerald-800">{formatCurrency(totals.credit, false)}</div>
              <div className="text-right font-mono text-slate-950">
                {formatCurrency(totals.closingBalance, false)}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 flex items-center justify-center text-slate-500 bg-slate-50">
          <div className="text-center">
            <p className="text-lg font-medium">Select a debtor to view ledger</p>
            <p className="text-sm mt-2 text-slate-600">Choose from the dropdown above</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default ARLedgerPage;