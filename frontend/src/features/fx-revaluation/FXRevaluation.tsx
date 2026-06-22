
import React from 'react';
import { RefreshCw, Globe, ArrowRightLeft, TrendingUp, TrendingDown, AlertCircle } from 'lucide-react';

const MOCK_REVAL = [
  { account: '1100-02 HSBC EUR', currency: 'EUR', balance: 450000, bookRate: 1.05, currentRate: 1.085, bookVal: 472500, currentVal: 488250, variance: 15750 },
  { account: '1100-03 UBS CHF', currency: 'CHF', balance: 220000, bookRate: 1.12, currentRate: 1.102, bookVal: 246400, currentVal: 242440, variance: -3960 },
  { account: '1200-AR Accounts Rec.', currency: 'GBP', balance: 12500, bookRate: 1.28, currentRate: 1.254, bookVal: 16000, currentVal: 15675, variance: -325 },
];

export const FXRevaluation: React.FC = () => {
  return (
    <div className="p-8mx-auto space-y-6">
      <div className="flex justify-between items-end">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">FX Revaluation</h2>
          <p className="text-slate-500 mt-1 italic">Mark-to-market analysis for multi-currency accounts</p>
        </div>
        <button className="px-6 py-2.5 bg-blue-600 text-white rounded-md text-sm font-bold hover:bg-blue-700 shadow-lg shadow-blue-100 flex items-center gap-2">
          <RefreshCw className="w-4 h-4" /> Run Period Revaluation
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-green-50 text-green-600 rounded-lg"><TrendingUp className="w-5 h-5" /></div>
            <p className="text-xs font-bold text-slate-400 uppercase">Unrealized Gain</p>
          </div>
          <h3 className="text-3xl font-bold text-green-600 font-mono">+$15,750.00</h3>
          <p className="text-xs text-slate-500 mt-2">Primarily driven by EUR/USD strength</p>
        </div>
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-red-50 text-red-600 rounded-lg"><TrendingDown className="w-5 h-5" /></div>
            <p className="text-xs font-bold text-slate-400 uppercase">Unrealized Loss</p>
          </div>
          <h3 className="text-3xl font-bold text-red-600 font-mono">-$4,285.00</h3>
          <p className="text-xs text-slate-500 mt-2">Driven by CHF and GBP fluctuations</p>
        </div>
        <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className="p-2 bg-blue-50 text-blue-600 rounded-lg"><ArrowRightLeft className="w-5 h-5" /></div>
            <p className="text-xs font-bold text-slate-400 uppercase">Net Impact (P&L)</p>
          </div>
          <h3 className="text-3xl font-bold text-slate-900 font-mono">+$11,465.00</h3>
          <p className="text-xs text-slate-500 mt-2">To be posted to Account 4300-FXGain</p>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="px-6 py-4 bg-amber-50 border-b border-amber-200 flex items-center gap-3">
          <AlertCircle className="w-4 h-4 text-amber-600" />
          <p className="text-xs font-medium text-amber-800">Review current period exchange rates before running revaluation entries.</p>
        </div>
        <table className="w-full text-sm erp-table">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr className="text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">
              <th className="px-6 py-4">GL Account</th>
              <th className="px-6 py-4 text-center">CCY</th>
              <th className="px-6 py-4 text-right">Balance</th>
              <th className="px-6 py-4 text-right">Book Rate</th>
              <th className="px-6 py-4 text-right">Current Rate</th>
              <th className="px-6 py-4 text-right">Current Val (USD)</th>
              <th className="px-6 py-4 text-right">Unrealized G/L</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {MOCK_REVAL.map((row, i) => (
              <tr key={i}>
                <td className="px-6 py-4 font-bold text-slate-800">{row.account}</td>
                <td className="px-6 py-4 text-center">
                  <span className="text-[10px] font-bold bg-slate-100 px-1.5 py-0.5 rounded text-slate-600">{row.currency}</span>
                </td>
                <td className="px-6 py-4 text-right font-mono text-slate-600">{row.balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                <td className="px-6 py-4 text-right font-mono text-slate-400 text-xs">{row.bookRate.toFixed(4)}</td>
                <td className="px-6 py-4 text-right font-mono text-blue-600 text-xs font-bold">{row.currentRate.toFixed(4)}</td>
                <td className="px-6 py-4 text-right font-mono font-bold text-slate-900">${row.currentVal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
                <td className={`px-6 py-4 text-right font-mono font-bold ${row.variance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {row.variance >= 0 ? '+' : ''}{row.variance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default FXRevaluation; 
