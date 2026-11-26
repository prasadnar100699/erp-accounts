// frontend/src/features/general-ledger/components/LedgerTable/PeriodSummaryBar.tsx
import React from 'react';
import type { ColPrefs } from '../../types';
import { formatCurrency } from '@/lib/currencyFormatting';

interface PeriodSummaryBarProps {
  footerRef: React.RefObject<HTMLDivElement>;
  footerPos: { left: number; width: number };
  openingBalance: number;
  totals: { totalDebit: number; totalCredit: number; closing: number };
  colPrefs: ColPrefs;
  currencyCode?: string | null;
}

export const PeriodSummaryBar: React.FC<PeriodSummaryBarProps> = ({
  footerRef,
  footerPos,
  openingBalance,
  totals,
  colPrefs,
  currencyCode,
}) => {
  const fmt = (n: number) => formatCurrency(n, { currencyCode });

  return (
    <div
      ref={footerRef}
      style={{ position: 'fixed', bottom: 0, left: footerPos.left, width: footerPos.width, zIndex: 40 }}
      className="bg-slate-900 text-white border-t border-slate-700 shadow-2xl pointer-events-none"
    >
      <div className="mx-auto w-full max-w-screen-2xl px-4 lg:px-6 pointer-events-auto">
        <div className="py-2.5 flex flex-wrap items-center justify-between gap-4 sm:gap-6 md:gap-10">
          <span className="text-[10px] font-bold uppercase tracking-widest text-slate-400 whitespace-nowrap">
            Period Summary
          </span>

          <div className="flex gap-6 sm:gap-8 md:gap-12 lg:gap-16 flex-wrap justify-end">
            <div className="text-right min-w-[80px]">
              <div className="text-[9px] uppercase text-slate-500 font-bold">Opening</div>
              <div className="text-xs font-mono font-bold text-slate-200">{fmt(openingBalance)}</div>
            </div>

            {colPrefs.showDebit && (
              <div className="text-right min-w-[80px]">
                <div className="text-[9px] uppercase text-slate-500 font-bold">Debit</div>
                <div className="text-xs font-mono font-bold text-slate-200">{fmt(totals.totalDebit)}</div>
              </div>
            )}

            {colPrefs.showCredit && (
              <div className="text-right min-w-[80px]">
                <div className="text-[9px] uppercase text-slate-500 font-bold">Credit</div>
                <div className="text-xs font-mono font-bold text-slate-200">{fmt(totals.totalCredit)}</div>
              </div>
            )}

            {colPrefs.showBalance && (
              <div className="text-right min-w-[110px] border-l border-slate-700 pl-4">
                <div className="text-[9px] uppercase text-slate-500 font-bold">Closing</div>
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
    </div>
  );
};
