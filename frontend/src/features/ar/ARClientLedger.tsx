// frontend/src/features/ar/ARClientLedger.tsx
import { useState } from 'react';
import { Download, Filter, ArrowLeft } from 'lucide-react';
import { mockCustomers, mockCustomerLedger } from '../../lib/ar-mock-data';
import {
  formatCurrency,
  formatDate,
  calculateLedgerTotals,
} from '../../lib/ar-utils';

interface ClientLedgerProps {
  customerId?: string;
  onBack?: () => void;
}

const ARClientLedger: React.FC<ClientLedgerProps> = ({ customerId, onBack }) => {
  const [selectedCustomerId, setSelectedCustomerId] = useState(customerId || '');
  const [fromDate, setFromDate] = useState('2025-01-01');
  const [toDate, setToDate] = useState(new Date().toISOString().split('T')[0]);
  const [showFilters, setShowFilters] = useState(false);

  const customer = mockCustomers.find((c) => c.id === selectedCustomerId);
  const ledgerEntries = selectedCustomerId ? mockCustomerLedger[selectedCustomerId] || [] : [];

  // Filter ledger entries by date
  const filteredEntries = ledgerEntries.filter((entry) => {
    const entryDate = new Date(entry.date);
    return entryDate >= new Date(fromDate) && entryDate <= new Date(toDate);
  });

  const totals = calculateLedgerTotals(filteredEntries);

  const handleDownloadPDF = () => {
    const content = `
    LEDGER STATEMENT
    ${customer?.name || 'All Customers'}
    Period: ${fromDate} to ${toDate}
    
    ${filteredEntries
      .map(
        (entry) =>
          `${entry.date} | ${entry.particulars} | ${entry.debit > 0 ? entry.debit : '-'} | ${entry.credit > 0 ? entry.credit : '-'} | ${entry.balance}`,
      )
      .join('\n')}
    
    TOTAL DEBIT: ${totals.totalDebit}
    TOTAL CREDIT: ${totals.totalCredit}
    CLOSING BALANCE: ${totals.closingBalance}
    `;

    const element = document.createElement('a');
    element.setAttribute('href', 'data:text/plain;charset=utf-8,' + encodeURIComponent(content));
    element.setAttribute(
      'download',
      `statement_${customer?.code || 'all'}_${new Date().toISOString().split('T')[0]}.txt`,
    );
    element.style.display = 'none';
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  const handleDownloadExcel = () => {
    const csv = [
      ['Date', 'Particulars', 'Description', 'Debit', 'Credit', 'Balance'],
      ...filteredEntries.map((entry) => [
        entry.date,
        entry.particulars,
        entry.description,
        entry.debit > 0 ? entry.debit : '',
        entry.credit > 0 ? entry.credit : '',
        entry.balance,
      ]),
      [],
      ['TOTALS', '', '', totals.totalDebit, totals.totalCredit, totals.closingBalance],
    ];

    const csvContent = csv.map((row) => row.map((cell) => `"${cell}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ledger_${customer?.code || 'all'}_${new Date().toISOString().split('T')[0]}.csv`;
    a.click();
  };

  return (
    <div className="space-y-6 bg-white rounded-lg">
      {/* Header */}
      <div className="border-b border-gray-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-4">
            {onBack && (
              <button
                onClick={onBack}
                className="p-2 hover:bg-gray-100 rounded-lg transition"
              >
                <ArrowLeft size={20} />
              </button>
            )}
            <div>
              <h1 className="text-2xl font-bold text-gray-900">Customer Ledger Statement</h1>
              <p className="text-sm text-gray-600 mt-1">
                {customer ? `${customer.name} (${customer.code})` : 'Select a customer'}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button
              onClick={handleDownloadPDF}
              disabled={!selectedCustomerId}
              className="flex items-center gap-2 px-4 py-2 bg-red-50 text-red-700 rounded-lg hover:bg-red-100 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download size={18} />
              <span className="text-sm font-medium">PDF</span>
            </button>
            <button
              onClick={handleDownloadExcel}
              disabled={!selectedCustomerId}
              className="flex items-center gap-2 px-4 py-2 bg-green-50 text-green-700 rounded-lg hover:bg-green-100 transition disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Download size={18} />
              <span className="text-sm font-medium">Excel</span>
            </button>
          </div>
        </div>
      </div>

      {/* Controls */}
      <div className="px-6 space-y-4">
        {/* Customer Selection */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-2">
            Select Customer <span className="text-red-500">*</span>
          </label>
          <select
            value={selectedCustomerId}
            onChange={(e) => setSelectedCustomerId(e.target.value)}
            className="w-full md:w-96 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="">-- Select Customer --</option>
            {mockCustomers.map((cust) => (
              <option key={cust.id} value={cust.id}>
                {cust.name} ({cust.code})
              </option>
            ))}
          </select>
        </div>

        {/* Filters */}
        <div className="flex items-end gap-3">
          <button
            onClick={() => setShowFilters(!showFilters)}
            className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50 transition flex items-center gap-2"
          >
            <Filter size={18} />
            <span className="text-sm font-medium">Date Filters</span>
          </button>

          {showFilters && (
            <div className="flex items-end gap-3 p-3 bg-gray-50 rounded-lg border border-gray-200">
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">From</label>
                <input
                  type="date"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-700 mb-1">To</label>
                <input
                  type="date"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Ledger Summary */}
      {selectedCustomerId && customer && (
        <>
          <div className="px-6">
            <div className="grid grid-cols-1 md:grid-cols-5 gap-4">
              <div className="border border-gray-200 p-4 rounded-lg bg-gradient-to-br from-blue-50 to-blue-100">
                <p className="text-xs text-gray-600 font-medium">Credit Limit</p>
                <p className="text-lg font-bold text-blue-900 mt-2">
                  {formatCurrency(customer.creditLimit)}
                </p>
              </div>
              <div className="border border-gray-200 p-4 rounded-lg bg-gradient-to-br from-red-50 to-red-100">
                <p className="text-xs text-gray-600 font-medium">Outstanding</p>
                <p className="text-lg font-bold text-red-900 mt-2">
                  {formatCurrency(customer.totalOutstanding)}
                </p>
              </div>
              <div className="border border-gray-200 p-4 rounded-lg bg-gradient-to-br from-green-50 to-green-100">
                <p className="text-xs text-gray-600 font-medium">Total Debit</p>
                <p className="text-lg font-bold text-green-900 mt-2">
                  {formatCurrency(customer.debitTotal)}
                </p>
              </div>
              <div className="border border-gray-200 p-4 rounded-lg bg-gradient-to-br from-yellow-50 to-yellow-100">
                <p className="text-xs text-gray-600 font-medium">Total Credit</p>
                <p className="text-lg font-bold text-yellow-900 mt-2">
                  {formatCurrency(customer.creditTotal)}
                </p>
              </div>
              <div className="border border-gray-200 p-4 rounded-lg bg-gradient-to-br from-purple-50 to-purple-100">
                <p className="text-xs text-gray-600 font-medium">Period Balance</p>
                <p className="text-lg font-bold text-purple-900 mt-2">
                  {formatCurrency(totals.closingBalance)}
                </p>
              </div>
            </div>
          </div>

          {/* Ledger Table */}
          <div className="px-6">
            <div className="border border-gray-200 rounded-lg overflow-hidden">
              <table className="w-full">
                <thead className="bg-gray-50 border-b border-gray-200 sticky top-0">
                  <tr>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wide">
                      Date
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wide">
                      Particulars
                    </th>
                    <th className="px-4 py-3 text-left text-xs font-semibold text-gray-700 uppercase tracking-wide">
                      Description
                    </th>
                    <th className="px-4 py-3 text-center text-xs font-semibold text-gray-700 uppercase tracking-wide">
                      Type
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wide">
                      Debit
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wide">
                      Credit
                    </th>
                    <th className="px-4 py-3 text-right text-xs font-semibold text-gray-700 uppercase tracking-wide">
                      Balance
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {filteredEntries.length > 0 ? (
                    filteredEntries.map((entry, idx) => (
                      <tr key={idx} className="hover:bg-gray-50 transition">
                        <td className="px-4 py-3 text-sm text-gray-600 font-medium">
                          {formatDate(entry.date)}
                        </td>
                        <td className="px-4 py-3 text-sm font-medium text-blue-600">
                          {entry.particulars}
                        </td>
                        <td className="px-4 py-3 text-sm text-gray-600">
                          {entry.description}
                        </td>
                        <td className="px-4 py-3 text-center">
                          <span
                            className={`inline-block px-2 py-1 rounded text-xs font-medium ${
                              entry.type === 'invoice'
                                ? 'bg-blue-100 text-blue-800'
                                : entry.type === 'payment'
                                  ? 'bg-green-100 text-green-800'
                                  : 'bg-gray-100 text-gray-800'
                            }`}
                          >
                            {entry.type.charAt(0).toUpperCase() + entry.type.slice(1)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right text-sm font-bold text-red-600">
                          {entry.debit > 0 ? formatCurrency(entry.debit, false) : '-'}
                        </td>
                        <td className="px-4 py-3 text-right text-sm font-bold text-green-600">
                          {entry.credit > 0 ? formatCurrency(entry.credit, false) : '-'}
                        </td>
                        <td className="px-4 py-3 text-right text-sm font-bold text-gray-900">
                          {formatCurrency(entry.balance, false)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-gray-500">
                        No transactions found in the selected period
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>

              {/* Footer Summary */}
              <div className="bg-gray-100 border-t-2 border-gray-900">
                <table className="w-full">
                  <tbody>
                    <tr className="font-bold text-gray-900">
                      <td colSpan={4} className="px-4 py-3 text-sm">
                        PERIOD TOTALS & BALANCE
                      </td>
                      <td className="px-4 py-3 text-right text-sm text-red-600">
                        {formatCurrency(totals.totalDebit, false)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm text-green-600">
                        {formatCurrency(totals.totalCredit, false)}
                      </td>
                      <td className="px-4 py-3 text-right text-sm text-gray-900">
                        {formatCurrency(totals.closingBalance, false)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Additional Information */}
            <div className="mt-4 p-4 bg-gray-50 rounded-lg">
              <p className="text-xs text-gray-600">
                <span className="font-semibold">Debit:</span> Invoices issued to customer (Amount owed)
              </p>
              <p className="text-xs text-gray-600 mt-1">
                <span className="font-semibold">Credit:</span> Payments received from customer (Amount paid)
              </p>
              <p className="text-xs text-gray-600 mt-1">
                <span className="font-semibold">Balance:</span> Running balance showing amount due at each point
              </p>
            </div>
          </div>
        </>
      )}

      {!selectedCustomerId && (
        <div className="px-6 py-12 text-center">
          <p className="text-gray-500 text-lg">Select a customer to view their ledger statement</p>
        </div>
      )}
    </div>
  );
};

export default ARClientLedger;