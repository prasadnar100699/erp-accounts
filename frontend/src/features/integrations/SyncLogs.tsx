
import React from 'react';
import { RefreshCw, Play, Search, AlertCircle, CheckCircle2, Clock } from 'lucide-react';
import { MOCK_SYNC_LOGS } from '@/constants';

export const SyncLogs: React.FC = () => {
  return (
    <div className="p-8mx-auto space-y-6">
      <div className="flex justify-between items-end">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Sync & Integration Logs</h2>
          <p className="text-slate-500 mt-1">Monitor data synchronization from external Sales and Procurement modules</p>
        </div>
        <button className="px-4 py-2 bg-blue-600 text-white rounded-md text-sm font-medium hover:bg-blue-700 shadow-sm flex items-center gap-2">
          <Play className="w-4 h-4" /> Run Global Sync
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        {[
          { label: 'Total Jobs (24h)', value: '42', icon: <Clock className="w-5 h-5" />, color: 'blue' },
          { label: 'Successful', value: '38', icon: <CheckCircle2 className="w-5 h-5" />, color: 'green' },
          { label: 'Failed', value: '3', icon: <AlertCircle className="w-5 h-5" />, color: 'red' },
          { label: 'In Progress', value: '1', icon: <RefreshCw className="w-5 h-5" />, color: 'amber' },
        ].map((stat, i) => (
          <div key={i} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex items-center gap-4">
            <div className={`p-3 rounded-lg bg-${stat.color}-50 text-${stat.color}-600`}>{stat.icon}</div>
            <div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{stat.label}</p>
              <p className="text-2xl font-bold text-slate-900">{stat.value}</p>
            </div>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[calc(100vh-320px)]">
        <div className="px-6 py-4 bg-slate-50 border-b border-slate-200 flex gap-4">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400" />
            <input 
              type="text" 
              placeholder="Search by Sync ID or Module..." 
              className="w-full max-w-sm pl-10 pr-4 py-2 bg-white border border-slate-200 rounded text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/20"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          <table className="w-full text-sm erp-table sticky-header">
            <thead className="bg-slate-50 sticky top-0 z-10">
              <tr className="text-left text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b border-slate-200">
                <th className="px-6 py-4">Sync ID</th>
                <th className="px-6 py-4">Module Type</th>
                <th className="px-6 py-4">Start Time</th>
                <th className="px-6 py-4">Duration</th>
                <th className="px-6 py-4 text-right">Records</th>
                <th className="px-6 py-4">Status</th>
                <th className="px-6 py-4 text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {MOCK_SYNC_LOGS.map((job) => (
                <tr key={job.id} className="group">
                  <td className="px-6 py-4 font-mono text-slate-900 font-bold">{job.id}</td>
                  <td className="px-6 py-4 font-medium text-slate-700">{job.type}</td>
                  <td className="px-6 py-4 text-slate-500 text-xs">{job.startTime}</td>
                  <td className="px-6 py-4 text-slate-400 text-xs">{job.duration}</td>
                  <td className="px-6 py-4 text-right font-mono font-bold text-slate-900">{job.records}</td>
                  <td className="px-6 py-4">
                    <span className={`px-2 py-1 rounded-full text-[10px] font-bold uppercase ${
                      job.status === 'Success' ? 'bg-green-100 text-green-700' :
                      job.status === 'Failed' ? 'bg-red-100 text-red-700' :
                      'bg-blue-100 text-blue-700'
                    }`}>
                      {job.status}
                    </span>
                  </td>
                  <td className="px-6 py-4">
                    <div className="flex justify-center items-center gap-2 opacity-0 group-hover:opacity-100 transition-opacity">
                      {job.status === 'Failed' && (
                        <button className="p-1.5 bg-blue-50 text-blue-600 rounded hover:bg-blue-100 transition-colors" title="Retry Sync">
                          <RefreshCw className="w-4 h-4" />
                        </button>
                      )}
                      <button className="text-xs font-bold text-blue-600 hover:underline">View Details</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default SyncLogs; 
