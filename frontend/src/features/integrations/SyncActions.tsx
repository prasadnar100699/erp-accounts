
import React, { useState } from 'react';
import { RefreshCcw, Database, ArrowRight, CheckCircle2, AlertCircle, Play } from 'lucide-react';

export const SyncActions: React.FC<{ module: string }> = ({ module }) => {
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSync, setLastSync] = useState('2024-05-15 14:30');

  const triggerSync = () => {
    setIsSyncing(true);
    setTimeout(() => {
      setIsSyncing(false);
      setLastSync(new Date().toLocaleString());
    }, 2500);
  };

  return (
    <div className="p-12 max-w-4xl mx-auto">
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-xl p-12 text-center space-y-8">
        <div className="w-24 h-24 bg-blue-50 dark:bg-blue-900/30 rounded-full flex items-center justify-center mx-auto relative">
          <Database className="w-10 h-10 text-blue-600 dark:text-blue-400" />
          <div className="absolute -right-2 top-0 p-2 bg-white dark:bg-slate-950 rounded-full border border-slate-200 dark:border-slate-800 shadow-sm">
            <RefreshCcw className={`w-4 h-4 text-blue-600 ${isSyncing ? 'animate-spin' : ''}`} />
          </div>
        </div>
        
        <div className="space-y-2">
          <h2 className="text-3xl font-bold text-slate-900 dark:text-slate-100">Sync {module}</h2>
          <p className="text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Synchronize financial data from the Alchem Industries {module.includes('Invoice') ? 'Sales' : 'Procurement'} Distribution server.
          </p>
        </div>

        <div className="flex items-center justify-center gap-12 py-8 border-y border-slate-50 dark:border-slate-800">
          <div className="text-center">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Source System</p>
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">Distribution API</p>
          </div>
          <ArrowRight className="w-6 h-6 text-slate-300" />
          <div className="text-center">
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-1">Target Module</p>
            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">Accounting ERP</p>
          </div>
        </div>

        <div className="flex flex-col items-center gap-6">
          <button 
            onClick={triggerSync}
            disabled={isSyncing}
            className={`px-8 py-3 rounded-full font-bold transition-all flex items-center gap-3 shadow-lg ${
              isSyncing 
              ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
              : 'bg-blue-600 text-white hover:bg-blue-700 hover:scale-105 active:scale-95 shadow-blue-100'
            }`}
          >
            {isSyncing ? <RefreshCcw className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5" />}
            {isSyncing ? 'Synchronizing Data...' : 'Start Manual Sync'}
          </button>
          
          <div className="flex items-center gap-2 text-sm">
            <span className="text-slate-400">Last successful sync:</span>
            <span className="font-bold text-slate-700 dark:text-slate-300">{lastSync}</span>
            <CheckCircle2 className="w-4 h-4 text-green-500" />
          </div>
        </div>

        <div className="bg-amber-50 dark:bg-amber-900/10 border border-amber-100 dark:border-amber-900/30 rounded-xl p-6 text-left flex gap-4">
          <AlertCircle className="w-6 h-6 text-amber-600 shrink-0" />
          <p className="text-xs text-amber-800 dark:text-amber-400 leading-relaxed">
            Note: This action will only pull new and modified records. Historical entries marked as <strong>Audited</strong> will not be overwritten. Check the <a href="#/sync/logs" className="underline font-bold">Sync Logs</a> for detailed results.
          </p>
        </div>
      </div>
    </div>
  );
};

export default SyncActions; 
