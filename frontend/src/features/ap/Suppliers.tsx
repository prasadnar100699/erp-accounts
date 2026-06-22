
// Modified: src/features/ap/Suppliers.tsx
import React, { useState, useEffect, useRef } from 'react';
import InvoiceDetailsPopup from './InvoiceDetailsPopup';
import { Link, useNavigate } from 'react-router-dom';
import { AppRoute } from '@/types/types';
import { Filter, Download, FileText, Settings2, RefreshCw } from 'lucide-react';
import api from '@/lib/api';

interface Supplier {
  id: string;
  name: string;
  contact: string;
  currency: string;
  outstanding: number;
  open_bills: number;
  last_activity: string;
}


export const Suppliers: React.FC = () => {
  // Invoice Details Popup State
  const [showInvoicePopup, setShowInvoicePopup] = useState(false);
  const [invoicePopupLoading, setInvoicePopupLoading] = useState(false);
  const [invoicePopupError, setInvoicePopupError] = useState<string | null>(null);
  const [invoicePopupData, setInvoicePopupData] = useState<any>(null);

  // Handler to view invoice details (reused from SupplierDetail.tsx)
  const handleViewInvoice = async (invoiceId: string) => {
    setShowInvoicePopup(true);
    setInvoicePopupLoading(true);
    setInvoicePopupError(null);
    try {
      const res = await api.get(`/invoice/${invoiceId}/details`);
      const d = res.data;
      const amounts = d.amounts || {};
      const patchedData = {
        ...d,
        invoice: {
          ...d.invoice,
          shipment_status: d.invoice.shipment_status || '',
          linked_document: d.invoice.linked_document ?? false,
        },
        supplier: d.supplier || null,
        amounts: {
          gross_amount: amounts.total_payable ?? amounts.total_amount ?? 0,
          tax_amount: amounts.credit_amount ?? 0,
          other_charges: amounts.partial_paid_amount ?? 0,
          total_amount: amounts.total_payable ?? amounts.total_amount ?? 0,
        },
        products: d.products || [],
      };
      setInvoicePopupData(patchedData);
    } catch (err: any) {
      setInvoicePopupError(err.response?.data?.detail || "Failed to load invoice details");
    } finally {
      setInvoicePopupLoading(false);
    }
  };
    const navigate = useNavigate();
  // PDF Preview Modal State
  // Removed unused PDF modal state


  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [decimals, setDecimals] = useState(2);
  const [showSeparator, setShowSeparator] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const recordsPerPage = 50;
  const searchRef = useRef<HTMLInputElement | null>(null);

  // Outstanding Amount Filter
  const [outstandingFilter, setOutstandingFilter] = useState<string>('');
  const [outstandingDropdownOpen, setOutstandingDropdownOpen] = useState(false);
  const outstandingDropdownRef = useRef<HTMLDivElement | null>(null);

  // Open Bills Filter
  const [openBillsFilter, setOpenBillsFilter] = useState<string>('');
  const [openBillsDropdownOpen, setOpenBillsDropdownOpen] = useState(false);
  const openBillsDropdownRef = useRef<HTMLDivElement | null>(null);

  // Fetch suppliers from backend
  useEffect(() => {
    const fetchSuppliers = async () => {
      try {
        setLoading(true);
        setError(null);
        const response = await api.get<Supplier[]>('/ap/suppliers');
        setSuppliers(response.data);
      } catch (err) {
        console.error('Failed to fetch suppliers:', err);
        setError('Failed to load suppliers. Please try again later.');
        setSuppliers([]);
      } finally {
        setLoading(false);
      }
    };

    fetchSuppliers();
  }, []);

  const formatAmount = (amount: number) => {
    return amount.toLocaleString(undefined, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
      useGrouping: showSeparator,
    });
  };

  const [selected, setSelected] = useState<string[]>([]);


  // Sorting logic for Outstanding and Open Bills columns
  const [sortColumn, setSortColumn] = useState<'outstanding' | 'open_bills' | null>(null);
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc' | null>(null);

  // Store original order for reset
  const [originalSuppliers, setOriginalSuppliers] = useState<Supplier[]>([]);
  useEffect(() => {
    setOriginalSuppliers(suppliers);
  }, [suppliers]);

  const filteredSuppliers = suppliers.filter((s) => {
    const q = searchQuery.trim().toLowerCase();
    let matches = true;
    if (q) {
      matches = s.name.toLowerCase().includes(q) || s.contact.toLowerCase().includes(q);
    }
    return matches;
  });

  const sortedSuppliers = React.useMemo(() => {
    if (!sortColumn || !sortDirection) return filteredSuppliers;
    const sorted = [...filteredSuppliers].sort((a, b) => {
      const aVal = a[sortColumn] || 0;
      const bVal = b[sortColumn] || 0;
      if (aVal < bVal) return sortDirection === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortDirection === 'asc' ? 1 : -1;
      return 0;
    });
    return sorted;
  }, [filteredSuppliers, sortColumn, sortDirection]);
  // Dropdown close on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (outstandingDropdownRef.current && !outstandingDropdownRef.current.contains(event.target as Node)) {
        setOutstandingDropdownOpen(false);
      }
      if (openBillsDropdownRef.current && !openBillsDropdownRef.current.contains(event.target as Node)) {
        setOpenBillsDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Pagination logic
  // const totalPages = Math.ceil(filteredSuppliers.length / recordsPerPage); // Unused
  const startIndex = (currentPage - 1) * recordsPerPage;
  const endIndex = startIndex + recordsPerPage;
  const paginatedSuppliers = sortedSuppliers.slice(startIndex, endIndex);

  // Reset to page 1 when search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery]);

  const handleExportCSV = () => {
    const headers = ['Supplier','Contact','Outstanding','Currency','Open Bills','Last Activity'];
    const rows = filteredSuppliers.map(s => [s.name, s.contact, s.outstanding, s.currency, s.open_bills, s.last_activity]);
    const csv = [headers, ...rows].map(r => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.setAttribute('download', 'suppliers-ap.csv');
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const toggleSelectAll = () => {
    const ids = filteredSuppliers.map(s => s.id);
    const allSelected = ids.every(id => selected.includes(id));
    if (allSelected) {
      setSelected((prev) => prev.filter((id) => !ids.includes(id)));
    } else {
      setSelected((prev) => Array.from(new Set([...prev, ...ids])));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]));
  };

  // const totalSelectionAmount = filteredSuppliers.filter(s => selected.includes(s.id)).reduce((sum, s) => sum + s.outstanding, 0); // Unused

  const handleRefresh = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await api.get<Supplier[]>('/ap/suppliers');
      setSuppliers(response.data);
    } catch (err) {
      console.error('Failed to refresh suppliers:', err);
      setError('Failed to refresh suppliers. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="p-0mx-auto space-y-6">
      {error && (
        <div className="px-4 py-3 bg-red-100 dark:bg-red-900/30 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-400 rounded-md text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-96">
          <div className="text-center">
            <div className="w-8 h-8 border-4 border-slate-200 dark:border-slate-700 border-t-blue-500 rounded-full animate-spin mx-auto mb-4"></div>
            <p className="text-slate-500 dark:text-slate-400">Loading suppliers...</p>
          </div>
        </div>
      ) : (
        <div className="bg-white dark:bg-slate-900 transition-colors overflow-hidden flex flex-col h-screen">
          {/* Fixed Header Section */}
          <div className="px-2 py-1 bg-gradient-to-r from-slate-50 to-slate-50 dark:from-slate-800/50 dark:to-slate-800/30 border-b border-slate-200 dark:border-slate-800 sticky top-0 z-30">
            <div className="flex justify-between items-center gap-4">


              {/* Search */}
              <div className="flex items-center gap-2 flex-1 min-w-0">
                <div className="relative w-full max-w-xs">
                  <div className="flex items-center w-full h-full">
                    <span className="absolute left-3 flex items-center h-full pointer-events-none">
                      <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" strokeLinecap="round" /></svg>
                    </span>
                    <input
                      ref={searchRef}
                      type="text"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Search supplier name "
                      className="w-full pl-10 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-lg text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-blue-400 focus:border-blue-400 transition-all shadow-sm"
                    />
                  </div>
                </div>
              </div>

              {/* Decimals Settings */}
              <div className="flex items-center gap-2 border-l border-slate-200 dark:border-slate-700 pl-2 flex-shrink-0">
                <div className="flex items-center gap-1.5">
                  <Settings2 className="w-3.5 h-3.5 text-slate-400" />
                  <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Dec</span>
                </div>
                <select 
                  value={decimals}
                  onChange={(e) => setDecimals(Number(e.target.value))}
                  className="px-2 py-1 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded text-xs text-slate-700 dark:text-slate-300 outline-none focus:ring-2 focus:ring-blue-500/20"
                >
                  <option value={0}>0</option>
                  <option value={2}>2</option>
                  <option value={3}>3</option>
                  <option value={4}>4</option>
                </select>
              </div>

              {/* Separator Settings */}
              <div className="flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-700 pl-2 flex-shrink-0">
                <span className="text-[9px] font-bold text-slate-400 uppercase">Sep</span>
                <button 
                  onClick={() => setShowSeparator(!showSeparator)}
                  className={`px-1.5 py-1 border rounded text-[9px] font-bold uppercase transition-colors ${showSeparator ? 'bg-blue-50 dark:bg-blue-900/30 border-blue-200 dark:border-blue-800 text-blue-600 dark:text-blue-400' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-400'}`}
                >
                  {showSeparator ? 'On' : 'Off'}
                </button>
              </div>

              {/* Export, Filters, and Refresh Buttons */}
              <div className="flex gap-2 border-l border-slate-200 dark:border-slate-700 pl-2 flex-shrink-0">
                <button onClick={handleRefresh} className="px-3.5 py-2 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors shadow-xs" title="Refresh Suppliers data">
                  <RefreshCw className="w-3.5 h-3.5" />
                  Refresh
                </button>
                <button onClick={handleExportCSV} className="px-3.5 py-2 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors shadow-xs">
                  <Download className="w-3.5 h-3.5" />
                  Export
                </button>
                <button onClick={() => searchRef.current?.focus()} className="px-3.5 py-2 bg-white dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 rounded text-xs font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition-colors shadow-xs">
                  <Filter className="w-3.5 h-3.5" />
                  Filters
                </button>
              </div>
            </div>
          </div>

          {/* Table Section - Scrollable */}
          <div className="flex-1 overflow-y-auto pb-24">
            <table className="w-full text-xs table-fixed">
              <thead className="bg-slate-100 dark:bg-slate-800 sticky top-0 z-10 border-b border-slate-200 dark:border-slate-700">
                <tr className="text-left font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider">
                  <th className="px-4 py-2.5 w-8">
                    <input
                      type="checkbox"
                      checked={filteredSuppliers.length > 0 && filteredSuppliers.every(s => selected.includes(s.id))}
                      onChange={toggleSelectAll}
                      className="rounded text-blue-600 dark:bg-slate-900 dark:border-slate-700 cursor-pointer"
                    />
                  </th>
                  <th className="px-4 py-2.5 w-[160px]">Supplier</th>
                  <th className="px-4 py-2.5 w-[160px]">Contact</th>
                  <th
                    className="px-4 py-2.5 text-right w-[120px] cursor-pointer select-none group"
                    onClick={() => {
                      if (sortColumn === 'outstanding') {
                        if (sortDirection === 'asc') {
                          setSortDirection('desc');
                        } else if (sortDirection === 'desc') {
                          setSortColumn(null);
                          setSortDirection(null);
                        } else {
                          setSortDirection('asc');
                        }
                      } else {
                        setSortColumn('outstanding');
                        setSortDirection('asc');
                      }
                    }}
                    title="Sort by Outstanding"
                  >
                    <span className="inline-flex items-center gap-1 font-semibold transition-colors group-hover:text-blue-600 dark:group-hover:text-blue-300">
                      Outstanding
                      {sortColumn === 'outstanding' && sortDirection === 'asc' && (
                        <svg className="w-3 h-3 ml-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8l-6 6h12l-6-6z" />
                        </svg>
                      )}
                      {sortColumn === 'outstanding' && sortDirection === 'desc' && (
                        <svg className="w-3 h-3 ml-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 16l6-6H6l6 6z" />
                        </svg>
                      )}
                    </span>
                  </th>
                  <th className="px-4 py-2.5 w-[80px] text-center">Currency</th>
                  <th
                    className="px-4 py-2.5 w-[90px] text-center cursor-pointer select-none group"
                    onClick={() => {
                      if (sortColumn === 'open_bills') {
                        if (sortDirection === 'asc') {
                          setSortDirection('desc');
                        } else if (sortDirection === 'desc') {
                          setSortColumn(null);
                          setSortDirection(null);
                        } else {
                          setSortDirection('asc');
                        }
                      } else {
                        setSortColumn('open_bills');
                        setSortDirection('asc');
                      }
                    }}
                    title="Sort by Open Bills"
                  >
                    <span className="inline-flex items-center gap-1 font-semibold transition-colors group-hover:text-blue-600 dark:group-hover:text-blue-300">
                      Open Bills
                      {sortColumn === 'open_bills' && sortDirection === 'asc' && (
                        <svg className="w-3 h-3 ml-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 8l-6 6h12l-6-6z" />
                        </svg>
                      )}
                      {sortColumn === 'open_bills' && sortDirection === 'desc' && (
                        <svg className="w-3 h-3 ml-0.5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M12 16l6-6H6l6 6z" />
                        </svg>
                      )}
                    </span>
                  </th>
                  <th className="px-4 py-2.5 w-[100px]">Last Activity</th>
                  <th className="px-4 py-2.5 w-28 text-center">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {paginatedSuppliers.map((s) => (
                  <tr key={s.id} className="hover:bg-blue-50 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="px-4 py-2">
                      <input
                        type="checkbox"
                        checked={selected.includes(s.id)}
                        onChange={() => toggleSelectOne(s.id)}
                        className="rounded text-blue-600 dark:bg-slate-900 dark:border-slate-700 cursor-pointer"
                      />
                    </td>
                    <td className="px-4 py-2 whitespace-normal break-words">
                      <Link to={`/payables/suppliers/${s.id}`} className="font-semibold text-blue-700 dark:text-blue-400 hover:underline cursor-pointer text-xs">{s.name}</Link>
                    </td>
                    <td className="px-4 py-2 text-xs text-slate-700 dark:text-slate-300 whitespace-normal break-words">{s.contact}</td>
                    <td className="px-4 py-2 text-right font-mono font-semibold text-xs text-slate-900 dark:text-slate-100">{formatAmount(s.outstanding)}</td>
                    <td className="px-4 py-2 text-xs text-center">
                      <span className="inline-block bg-slate-100 dark:bg-slate-700 px-2 py-1 rounded text-xs font-bold text-slate-700 dark:text-slate-300">{s.currency}</span>
                    </td>
                    <td className="px-4 py-2 text-center font-bold text-xs text-slate-900 dark:text-slate-100">{s.open_bills}</td>
                    <td className="px-4 py-2 text-xs text-slate-600 dark:text-slate-400">{new Date(s.last_activity).toLocaleDateString()}</td>
                    <td className="px-4 py-2">
                      <div className="flex items-center justify-center gap-1">
                        <Link to={`/payables/suppliers/${s.id}#bills`} className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300" title="View Bills">
                          <FileText className="w-3.5 h-3.5" />
                        </Link>
                        {/* Professional download icon: downward arrow in circle */}
                        <button
                          className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300"
                          title="View Supplier Ledger"
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            // Navigate to the SupplierLedger page using AppRoute
                            navigate(AppRoute.SUPPLIER_LEDGER.replace(':id', s.id));
                          }}
                        >
                          {/* Downward arrow in circle icon */}
                          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <circle cx="12" cy="12" r="9" stroke="currentColor" strokeWidth="1.5" fill="none" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.5" d="M12 8v6m0 0l-3-3m3 3l3-3" />
                          </svg>
                        </button>
                        {/* View Invoice Details Button - Eye Icon */}
                        <button
                          className="p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded transition-colors text-slate-500 dark:text-slate-400 flex items-center justify-center"
                          title="View Invoice Details"
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            // TODO: Replace with actual invoice id for this supplier
                            // For demo, open popup with a placeholder or fetch the latest invoice for this supplier
                            // You may want to fetch the latest invoice or show a list to pick from
                            handleViewInvoice(s.id);
                          }}
                        >
                          {/* Eye icon remains here */}
                          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path d="M1.5 12C3.5 7 7.5 4 12 4s8.5 3 10.5 8c-2 5-6 8-10.5 8s-8.5-3-10.5-8z" stroke="currentColor" strokeWidth="1.5" fill="none" />
                            <circle cx="12" cy="12" r="3.5" stroke="currentColor" strokeWidth="1.5" fill="none" />
                          </svg>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {/* Invoice Details Popup */}
      <InvoiceDetailsPopup
        showPopup={showInvoicePopup}
        setShowPopup={setShowInvoicePopup}
        popupLoading={invoicePopupLoading}
        popupError={invoicePopupError}
        popupData={invoicePopupData}
      />
    </div>
  );
};

export default Suppliers;