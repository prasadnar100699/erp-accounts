import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppRoute } from '@/types/types';

const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF'];

const NewManualExpense: React.FC = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    date: new Date().toISOString().slice(0, 10),
    payee: '',
    account: '',
    description: '',
    amount: '',
    currency: 'USD',
    tax: '',
    reference: '',
    costCenter: '',
  });

  const update = (k: string, v: any) => setForm((s) => ({ ...s, [k]: v }));

  const [error, setError] = React.useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.payee || !form.amount || !form.account) {
      setError('Please complete required fields: payee, account and amount');
      return;
    }
    try {
      // TODO: POST to API
      navigate(AppRoute.MANUAL_EXPENSES);
    } catch (err) {
      setError('Failed to create manual expense');
    }
  };

  return (
    <div className="p-8 max-w-4xl md:max-w-5xl lg:max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold">New Manual Expense</h2>
          <p className="text-slate-500 mt-1">Record a one-off expense or direct business payment into the ledger.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-xl p-8 border border-slate-200 dark:border-slate-800 space-y-4">
        {error && <div className="text-sm text-red-600 font-medium">{error}</div>}        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-slate-500">Date</label>
            <input type="date" value={form.date} onChange={(e) => update('date', e.target.value)} className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500">Payee</label>
            <input value={form.payee} onChange={(e) => update('payee', e.target.value)} placeholder="Supplier or payee" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500">GL Account</label>
            <input value={form.account} onChange={(e) => update('account', e.target.value)} placeholder="e.g., 5200 - Operating Expenses" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500">Amount</label>
            <div className="flex gap-2 mt-2">
              <input value={form.amount} onChange={(e) => update('amount', e.target.value)} placeholder="0.00" className="flex-1 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
              <select value={form.currency} onChange={(e) => update('currency', e.target.value)} className="w-28 px-2 py-2 border rounded-md bg-white dark:bg-slate-900">
                {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </div>
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500">Tax / VAT</label>
            <input value={form.tax} onChange={(e) => update('tax', e.target.value)} placeholder="Tax amount or %" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500">Reference</label>
            <input value={form.reference} onChange={(e) => update('reference', e.target.value)} placeholder="Invoice / Ref" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500">Cost Center</label>
            <input value={form.costCenter} onChange={(e) => update('costCenter', e.target.value)} placeholder="Optional" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-slate-500">Description</label>
          <textarea value={form.description} onChange={(e) => update('description', e.target.value)} placeholder="Details for ledger memo" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" rows={3} />
        </div>

        <div className="flex items-center gap-3">
          <button type="button" disabled title="Receipt upload not implemented" className="px-4 py-2 border rounded-md text-slate-400 cursor-not-allowed">Attach Receipt</button>
          <div className="flex-1" />
          <button type="button" onClick={() => navigate(AppRoute.MANUAL_EXPENSES)} className="px-4 py-2 bg-white border rounded-md">Cancel</button>
          <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-md">Create Expense</button>
        </div>
      </form>
    </div>
  );
};

export default NewManualExpense;
