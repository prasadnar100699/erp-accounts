import { useState, useMemo, useEffect } from 'react';
import { Calendar } from 'lucide-react';
import { FiDownload, FiPrinter, FiMail } from 'react-icons/fi';
import { getSuppliers } from '@/lib/api';

import SupplierLedger from './SupplierLedger';

interface Supplier {
  id: string;
  name: string;
  contact: string;
  currency: string;
  outstanding: number;
  open_bills: number;
  last_activity: string;
}

const SupplierLedgerPage: React.FC = () => {
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [selectedSupplierKey, setSelectedSupplierKey] = useState('');
  const [fromDate, setFromDate] = useState(
    new Date(new Date().setMonth(new Date().getMonth() - 1)).toISOString().split('T')[0]
  );
  const [toDate, setToDate] = useState(new Date().toISOString().split('T')[0]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    getSuppliers()
      .then(res => {
        // Use backend as-is, like supplier list page
        const data = res.data || [];
        // Optionally sort by name for dropdown
        data.sort((a: Supplier, b: Supplier) => a.name.localeCompare(b.name));
        setSuppliers(data);
        setLoading(false);
      })
      .catch(() => setLoading(false));
  }, []);


  // Action handlers (moved from SupplierLedger)
  const handleExportCSV = () => {
    // Forward to child via ref or custom event if needed, or trigger download logic here if you want to centralize
    const event = new CustomEvent('supplier-ledger-export-csv');
    window.dispatchEvent(event);
  };
  const handlePrint = () => {
    window.print();
  };
  const handleEmail = () => {
    alert('Ledger emailed to supplier! (mock)');
  };

  return (
    <div className="flex flex-col h-full bg-white text-[13px] font-sans">
      {/* FIXED HEADER CONTROLS */}
      <div className="flex-shrink-0 border-b border-slate-200 bg-white sticky top-0 z-20">
        <div className="flex items-center justify-between px-5 py-2.5 gap-2 flex-wrap">
          {/* Supplier Selector */}
          <div className="min-w-[220px] max-w-[320px] flex-1">
            <div className="relative group">
              <select
                value={selectedSupplierKey}
                onChange={e => setSelectedSupplierKey(e.target.value)}
                className="w-full px-3 py-1.5 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 shadow-sm transition-all appearance-none pr-10"
                style={{ WebkitAppearance: 'none', MozAppearance: 'none', appearance: 'none' }}
              >
                <option value="" className="text-slate-400">Select Supplier...</option>
                {suppliers.map(s => (
                  <option key={s.id} value={s.id} className="py-2 px-3 text-slate-900 dark:text-slate-100 hover:bg-blue-50 dark:hover:bg-slate-800 group-hover:bg-blue-50">
                    {s.name}
                  </option>
                ))}
              </select>
              {/* Custom dropdown arrow */}
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 flex items-center">
                <svg className="w-4 h-4 text-slate-400 group-focus-within:text-blue-500 transition-colors" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
                </svg>
              </span>
            </div>
          </div>

          {/* Date Range */}
          <div className="flex items-center gap-2">
            <Calendar size={14} className="text-slate-500" />
            <input
              type="date"
              value={fromDate}
              onChange={e => setFromDate(e.target.value)}
              className="px-2 py-1.5 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 min-w-[120px]"
            />
            <span className="text-slate-500">to</span>
            <input
              type="date"
              value={toDate}
              onChange={e => setToDate(e.target.value)}
              className="px-2 py-1.5 border border-slate-300 rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-blue-500 min-w-[120px]"
            />
          </div>

          {/* Search Box and Actions: only show after supplier is selected */}
          {selectedSupplierKey && <>
            <div className="flex items-center min-w-[200px] max-w-[260px] flex-1">
              <input
                type="text"
                placeholder="Search by Invoice..."
                className="border border-slate-300 dark:border-slate-700 rounded px-3 py-1.5 text-xs bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 focus:ring-2 focus:ring-blue-400 outline-none h-[36px] w-full"
                style={{ minWidth: '180px', maxWidth: '240px' }}
                value={search}
                onChange={e => setSearch(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-1 min-w-[120px]">
              <button
                onClick={handleExportCSV}
                className="h-[36px] w-[36px] flex items-center justify-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-100 shadow-sm hover:ring-2 hover:ring-blue-400 focus:ring-2 focus:ring-blue-400 transition-all outline-none"
                aria-label="Export CSV"
                tabIndex={0}
              >
                <FiDownload size={18} />
                <span className="sr-only">Export CSV</span>
              </button>
              <button
                onClick={handlePrint}
                className="h-[36px] w-[36px] flex items-center justify-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-100 shadow-sm hover:ring-2 hover:ring-blue-400 focus:ring-2 focus:ring-blue-400 transition-all outline-none"
                aria-label="Print"
                tabIndex={0}
              >
                <FiPrinter size={18} />
                <span className="sr-only">Print</span>
              </button>
              <button
                onClick={handleEmail}
                className="h-[36px] w-[36px] flex items-center justify-center rounded-md border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-100 shadow-sm hover:ring-2 hover:ring-blue-400 focus:ring-2 focus:ring-blue-400 transition-all outline-none"
                aria-label="Email Ledger"
                tabIndex={0}
              >
                <FiMail size={18} />
                <span className="sr-only">Email Ledger</span>
              </button>
            </div>
          </>}
        </div>
      </div>

      {/* MAIN CONTENT */}
      {selectedSupplierKey ? (
        <SupplierLedger supplierKey={selectedSupplierKey} fromDate={fromDate} toDate={toDate} showDateFilters={false} search={search} hideActionsAndSearch />
      ) : (
        <div className="flex-1 flex items-center justify-center text-slate-500 bg-slate-50">
          <div className="text-center">
            <p className="text-lg font-medium">Select a supplier to view ledger</p>
            <p className="text-sm mt-2 text-slate-600">Choose from the dropdown above</p>
          </div>
        </div>
      )}
    </div>
  );
};

export default SupplierLedgerPage;
