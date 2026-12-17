// frontend/src/features/general-ledger/components/FilterBar/FilterBar.tsx
import React from 'react';
import { DatePicker, Select } from 'antd';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { SlidersHorizontal } from 'lucide-react';
import { VOUCHER_TYPE_OPTIONS } from '../../constants';
import { countActiveFilters } from '../../utils/filterHelpers';
import { ColumnsMenu } from '../LedgerTable/ColumnsMenu';
import type { ColPrefs, FilterState } from '../../types';

interface FilterBarProps {
  filters: FilterState;
  onPatch: (patch: Partial<FilterState>) => void;
  onApplyDateRange: () => void;
  onReset: () => void;
  onOpenMoreFilters: () => void;
  colPrefs: ColPrefs;
  onColumnsChange: (patch: Partial<Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>>) => void;
}

/**
 * Quick-access row: date range, voucher type, free-text search, and a
 * "More Filters" button that opens the full Tally-style panel. Wraps to a
 * horizontally-scrollable strip on mobile instead of stacking awkwardly.
 */
export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  onPatch,
  onApplyDateRange,
  onReset,
  onOpenMoreFilters,
  colPrefs,
  onColumnsChange,
}) => {
  const activeCount = countActiveFilters(filters);

  return (
    <div className="flex items-center gap-2 px-3 py-2 border-t border-slate-200 bg-slate-50/80 overflow-x-auto whitespace-nowrap">
      <DatePicker
        value={filters.from ? dayjs(filters.from) : null}
        onChange={(date) => onPatch({ from: date?.format('YYYY-MM-DD') })}
        format="DD/MM/YYYY"
        placeholder="From date"
        style={{ width: 128 }}
        size="small"
        disabledDate={(current) => !!current && current.isAfter(dayjs(todayYmd()), 'day')}
      />
      <span className="text-slate-300">—</span>
      <DatePicker
        value={filters.to ? dayjs(filters.to) : null}
        onChange={(date) => onPatch({ to: date?.format('YYYY-MM-DD') })}
        format="DD/MM/YYYY"
        placeholder="To date"
        style={{ width: 128 }}
        size="small"
        disabledDate={(current) => !!current && current.isAfter(dayjs(todayYmd()), 'day')}
      />

      <Select
        mode="multiple"
        placeholder="Voucher Type: All"
        style={{ width: 190 }}
        size="small"
        value={filters.voucherTypes}
        onChange={(values: string[]) => onPatch({ voucherTypes: values })}
        options={VOUCHER_TYPE_OPTIONS}
        maxTagCount={1}
      />

      <input
        className="text-xs border border-slate-300 rounded-md px-3 py-[6px] bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500 flex-1 min-w-[210px]"
        placeholder="Quick search: voucher, invoice, particulars..."
        value={filters.search}
        onChange={(e) => onPatch({ search: e.target.value })}
      />

      <button
        onClick={onOpenMoreFilters}
        className="relative flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded text-xs font-semibold flex-shrink-0"
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        More Filters
        {activeCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 bg-blue-600 text-white text-[9px] font-bold rounded-full w-4 h-4 flex items-center justify-center">
            {activeCount}
          </span>
        )}
      </button>

      <ColumnsMenu colPrefs={colPrefs} onChange={onColumnsChange} />

      <button
        onClick={onApplyDateRange}
        className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded text-xs font-semibold flex-shrink-0"
        title="Apply filters"
      >
        Apply
      </button>
      <button
        onClick={onReset}
        className="px-3 py-1.5 text-slate-600 hover:bg-slate-200 rounded text-xs font-medium border border-slate-300 bg-white flex-shrink-0"
      >
        Reset
      </button>
    </div>
  );
};
