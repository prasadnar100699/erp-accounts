

import React, { useState, useEffect } from 'react';
// Print-specific CSS injected for professional ledger print
const printStyles = `
@media print {
  body, html {
    background: #fff !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    margin: 0;
    padding: 0;
    width: 100vw;
    height: 100vh;
    overflow: visible !important;
  }
  @page {
    size: A4 portrait;
    margin: 20mm;
  }
  body * {
    visibility: hidden !important;
  }
  #ledger-print-section, #ledger-print-section * {
    visibility: visible !important;
  }
  #ledger-print-section {
    position: absolute !important;
    left: 0; top: 0; width: 100vw; min-width: 0;
    margin: 0 auto !important;
    background: #fff !important;
    color: #222 !important;
    box-shadow: none !important;
    font-size: 10.5pt !important;
    font-family: 'Segoe UI', Arial, sans-serif !important;
    padding: 0 !important;
    overflow: visible !important;
  }
  .print\:hidden, .sidebar, .navbar, .action-bar, .search-bar, .filters, .print-hide, .no-print, .react-icons, .print-hide * {
    display: none !important;
  }
  #ledger-print-section table {
    border-collapse: separate !important;
    border-spacing: 0 !important;
    width: 100% !important;
    font-size: 10.5pt !important;
    background: #fff !important;
    margin-bottom: 0 !important;
    page-break-inside: auto;
    overflow: visible !important;
  }
  #ledger-print-section th, #ledger-print-section td {
    border: none !important;
    padding: 5px 8px !important;
    color: #222 !important;
    background: #fff !important;
    vertical-align: middle !important;
    font-size: 10.5pt !important;
    font-weight: normal !important;
    overflow: visible !important;
    white-space: nowrap !important;
  }
  #ledger-print-section th {
    font-weight: bold !important;
    background: #fff !important;
    color: #111 !important;
    border-bottom: 1px solid #888 !important;
  }
  #ledger-print-section td.text-right, #ledger-print-section th.text-right {
    text-align: right !important;
  }
  #ledger-print-section td.text-center, #ledger-print-section th.text-center {
    text-align: center !important;
  }
  #ledger-print-section tr.bg-blue-50, #ledger-print-section tr.bg-slate-200, #ledger-print-section tr.bg-slate-100 {
    background: #f8fafc !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    font-weight: bold !important;
  }
  #ledger-print-section tr.font-bold, #ledger-print-section tr.font-semibold {
    font-weight: bold !important;
  }
  #ledger-print-section tfoot tr {
    font-weight: bold !important;
    background: #fff !important;
    -webkit-print-color-adjust: exact !important;
    print-color-adjust: exact !important;
    border-top: 1px solid #888 !important;
  }
  #ledger-print-section tr, #ledger-print-section td, #ledger-print-section th {
    page-break-inside: avoid !important;
    break-inside: avoid !important;
    overflow: visible !important;
  }
  #ledger-print-section .ledger-footer {
    text-align: center !important;
    font-size: 10pt !important;
    color: #888 !important;
    margin-top: 12pt !important;
    padding-top: 8pt !important;
    border-top: 1px solid #ccc !important;
  }
  #ledger-print-section .overflow-x-auto, #ledger-print-section .relative {
    overflow: visible !important;
  }
}
`;
// import { FiDownload, FiPrinter, FiMail } from 'react-icons/fi';
import { useParams } from 'react-router-dom';

import { getSupplierDetail, getSupplierLedger } from '@/lib/api';

interface SupplierLedgerProps {
  supplierKey?: string;
  fromDate?: string;
  toDate?: string;
  showDateFilters?: boolean;
  search?: string;
  hideActionsAndSearch?: boolean; // If true, do not show search box and icons
}
// import { jsPDF } from 'jspdf'; // For PDF export (add if you want real PDF export)



// Company info (static for now)
const company = {
  name: 'Alchem Industries Pvt Ltd',
  address: ' B.P 2491, 13 Rue de la Victoire, Bujumbura, Burundi',
  gstin: '27AAECA1234F1Z5',
  email: 'accounts@alchem.com',
  logo: '/logo192.png',
};




const formatAmount = (num: number) =>
  Math.abs(num).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });



const formatDate = (date: string) => {
  const d = new Date(date);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
};


