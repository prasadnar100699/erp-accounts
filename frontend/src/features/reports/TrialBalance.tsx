
import React from 'react';
import { Download, Printer, Filter, Calendar, Activity, CheckCircle2 } from 'lucide-react';

const MOCK_TB_DATA = [
  { code: '1100', name: 'Bank Account - Operating', debit: 4250000, credit: 0 },
  { code: '1200', name: 'Accounts Receivable', debit: 990500, credit: 0 },
  { code: '1300', name: 'Inventory Asset', debit: 250000, credit: 0 },
  { code: '2100', name: 'Accounts Payable', debit: 0, credit: 840000 },
  { code: '2200', name: 'VAT Payable', debit: 0, credit: 45000 },
  { code: '3100', name: 'Capital Stock', debit: 0, credit: 5000000 },
  { code: '4100', name: 'Sales Revenue', debit: 0, credit: 1250000 },
  { code: '5100', name: 'Cost of Goods Sold', debit: 650000, credit: 0 },
  { code: '5200', name: 'Rent Expense', debit: 45000, credit: 0 },
  { code: '5300', name: 'Salary Expense', debit: 220000, credit: 0 },
];

export const TrialBalance: React.FC = () => {
  const totalDebit = MOCK_TB_DATA.reduce((acc, curr) => acc + curr.debit, 0);
  const totalCredit = MOCK_TB_DATA.reduce((acc, curr) => acc + curr.credit, 0);

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-6">
      <div className="flex justify-between items-end border-b-2 border-slate-200 dark:border-slate-800 pb-6">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight flex items-center gap-3">
            <Activity className="w-8 h-8 text-blue-600" />
            Trial Balance
          </h1>
          <p className="text-slate-500 dark:text-slate-400 mt-1 uppercase text-xs font-bold tracking-widest">Alchem Industries | FY 2024</p>
        </div>
        <div className="flex gap-2">
          <button className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-500 border border-slate-200 dark:border-slate-800 shadow-sm transition-colors"><Printer className="w-4 h-4" /></button>
          <button className="p-2 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-500 border border-slate-200 dark:border-slate-800 shadow-sm transition-colors"><Download className="w-4 h-4" /></button>
          <button className="px-4 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 rounded-md text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-2 shadow-sm transition-colors">
            <Calendar className="w-4 h-4 text-slate-400" />
            May 15, 2024
          </button>
        </div>
      </div>

      <div className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 shadow-lg overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-800">
            <tr className="text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              <th className="px-8 py-4 w-24">Code</th>
              <th className="px-8 py-4">Account Name</th>
              <th className="px-8 py-4 text-right w-40">Debit</th>
              <th className="px-8 py-4 text-right w-40">Credit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {MOCK_TB_DATA.map((row) => (
              <tr key={row.code} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/50 transition-colors">
                <td className="px-8 py-3.5 font-mono text-xs text-blue-600 dark:text-blue-400 font-bold">{row.code}</td>
                <td className="px-8 py-3.5 font-medium text-slate-800 dark:text-slate-200">{row.name}</td>
                <td className="px-8 py-3.5 text-right font-mono text-slate-900 dark:text-slate-100">
                  {row.debit > 0 ? row.debit.toLocaleString(undefined, { minimumFractionDigits: 2 }) : '-'}
                </td>
                <td className="px-8 py-3.5 text-right font-mono text-slate-900 dark:text-slate-100">
                  {row.credit > 0 ? row.credit.toLocaleString(undefined, { minimumFractionDigits: 2 }) : '-'}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className="bg-slate-900 text-white font-bold">
            <tr>
              <td colSpan={2} className="px-8 py-6 uppercase tracking-widest text-xs">Total Ledger Balances</td>
              <td className="px-8 py-6 text-right font-mono text-lg border-l border-slate-800">
                ${totalDebit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
              <td className="px-8 py-6 text-right font-mono text-lg border-l border-slate-800">
                ${totalCredit.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      {totalDebit === totalCredit && (
        <div className="flex items-center gap-3 p-4 bg-green-50 dark:bg-green-900/20 border border-green-100 dark:border-green-800 rounded-lg text-green-700 dark:text-green-400 text-xs font-bold">
          <CheckCircle2 className="w-5 h-5" />
          LEDGER BALANCE VERIFIED: DEBITS EQUAL CREDITS
        </div>
      )}
    </div>
  );
};

export default TrialBalance; 
