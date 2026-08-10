import React from 'react';
import { VoucherLine } from '../types/voucher';

interface Props {
  line: VoucherLine | null;
  onCancel: () => void;
  onConfirm: (line: VoucherLine) => void;
}

const OpenLedgerConfirm: React.FC<Props> = ({ line, onCancel, onConfirm }) => {
  if (!line) return null;
  return (
    <div className="fixed inset-0 z-[120] flex items-center justify-center bg-slate-900/50 px-4">
      <div className="w-full max-w-sm bg-white rounded-lg shadow-2xl border border-slate-200 p-5">
        <h3 className="text-sm font-bold text-slate-800 mb-1">Open this Ledger?</h3>
        <p className="text-xs text-slate-500 mb-4">
          Navigate to the ledger for{' '}
          <span className="font-semibold text-slate-700">
            {line.account_code} — {line.account_name}
          </span>
          ?
        </p>
        <div className="flex justify-end gap-2">
          <button
            onClick={onCancel}
            className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded"
          >
            Cancel
          </button>
          <button
            onClick={() => onConfirm(line)}
            autoFocus
            className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded"
          >
            Open Ledger
          </button>
        </div>
      </div>
    </div>
  );
};

export default OpenLedgerConfirm;