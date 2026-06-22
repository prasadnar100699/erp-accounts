// src/features/general-ledger/NewJournalVoucher.tsx
import React, { useState } from 'react';
import { Plus, Trash2, Save, X, Calendar, DollarSign, AlertCircle } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { AppRoute } from '../../types/types';

interface JournalEntryLine {
  id: string;
  accountId: string;
  accountName: string;
  accountCode: string;
  debit: number;
  credit: number;
  narration: string;
}

const MOCK_ACCOUNTS = [
  { id: '1', code: '1110', name: 'HDFC Bank - INR', type: 'Asset', currency: 'INR' },
  { id: '2', code: '1120', name: 'Citi Bank - USD', type: 'Asset', currency: 'USD' },
  { id: '3', code: '1200', name: 'Accounts Receivable', type: 'Asset' },
  { id: '4', code: '2100', name: 'Accounts Payable', type: 'Liability' },
  { id: '5', code: '5100', name: 'Salaries Expense', type: 'Expense' },
  { id: '6', code: '5200', name: 'Office Rent Expense', type: 'Expense' },
  { id: '7', code: '4100', name: 'Product Sales', type: 'Income' },
];

export const NewJournalVoucher: React.FC = () => {
  const navigate = useNavigate();

  const [voucherDate, setVoucherDate] = useState(new Date().toISOString().split('T')[0]);
  const [reference, setReference] = useState('');
  const [narration, setNarration] = useState('');
  const [lines, setLines] = useState<JournalEntryLine[]>([
    { id: '1', accountId: '', accountName: '', accountCode: '', debit: 0, credit: 0, narration: '' },
  ]);

  const totalDebit = lines.reduce((sum, line) => sum + line.debit, 0);
  const totalCredit = lines.reduce((sum, line) => sum + line.credit, 0);
  const isBalanced = Math.abs(totalDebit - totalCredit) < 0.01;

  const addNewLine = () => {
    const newId = (Math.max(...lines.map(l => parseInt(l.id || '0'))) + 1).toString();
    setLines([
      ...lines,
      { id: newId, accountId: '', accountName: '', accountCode: '', debit: 0, credit: 0, narration: '' },
    ]);
  };

  const removeLine = (id: string) => {
    if (lines.length <= 1) return;
    setLines(lines.filter(line => line.id !== id));
  };

  const updateLine = (id: string, field: keyof JournalEntryLine, value: any) => {
    setLines(lines.map(line =>
      line.id === id ? { ...line, [field]: value } : line
    ));
  };

  const handleAccountSelect = (id: string, lineId: string) => {
    const account = MOCK_ACCOUNTS.find(a => a.id === id);
    if (!account) return;

    setLines(lines.map(line =>
      line.id === lineId
        ? {
            ...line,
            accountId: id,
            accountCode: account.code,
            accountName: account.name,
          }
        : line
    ));
  };

  const handleSave = () => {
    if (!isBalanced) {
      alert('Journal voucher must be balanced (Total Debit = Total Credit)');
      return;
    }
    if (!reference.trim()) {
      alert('Please enter a reference/memo');
      return;
    }

    console.log('Saving journal voucher:', {
      date: voucherDate,
      reference,
      narration,
      lines,
      totalDebit,
      totalCredit,
    });

    alert('Journal Voucher saved successfully! (Mock)');
    
    // Redirect back to journal entries list
    navigate(AppRoute.JOURNAL_ENTRIES);
  };

  return (
    <div className="p-6mx-auto space-y-6">
      {/* Header */}
      <div className="flex justify-between items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">New Journal Voucher</h1>
          <p className="text-gray-500 mt-1">Create manual adjustment entry</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => navigate(AppRoute.JOURNAL_ENTRIES)}
            className="px-4 py-2 border border-gray-300 text-gray-700 rounded-lg hover:bg-gray-50 flex items-center gap-2"
          >
            <X size={16} /> Cancel
          </button>
          <button
            onClick={handleSave}
            disabled={!isBalanced}
            className={`px-6 py-2 rounded-lg text-white flex items-center gap-2 font-medium shadow-sm transition-colors ${
              isBalanced ? 'bg-green-600 hover:bg-green-700' : 'bg-gray-400 cursor-not-allowed'
            }`}
          >
            <Save size={16} /> Save Voucher
          </button>
        </div>
      </div>

      {/* Warning if unbalanced */}
      {!isBalanced && (
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 flex items-start gap-3">
          <AlertCircle className="text-amber-600 mt-0.5" size={20} />
          <div>
            <p className="font-medium text-amber-800">Voucher is not balanced</p>
            <p className="text-amber-700 text-sm mt-0.5">
              Total Debit: <strong>${totalDebit.toLocaleString(undefined, { minimumFractionDigits: 2 })}</strong>  
              {' '}— Total Credit: <strong>${totalCredit.toLocaleString(undefined, { minimumFractionDigits: 2 })}</strong>
            </p>
          </div>
        </div>
      )}

      {/* Form Card – rest remains the same */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        {/* Header Info */}
        <div className="p-6 border-b bg-gray-50 grid grid-cols-1 md:grid-cols-3 gap-6">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Voucher Date</label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
              <input
                type="date"
                value={voucherDate}
                onChange={e => setVoucherDate(e.target.value)}
                className="w-full pl-10 pr-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Reference / Voucher No</label>
            <input
              type="text"
              value={reference}
              onChange={e => setReference(e.target.value)}
              placeholder="e.g. ADJ-BANK-2026-001"
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block text-sm font-medium text-gray-700 mb-1">Narration / Memo</label>
            <textarea
              value={narration}
              onChange={e => setNarration(e.target.value)}
              rows={2}
              placeholder="Purpose of this journal entry..."
              className="w-full px-4 py-2 border border-gray-300 rounded-lg focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        {/* Journal Lines Table */}
        <div className="p-6">
          <div className="flex justify-between items-center mb-4">
            <h3 className="text-lg font-semibold text-gray-900">Journal Lines</h3>
            <button
              onClick={addNewLine}
              className="flex items-center gap-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 text-sm"
            >
              <Plus size={16} /> Add Line
            </button>
          </div>

          {/* ... rest of table remains unchanged ... */}
        </div>
      </div>
    </div>
  );
};

export default NewJournalVoucher;