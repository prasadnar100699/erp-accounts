
import React from 'react';
import { ShieldCheck, Search, Filter, Download, User } from 'lucide-react';
import { MOCK_AUDIT_TRAIL } from '@/constants';

export const AuditTrail: React.FC = () => {
  return (
    <div className="p-8mx-auto space-y-6">
      <div className="flex justify-between items-end">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight flex items-center gap-3">
            <ShieldCheck className="w-8 h-8 text-blue-600" />
            Audit Trail
          </h2>
          <p className="text-slate-500 mt-1">Immutable log of all sensitive financial actions and data modifications</p>
        </div>
        <div className="flex gap-3">
          <button className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-md text-sm font-medium hover:bg-slate-50 flex items-center gap-2">
            <Download className="w-4 h-4" /> Export for Compliance
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[calc(100vh-220px)]">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input 
              type="text" 
              placeholder="Filter by User, Module or Action..." 
              className="w-full max-w-sm pl-10 pr-4 py-2 bg-white border border-slate-200 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
          <button className="px-4 py-2 bg-white border border-slate-200 text-slate-600 rounded flex items-center gap-2 text-sm font-medium hover:bg-slate-50">
            <Filter className="w-4 h-4" /> Advanced Filter
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-sm erp-table sticky-header">
            <thead className="bg-slate-50 sticky top-0 z-10 border-b border-slate-200">
              <tr className="text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                <th className="px-6 py-4">Timestamp</th>
                <th className="px-6 py-4">User</th>
                <th className="px-6 py-4">Action</th>
                <th className="px-6 py-4">Module</th>
                <th className="px-6 py-4">Object / Details</th>
                <th className="px-6 py-4">IP Address</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {MOCK_AUDIT_TRAIL.map((entry) => (
                <tr key={entry.id} className="hover:bg-slate-50/50">
                  <td className="px-6 py-4 text-slate-500 font-mono text-xs">{entry.timestamp}</td>
                  <td className="px-6 py-4 font-medium text-slate-800 flex items-center gap-2">
                    <User className="w-4 h-4 text-slate-400" />
                    {entry.user}
                  </td>
                  <td className="px-6 py-4 font-bold text-slate-900">{entry.action}</td>
                  <td className="px-6 py-4">
                    <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px] font-bold uppercase tracking-tight border border-slate-200">
                      {entry.module}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-slate-500 text-xs italic">{entry.details}</td>
                  <td className="px-6 py-4 text-slate-400 font-mono text-xs">{entry.ipAddress}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex justify-between items-center">
          <span className="text-xs text-slate-400">Security Note: Audit logs are read-only and maintained for a minimum of 7 years.</span>
          <div className="flex gap-2">
            <button className="px-3 py-1 bg-white border border-slate-200 text-xs rounded hover:bg-slate-50 transition-all">Previous</button>
            <button className="px-3 py-1 bg-white border border-slate-200 text-xs rounded hover:bg-slate-50 transition-all">Next</button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default AuditTrail; 
