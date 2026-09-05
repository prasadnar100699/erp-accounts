// frontend/src/features/general-ledger/components/OpenLedgerDialog/OpenLedgerDialog.tsx
import React, { useState, useEffect } from 'react';
import { getAccountTypeStyle } from '../../utils/accountStyle';
import { LedgerFilterFields } from '../FilterBar/LedgerFilterFields';
import { DEFAULT_FILTERS, DEFAULT_COL_PREFS } from '../../constants';
import type { Account, ColPrefs, FilterState } from '../../types';

interface OpenLedgerDialogProps {
  account: Account | null;
  fiscalPeriodLabel: string;
  defaultFrom: string;
  defaultTo: string;
  /** Current column prefs so the dialog can seed its draft. */
  colPrefs: ColPrefs;
  onCancel: () => void;
  onConfirm: (
    filters: FilterState,
    columns: Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>,
  ) => void;
}

export const OpenLedgerDialog: React.FC<OpenLedgerDialogProps> = ({
  account,
  fiscalPeriodLabel,
  defaultFrom,
  defaultTo,
  colPrefs,
  onCancel,
  onConfirm,
}) => {
  const [draft, setDraft] = useState<FilterState>({
    ...DEFAULT_FILTERS,
    from: defaultFrom,
    to: defaultTo,
  });

  const [draftCols, setDraftCols] = useState<
    Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>
  >({
    showDebit: colPrefs.showDebit,
    showCredit: colPrefs.showCredit,
    showBalance: colPrefs.showBalance,
    showForeign: colPrefs.showForeign,
  });

  // Reset whenever a new account is staged
  useEffect(() => {
    setDraft({ ...DEFAULT_FILTERS, from: defaultFrom, to: defaultTo });
    setDraftCols({
      showDebit: colPrefs.showDebit,
      showCredit: colPrefs.showCredit,
      showBalance: colPrefs.showBalance,
      showForeign: colPrefs.showForeign,
    });
  }, [defaultFrom, defaultTo, account?.id, colPrefs]);

  // Keyboard: Escape → cancel
  useEffect(() => {
    if (!account) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [account, onCancel]);

  if (!account) return null;

  const typeStyle = getAccountTypeStyle(account.account_type);
  const TypeIcon = typeStyle.icon;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/40 backdrop-blur-[1px] px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-ledger-title"
    >
      <div className="w-full max-w-md bg-white rounded-lg shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b bg-slate-50 flex items-center gap-2 flex-shrink-0">
          <span className={`w-7 h-7 rounded flex items-center justify-center flex-shrink-0 ${typeStyle.bg}`}>
            <TypeIcon className={`w-4 h-4 ${typeStyle.color}`} />
          </span>
          <h2 id="open-ledger-title" className="text-sm font-bold text-slate-800">
            Open Ledger
          </h2>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4 overflow-y-auto">
          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              Account
            </div>
            <div className="text-sm font-semibold text-slate-900">
              <span className="font-mono text-slate-500 mr-1.5">{account.code}</span>
              {account.name}
            </div>
          </div>

          <div>
            <div className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              Fiscal Period
            </div>
            <div className="text-sm text-slate-700">{fiscalPeriodLabel}</div>
          </div>

          <LedgerFilterFields
            draft={draft}
            onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
            availableCurrencies={[]}
            colPrefs={draftCols}
            onColumnsChange={(patch) => setDraftCols((prev) => ({ ...prev, ...patch }))}
          />
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t bg-slate-50 flex items-center justify-end gap-2 flex-shrink-0">
          <button
            onClick={onCancel}
            className="px-4 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => onConfirm(draft, draftCols)}
            autoFocus
            className="px-4 py-1.5 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded shadow-sm transition-colors"
          >
            Open Ledger
          </button>
        </div>
      </div>
    </div>
  );
};