// frontend/src/features/general-ledger/components/LedgerTable/ColumnsMenu.tsx
import React, { useState, useRef, useEffect } from 'react';
import { Columns3 } from 'lucide-react';
import type { ColPrefs } from '../../types';

interface ColumnsMenuProps {
  colPrefs: ColPrefs;
  onChange: (patch: Partial<Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>>) => void;
}

const OPTIONS: { key: keyof Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>; label: string }[] = [
  { key: 'showDebit', label: 'Debit' },
  { key: 'showCredit', label: 'Credit' },
  { key: 'showBalance', label: 'Balance' },
  { key: 'showForeign', label: 'Foreign Amt / FC / Rate' },
];

/**
 * Tally-style column chooser — lets the user hide columns they don't need
 * (e.g. drop Foreign Amt/FC/Rate on a domestic-only account to reclaim
 * horizontal space) without affecting any filtering.
 */
export const ColumnsMenu: React.FC<ColumnsMenuProps> = ({ colPrefs, onChange }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onClickOutside);
    return () => document.removeEventListener('mousedown', onClickOutside);
  }, []);

  const visibleCount = OPTIONS.filter((o) => colPrefs[o.key]).length;
  const atLeastOneVisible = visibleCount > 0;

  return (
    <div className="relative flex-shrink-0" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded text-xs font-semibold"
      >
        <Columns3 className="w-3.5 h-3.5" />
        Columns
      </button>

      {open && (
        <div className="absolute right-0 top-full mt-1 w-56 bg-white border border-slate-200 rounded-lg shadow-xl z-[120] py-2">
          <div className="px-3 pb-1.5 text-[10px] uppercase tracking-wider text-slate-400 font-semibold">
            Show columns
          </div>
          {OPTIONS.map((opt) => {
            const checked = colPrefs[opt.key];
            // Prevent unchecking the last remaining visible column so the
            // table never ends up with nothing but Date/Particulars/Voucher.
            const disableUncheck = checked && !atLeastOneVisible === false && visibleCount === 1;
            return (
              <label
                key={opt.key}
                className={`flex items-center gap-2 px-3 py-1.5 text-xs text-slate-700 cursor-pointer hover:bg-slate-50 ${
                  disableUncheck ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  disabled={disableUncheck}
                  onChange={(e) => onChange({ [opt.key]: e.target.checked } as any)}
                  className="accent-slate-800"
                />
                {opt.label}
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
};
