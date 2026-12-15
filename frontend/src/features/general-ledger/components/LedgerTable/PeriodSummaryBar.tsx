// frontend/src/features/general-ledger/components/LedgerTable/PeriodSummaryBar.tsx
import React from 'react';
import type { ColPrefs } from '../../types';
import { formatCurrency } from '@/lib/currencyFormatting';

interface PeriodSummaryBarProps {
  openingBalance: number;
  totals: { totalDebit: number; totalCredit: number; closing: number };
  colPrefs: ColPrefs;
  currencyCode?: string | null;
  entryCount: number;
}

export const PeriodSummaryBar: React.FC<PeriodSummaryBarProps> = ({
  openingBalance,
  totals,
  colPrefs,
  currencyCode,
  entryCount,
}) => {
  const fmt = (n: number) => formatCurrency(n, { currencyCode });

  return (
    <div className="flex-shrink-0 bg-slate-900 text-white border-t border-slate-700 px-4 lg:px-6 py-2.5 z-20">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400">
            Period Summary
          </span>
          <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300">
            {entryCount.toLocaleString('en-IN')} {entryCount === 1 ? 'entry' : 'entries'}
          </span>
        </div>

        <div className="flex gap-6 sm:gap-8 md:gap-12 flex-wrap justify-end tabular-nums">
          <div className="text-right min-w-[80px]">
            <div className="text-[9px] uppercase text-slate-400 font-bold">Opening</div>
            <div className="text-xs font-mono font-bold text-slate-200">{fmt(openingBalance)}</div>
          </div>

          {colPrefs.showDebit && (
            <div className="text-right min-w-[80px]">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Debit</div>
              <div className="text-xs font-mono font-bold text-slate-200">{fmt(totals.totalDebit)}</div>
            </div>
          )}

          {colPrefs.showCredit && (
            <div className="text-right min-w-[80px]">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Credit</div>
              <div className="text-xs font-mono font-bold text-slate-200">{fmt(totals.totalCredit)}</div>
            </div>
          )}

          {colPrefs.showBalance && (
            <div className="text-right min-w-[110px] border-l border-slate-700 pl-4">
              <div className="text-[9px] uppercase text-slate-400 font-bold">Closing</div>
              <div
                className={`text-xs font-mono font-bold ${
                  totals.closing < 0 ? 'text-red-400' : 'text-emerald-400'
                }`}
              >
                {fmt(totals.closing)}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
