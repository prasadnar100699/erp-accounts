import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AppRoute } from '@/types/types';

const CATEGORIES = ['Travel', 'Meals', 'Software', 'Supplies', 'Logistics', 'Other'];
const CURRENCIES = ['USD', 'EUR', 'GBP', 'JPY', 'CHF'];

const NewExpenseClaim: React.FC = () => {
  const navigate = useNavigate();
  const [form, setForm] = useState({
    employee: '',
    date: new Date().toISOString().slice(0, 10),
    category: 'Travel',
    amount: '',
    currency: 'USD',
    description: '',
    costCenter: '',
    project: '',
    paymentMethod: 'Reimburse',
    approver: '',
  });

  const update = (k: string, v: any) => setForm((s) => ({ ...s, [k]: v }));

  const [error, setError] = React.useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    // Basic client-side validation
    if (!form.employee || !form.amount) {
      setError('Please provide required fields: employee and amount');
      return;
    }

    try {
      // TODO: POST to API
      // On success navigate back to list
      navigate(AppRoute.EXPENSE_CLAIMS);
    } catch (err) {
      setError('Failed to submit expense claim');
    }
  };

  return (
    <div className="p-8 max-w-4xl md:max-w-5xl lg:max-w-7xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-2xl font-bold">New Expense Claim</h2>
          <p className="text-slate-500 mt-1">Create a reimbursement request for an employee. Fill required fields and submit for approval.</p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="bg-white dark:bg-slate-900 rounded-xl p-8 border border-slate-200 dark:border-slate-800 space-y-4">
        {error && <div className="text-sm text-red-600 font-medium">{error}</div>}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs font-bold text-slate-500">Employee</label>
            <input value={form.employee} onChange={(e) => update('employee', e.target.value)} placeholder="Employee name or ID" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>
          <div>
            <label className="text-xs font-bold text-slate-500">Date</label>
            <input type="date" value={form.date} onChange={(e) => update('date', e.target.value)} className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500">Category</label>
            <select value={form.category} onChange={(e) => update('category', e.target.value)} className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900">
              {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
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
            <label className="text-xs font-bold text-slate-500">Approver</label>
            <input value={form.approver} onChange={(e) => update('approver', e.target.value)} placeholder="Approver name or role" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500">Cost Center</label>
            <input value={form.costCenter} onChange={(e) => update('costCenter', e.target.value)} placeholder="e.g., CC-100" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>

          <div>
            <label className="text-xs font-bold text-slate-500">Project</label>
            <input value={form.project} onChange={(e) => update('project', e.target.value)} placeholder="Optional project code" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" />
          </div>
        </div>

        <div>
          <label className="text-xs font-bold text-slate-500">Description</label>
          <textarea value={form.description} onChange={(e) => update('description', e.target.value)} placeholder="Add details or notes" className="w-full mt-2 px-3 py-2 border rounded-md bg-white dark:bg-slate-900" rows={4} />
        </div>

        <div className="flex items-center gap-3">
          <button type="button" disabled title="Receipt upload not implemented" className="px-4 py-2 border rounded-md text-slate-400 cursor-not-allowed">Attach Receipt</button>
          <div className="flex-1" />
          <button type="button" onClick={() => navigate(AppRoute.EXPENSE_CLAIMS)} className="px-4 py-2 bg-white border rounded-md">Cancel</button>
          <button type="submit" className="px-4 py-2 bg-blue-600 text-white rounded-md">Submit for Approval</button>
        </div>
      </form>
    </div>
  );
};

export default NewExpenseClaim;
