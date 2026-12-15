// frontend/src/features/general-ledger/components/Toolbar/LedgerToolbar.tsx
import React from 'react';
import { CalendarRange, RefreshCw, Download, Printer } from 'lucide-react';
import type { SelectedAccount } from '../../types';

interface LedgerToolbarProps {
  selectedAccount: SelectedAccount | null;
  periodLabel: string;
  loading: boolean;
  onRefresh: () => void;
  onExportExcel: () => void;
  onPrint: () => void;
  exporting?: boolean;
}

export const LedgerToolbar: React.FC<LedgerToolbarProps> = ({
  selectedAccount,
  periodLabel,
  loading,
  onRefresh,
  onExportExcel,
  onPrint,
  exporting = false,
}) => {
  return (
    <div className="px-4 py-3 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-base font-bold text-slate-900 mb-1">General Ledger</h1>
        {selectedAccount ? (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-500">
            <span>
              <span className="text-slate-400 mr-1">Account:</span>
              <span className="font-mono font-semibold text-slate-700">{selectedAccount.code}</span>{' '}
              <span className="font-medium text-slate-700">{selectedAccount.name}</span>
            </span>
            <span className="flex items-center gap-1">
              <CalendarRange className="w-3.5 h-3.5 text-slate-400" />
              <span className="text-slate-400">Period:</span>
              <span className="font-medium text-slate-700">{periodLabel}</span>
            </span>
            <span>
              <span className="text-slate-400 mr-1">Currency:</span>
              <span className="font-medium text-slate-700">{selectedAccount.currency || 'INR'}</span>
            </span>
          </div>
        ) : (
          <p className="text-xs text-slate-400">
            Select an account from the chart of accounts to open its ledger
          </p>
        )}
      </div>

      <div className="flex items-center gap-2 flex-shrink-0">
        <button
          onClick={onRefresh}
          disabled={!selectedAccount || loading}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded transition-colors font-medium text-xs shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
          title="Refresh ledger"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span className="hidden sm:inline">Refresh</span>
        </button>
        <button
          onClick={onExportExcel}
          disabled={!selectedAccount || exporting}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded transition-colors font-medium text-xs shadow-sm disabled:opacity-40 disabled:cursor-not-allowed"
          title="Export to Excel"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{exporting ? 'Preparing…' : 'Export Excel'}</span>
        </button>
        <button
          onClick={onPrint}
          disabled={!selectedAccount}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded transition-colors font-medium text-xs shadow-sm disabled:bg-slate-300 disabled:cursor-not-allowed"
          title="Print ledger"
        >
          <Printer className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Print</span>
        </button>
      </div>
    </div>
  );
};