const SupplierLedger: React.FC<SupplierLedgerProps> = (props) => {
  const params = useParams<{ id: string }>();
  const id = props.supplierKey || params.id;
  const { fromDate: fromDateProp, toDate: toDateProp } = props;
  // Ledger state
  const [ledger, setLedger] = useState<any[]>([]);
  // const [commercialCredits, setCommercialCredits] = useState<any[]>([]);
  const [openingBalance, setOpeningBalance] = useState<{ amount: number; type: 'Dr' | 'Cr' }>({ amount: 0, type: 'Cr' });
  const [supplier, setSupplier] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const today = new Date();
  const [fromDate, setFromDate] = useState(fromDateProp || '2026-01-01');
  const [toDate, setToDate] = useState(toDateProp || '2026-02-28');
  // If search is passed as prop, use it; otherwise, manage local state (for non-sidebar usage)
  // const [internalSearch, setInternalSearch] = useState('');
  const effectiveSearch = typeof props.search === 'string' ? props.search : '';

  // Fetch merged AP ledger data (debit from ap_ledger, credit from commercial_invoice)
  useEffect(() => {
    if (!id) return;
    setLoading(true);
    Promise.all([
      getSupplierDetail(id),
      getSupplierLedger(id, { from_date: fromDate, to_date: toDate })
    ])
      .then(([supplierRes, ledgerRes]) => {
        setSupplier(supplierRes.data.supplier || supplierRes.data);
        const ledgerEntries = ledgerRes.data.ledger || [];
        setLedger(ledgerEntries);
        // Opening balance: use first entry's running_balance (positive = Cr, negative = Dr)
        if (ledgerEntries.length > 0) {
          const first = ledgerEntries[0];
          const bal = first.running_balance;
          setOpeningBalance({
            amount: Math.abs(bal),
            type: bal >= 0 ? 'Cr' : 'Dr',
          });
        } else {
          setOpeningBalance({ amount: 0, type: 'Cr' });
        }
        setLoading(false);
      })
      .catch(() => {
        setError('Failed to load supplier ledger');
        setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, fromDate, toDate]);

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    getSupplierDetail(id)
      .then(res => {
        setSupplier(res.data.supplier || res.data); // API returns {supplier, invoices} or just supplier
        setLoading(false);
      })
      .catch(() => {
        setError('Failed to load supplier details');
        setLoading(false);
      });
  }, [id]);

  // Sync date range from props if provided
  useEffect(() => {
    if (fromDateProp) setFromDate(fromDateProp);
    if (toDateProp) setToDate(toDateProp);
  }, [fromDateProp, toDateProp]);


  // Filter by search (date filter is handled by backend)
  const filteredTx = ledger.filter(t =>
    !effectiveSearch ||
    (t.particulars && t.particulars.toLowerCase().includes(effectiveSearch.toLowerCase())) ||
    (t.description && t.description.toLowerCase().includes(effectiveSearch.toLowerCase()))
  );



    // --- Strict Tally-style running balance and closing balance calculation ---
    // 1. Opening balance must appear on its respective side (Dr or Cr)
    // 2. Transactions must be listed without disturbing side totals
    // 3. Total Debit = Opening Debit + Transaction Debits
    // 4. Total Credit = Opening Credit + Transaction Credits
    // 5-8. Closing balance on correct side, grand totals match, dynamic for any dataset


    // Opening balance is for display only, not a transaction row


    // Use backend running_balance directly; positive = Cr (owe), negative = Dr (advance)
    const ledgerRows = filteredTx.map((t) => {
      const running = Number(t.running_balance) || 0;
      return {
        ...t,
        running_balance: Math.abs(running),
        running_type: running >= 0 ? 'Cr' : 'Dr',
        isOpening: false,
      };
    });



    // Totals for transactions only (do NOT include opening balance row)
    const totalDebit = ledgerRows.reduce((sum, t) => sum + (t.debit || 0), 0);
    const totalCredit = ledgerRows.reduce((sum, t) => sum + (t.credit || 0), 0);

    // 5-6. Closing balance on correct side (creditor style)
    let closingType: 'Dr' | 'Cr' = 'Cr';
    let closingDebit = 0;
    let closingCredit = 0;
    if (totalDebit > totalCredit) {
      closingType = 'Cr';
      closingCredit = totalDebit - totalCredit;
    } else if (totalCredit > totalDebit) {
      closingType = 'Dr';
      closingDebit = totalCredit - totalDebit;
    }

    // 7. Grand totals: add closing balance to the side needed to balance
    const grandTotalDebit = totalDebit + closingDebit;
    const grandTotalCredit = totalCredit + closingCredit;

    // 8. Ledger must balance exactly like a T-account
    // 9. Logic must work dynamically for any dataset

    // Closing balance: use last ledger entry's running_balance (sign determines Cr/Dr)
    let closingRunning = 0;
    let closingTypeFinal = 'Balanced';
    if (ledgerRows.length > 0) {
      const last = ledgerRows[ledgerRows.length - 1];
      closingRunning = last.running_balance * (last.running_type === 'Cr' ? 1 : -1);
      closingTypeFinal = closingRunning > 0 ? 'Cr' : closingRunning < 0 ? 'Dr' : 'Balanced';
    } else {
      closingRunning = openingBalance.amount * (openingBalance.type === 'Cr' ? 1 : -1);
      closingTypeFinal = closingRunning > 0 ? 'Cr' : closingRunning < 0 ? 'Dr' : 'Balanced';
    }
    const closingBalance = {
      date: toDate,
      vch_no: '',
      vch_type: '',
      particulars: closingTypeFinal !== 'Balanced' ? `${closingTypeFinal} Closing Balance` : 'Closing Balance',
      debit: closingTypeFinal === 'Dr' ? Math.abs(closingRunning) : 0,
      credit: closingTypeFinal === 'Cr' ? Math.abs(closingRunning) : 0,
      running_balance: Math.abs(closingRunning),
      running_type: closingTypeFinal,
      isClosing: true,
    };

    const allRows = [...ledgerRows];


  // Download CSV (add Dr/Cr and Balance columns, including opening/closing/grand total rows)
  // const handleExportCSV = () => { /* ...unused... */ };


  // Print only the ledger section
  // const handlePrint = () => { /* ...unused... */ };

  // Email (mock)
  // const handleEmail = () => { /* ...unused... */ };




  if (loading) {
    return <div className="min-h-screen flex items-center justify-center text-lg text-slate-700 dark:text-slate-200">Loading supplier details...</div>;
  }
  if (error || !supplier) {
    return <div className="min-h-screen flex items-center justify-center text-red-600">{error || 'Supplier not found.'}</div>;
  }

  return (
    <>
      {/* Print-specific style tag */}
      <style id="ledger-print-style">{printStyles}</style>
      {/* FILTERS & ACTIONS row (only show if not hidden by parent) */}
      {!props.hideActionsAndSearch && (
        <div className="w-full px-2 flex flex-wrap gap-4 items-center justify-between mt-4 mb-2 print:hidden">
          {/* ...existing code for filters and actions... */}
        </div>
      )}
      {/* Only print this section */}
      <div id="ledger-print-section">
        {/* HEADER SECTION */}
        <div className="w-full bg-white border-b border-slate-200 px-2 py-5 flex flex-col items-center justify-center z-10 relative print:border-none print:py-4 print:px-2">
          {/* Company Details (centered, stacked) */}
          <div className="flex flex-col items-center justify-center mb-2">
            <div className="text-xl font-bold leading-tight mb-1" style={{letterSpacing:'0.02em'}}>{company.name}</div>
            <div className="text-sm mb-1">{company.address}</div>
            <div className="text-xs mb-1">GSTIN: {company.gstin}</div>
            <div className="text-xs mb-1">Email: {company.email}</div>
          </div>
          {/* Supplier Details (centered, stacked) */}
          <div className="flex flex-col items-center justify-center mb-2">
            <div className="text-lg font-bold leading-tight mb-1" style={{letterSpacing:'0.01em'}}>{supplier.name}</div>
            <div className="text-xs mb-1">
              Code: {supplier.supplier_code || supplier.code || supplier.id} &nbsp;|&nbsp; PAN: {supplier.tax_id_details || supplier.pan || '-'} &nbsp;|&nbsp; GST: {supplier.tax_number || supplier.gst || '-'}
            </div>
            <div className="text-xs mb-1">
              Credit Limit: ₹{formatAmount(supplier.credit_limit || 0)} &nbsp;|&nbsp; Overdue: ₹{formatAmount(supplier.overdue || 0)}
            </div>
            <div className="text-xs mb-1">
              Period: {formatDate(fromDate)} to {formatDate(toDate)}
            </div>
            <div className="text-xs mb-1">
              Generated: {formatDate(today.toISOString().slice(0,10))}
            </div>
          </div>
        </div>
        {/* LEDGER TABLE SECTION */}
        <div className="w-full pb-10 z-10 relative print:pb-0">
          <div className="overflow-x-auto bg-white print:shadow-none" style={{overflow: 'visible'}}>
            <div className="relative" style={{overflow: 'visible'}}>
              <div style={{ maxHeight: 'none', overflow: 'visible' }}>
                <table className="w-full border-collapse text-xs print:text-xs table-fixed">
                  <colgroup>
                    <col className="w-[14%]" />
                    <col className="w-[32%]" />
                    <col className="w-[18%]" />
                    <col className="w-[14%]" />
                    <col className="w-[11%]" />
                    <col className="w-[11%]" />
                  </colgroup>
                  <thead style={{ position: 'sticky', top: 0, zIndex: 2, background: '#f8fafc' }}>
                    <tr>
                      <th className="pl-4 pr-2 py-2 text-left align-middle">Date</th>
                      <th className="px-3 py-2 text-left align-middle">Particulars</th>
                      <th className="px-3 py-2 text-left align-middle">Vch Type</th>
                      <th className="px-3 py-2 text-center align-middle">Vch No</th>
                      <th className="px-3 py-2 text-center align-middle text-right">Debit</th>
                      <th className="pl-2 pr-4 py-2 text-right align-middle">Credit</th>
                    </tr>
                  </thead>
                </table>
                <div style={{ maxHeight: '55vh', overflowY: 'auto', overflowX: 'hidden' }}>
                  <table className="w-full border-collapse text-xs print:text-xs table-fixed">
                    <colgroup>
                      <col className="w-[14%]" />
                      <col className="w-[32%]" />
                      <col className="w-[18%]" />
                      <col className="w-[14%]" />
                      <col className="w-[11%]" />
                      <col className="w-[11%]" />
                    </colgroup>
                    <tbody>
                      {/* Opening Balance Row (no running balance cell) */}
                      <tr className="bg-blue-50">
                        <td className="pl-4 pr-2 py-2 whitespace-nowrap text-left align-middle">{formatDate(fromDate)}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-left align-middle">{`${openingBalance.type} Opening Balance`}</td>
                        <td className="px-3 py-2 whitespace-nowrap text-left align-middle"></td>
                        <td className="px-3 py-2 whitespace-nowrap text-center align-middle"></td>
                        <td className="px-3 py-2 text-center align-middle">{openingBalance.type === 'Dr' ? formatAmount(openingBalance.amount) : ''}</td>
                        <td className="pl-2 pr-4 py-2 text-right align-middle">{openingBalance.type === 'Cr' ? formatAmount(openingBalance.amount) : ''}</td>
                      </tr>
                      {/* Transaction Rows */}
                      {allRows.map((t, idx) => (
                        <tr key={idx} className={t.isOpening ? 'bg-slate-50' : ''}>
                          <td className="pl-4 pr-2 py-2 whitespace-nowrap text-left align-middle">{formatDate(t.date)}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-left align-middle">{t.particulars}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-left align-middle">{t.vch_type || ''}</td>
                          <td className="px-3 py-2 whitespace-nowrap text-center align-middle">{t.vch_no || ''}</td>
                          <td className={"px-3 py-2 text-center align-middle text-right"}>{t.debit ? formatAmount(t.debit) : ''}</td>
                          <td className={"pl-2 pr-4 py-2 text-right align-middle"}>{t.credit ? formatAmount(t.credit) : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <table className="w-full border-collapse text-xs print:text-xs table-fixed" style={{ position: 'sticky', bottom: 0, zIndex: 2, background: '#f8fafc' }}>
                  <colgroup>
                    <col className="w-[14%]" />
                    <col className="w-[32%]" />
                    <col className="w-[18%]" />
                    <col className="w-[14%]" />
                    <col className="w-[11%]" />
                    <col className="w-[11%]" />
                  </colgroup>
                  <tfoot>
                    {/* STEP 1: Totals Row (transactions only) */}
                    <tr className="bg-slate-200">
                      <td className="pl-4 pr-2 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2 text-center align-middle border-r text-right">{formatAmount(totalDebit)}</td>
                      <td className="pl-2 pr-4 py-2 text-right align-middle border-r">{formatAmount(totalCredit)}</td>
                    </tr>
                    {/* STEP 2: Closing Balance Row */}
                    <tr className="bg-blue-50">
                      <td className="pl-4 pr-2 py-2" style={{borderTop: '1.5px solid #e5e7eb'}}>{formatDate(closingBalance.date)}</td>
                      <td className="px-3 py-2 text-left align-middle" style={{borderTop: '1.5px solid #e5e7eb'}}>{closingBalance.particulars}</td>
                      <td className="px-3 py-2" style={{borderTop: '1.5px solid #e5e7eb'}}></td>
                      <td className="px-3 py-2" style={{borderTop: '1.5px solid #e5e7eb'}}></td>
                      <td className="px-3 py-2 text-center align-middle text-right" style={{borderTop: '1.5px solid #e5e7eb'}}>{(closingBalance.debit > 0 || closingBalance.credit > 0) ? formatAmount(Math.abs(closingBalance.debit || closingBalance.credit)) : ''}</td>
                      <td className="pl-2 pr-4 py-2 text-right align-middle" style={{borderTop: '1.5px solid #e5e7eb'}}></td>
                    </tr>
                    {/* STEP 3: Grand Total Row (ledger balanced) */}
                    <tr className="bg-slate-200" style={{borderTop: '3px double #475569'}}>
                      <td className="pl-4 pr-2 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2"></td>
                      <td className="px-3 py-2 text-center align-middle border-r text-right">{formatAmount(grandTotalDebit)}</td>
                      <td className="pl-2 pr-4 py-2 text-right align-middle border-r">{formatAmount(grandTotalCredit)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>
          </div>
        </div>
        {/* FOOTER */}
        <div className="ledger-footer">
        </div>
      </div>
    </>
  );
};

export default SupplierLedger;
