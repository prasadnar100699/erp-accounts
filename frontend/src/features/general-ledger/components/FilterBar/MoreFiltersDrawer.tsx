// frontend/src/features/general-ledger/components/FilterBar/MoreFiltersDrawer.tsx
import React, { useState, useEffect } from 'react';
import { X } from 'lucide-react';
import { LedgerFilterFields } from './LedgerFilterFields';
import { DEFAULT_FILTERS } from '../../constants';
import type { FilterState } from '../../types';

interface MoreFiltersDrawerProps {
  open: boolean;
  filters: FilterState;
  availableCurrencies: string[];
  onClose: () => void;
  onApply: (filters: FilterState) => void;
}

/**
 * Slide-over drawer (full-screen on mobile, side panel on desktop) holding
 * every Tally-style filter beyond the compact top bar: voucher-no range,
 * amount range, narration, entry side, exclude-zero, sort order, currency.
 */
export const MoreFiltersDrawer: React.FC<MoreFiltersDrawerProps> = ({
  open,
  filters,
  availableCurrencies,
  onClose,
  onApply,
}) => {
  const [draft, setDraft] = useState<FilterState>(filters);

  useEffect(() => {
    if (open) setDraft(filters);
  }, [open, filters]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[110] flex justify-end">
      <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-[1px]" onClick={onClose} />
      <div className="relative w-full sm:w-[420px] h-full bg-white shadow-2xl flex flex-col animate-in slide-in-from-right">
        <div className="px-5 py-3.5 border-b bg-slate-50 flex items-center justify-between flex-shrink-0">
          <h2 className="text-sm font-bold text-slate-800">More Filters</h2>
          <button onClick={onClose} className="p-1.5 hover:bg-slate-200 rounded">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <LedgerFilterFields
            draft={draft}
            onChange={(patch) => setDraft((prev) => ({ ...prev, ...patch }))}
            availableCurrencies={availableCurrencies}
            hideDateRange
          />
        </div>

        <div className="px-5 py-3.5 border-t bg-slate-50 flex items-center justify-between gap-2 flex-shrink-0">
          <button
            onClick={() => setDraft({ ...DEFAULT_FILTERS, from: filters.from, to: filters.to })}
            className="px-4 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded transition-colors"
          >
            Reset
          </button>
          <div className="flex gap-2">
            <button
              onClick={onClose}
              className="px-4 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-200 rounded transition-colors"
            >
              Cancel
            </button>
            <button
              onClick={() => onApply(draft)}
              className="px-4 py-1.5 text-sm font-semibold text-white bg-slate-800 hover:bg-slate-900 rounded shadow-sm transition-colors"
            >
              Apply Filters
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
