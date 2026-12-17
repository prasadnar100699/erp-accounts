// frontend/src/features/general-ledger/components/FilterBar/LedgerFilterFields.tsx
//
// Full Tally-style filter set, as a controlled "draft" form. Used both by
// OpenLedgerDialog (first time you open an account's ledger) and by
// MoreFiltersDrawer (adjusting filters on an already-open ledger).
import React from 'react';
import { DatePicker, Select } from 'antd';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import { VOUCHER_TYPE_OPTIONS, ENTRY_SIDE_OPTIONS } from '../../constants';
import type { ColPrefs, FilterState } from '../../types';

interface LedgerFilterFieldsProps {
  draft: FilterState;
  onChange: (patch: Partial<FilterState>) => void;
  availableCurrencies: string[];
  /** Hide date pickers — used inside MoreFiltersDrawer where date range
   *  is already handled by the compact top bar. */
  hideDateRange?: boolean;
  /** Optional column visibility (used by OpenLedgerDialog). */
  colPrefs?: Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>;
  onColumnsChange?: (
    patch: Partial<Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>>,
  ) => void;
}

const COLUMN_OPTIONS: {
  key: keyof Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>;
  label: string;
}[] = [
  { key: 'showDebit', label: 'Debit' },
  { key: 'showCredit', label: 'Credit' },
  { key: 'showBalance', label: 'Balance' },
  { key: 'showForeign', label: 'Foreign Amt / FC / Rate' },
];

export const LedgerFilterFields: React.FC<LedgerFilterFieldsProps> = ({
  draft,
  onChange,
  availableCurrencies,
  hideDateRange,
  colPrefs,
  onColumnsChange,
}) => {
  const visibleCount = colPrefs
    ? COLUMN_OPTIONS.filter((o) => colPrefs[o.key]).length
    : 0;

  return (
    <div className="space-y-4">
      {!hideDateRange && (
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              From Date
            </label>
            <DatePicker
              value={draft.from ? dayjs(draft.from) : null}
              onChange={(date) => onChange({ from: date ? date.format('YYYY-MM-DD') : undefined })}
              format="DD/MM/YYYY"
              className="w-full"
              allowClear={false}
              disabledDate={(current) => !!current && current.isAfter(dayjs(todayYmd()), 'day')}
            />
          </div>
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              To Date
            </label>
            <DatePicker
              value={draft.to ? dayjs(draft.to) : null}
              onChange={(date) => onChange({ to: date ? date.format('YYYY-MM-DD') : undefined })}
              format="DD/MM/YYYY"
              className="w-full"
              allowClear={false}
              disabledDate={(current) => !!current && current.isAfter(dayjs(todayYmd()), 'day')}
            />
          </div>
        </div>
      )}

      <div>
        <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
          Voucher Types
          <span className="normal-case tracking-normal font-normal text-slate-400 ml-1">
            (leave empty for all)
          </span>
        </label>
        <Select
          mode="multiple"
          placeholder="All voucher types"
          className="w-full"
          value={draft.voucherTypes}
          onChange={(values: string[]) => onChange({ voucherTypes: values })}
          options={VOUCHER_TYPE_OPTIONS}
          maxTagCount={3}
          allowClear
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
            Min Amount
          </label>
          <input
            type="number"
            value={draft.minAmount ?? ''}
            onChange={(e) => onChange({ minAmount: e.target.value ? Number(e.target.value) : undefined })}
            className="w-full text-xs border border-slate-300 px-2.5 py-2 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            placeholder="0"
          />
        </div>
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
            Max Amount
          </label>
          <input
            type="number"
            value={draft.maxAmount ?? ''}
            onChange={(e) => onChange({ maxAmount: e.target.value ? Number(e.target.value) : undefined })}
            className="w-full text-xs border border-slate-300 px-2.5 py-2 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            placeholder="Any"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
            Currency
          </label>
          <Select
            allowClear
            placeholder="All currencies"
            className="w-full"
            value={draft.currency}
            onChange={(val) => onChange({ currency: val || undefined })}
            options={availableCurrencies.map((c) => ({ label: c, value: c }))}
          />
        </div>
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
            Sort Order
          </label>
          <Select
            className="w-full"
            value={draft.sortOrder}
            onChange={(val) => onChange({ sortOrder: val })}
            options={[
              { label: 'Oldest First', value: 'ASC' },
              { label: 'Newest First', value: 'DESC' },
            ]}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
            Invoice / Reference No.
          </label>
          <input
            value={draft.invoice}
            onChange={(e) => onChange({ invoice: e.target.value })}
            className="w-full text-xs border border-slate-300 px-2.5 py-2 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            placeholder="Search invoice or reference..."
          />
        </div>
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-slate-500 font-semibold mb-1">
            Narration Contains
          </label>
          <input
            value={draft.narration}
            onChange={(e) => onChange({ narration: e.target.value })}
            className="w-full text-xs border border-slate-300 px-2.5 py-2 rounded-md bg-white focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-500"
            placeholder="Search narration..."
          />
        </div>
      </div>

      <div>
        <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
          Entry Side
        </label>
        <div className="flex gap-2">
          {ENTRY_SIDE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => onChange({ entrySide: opt.value })}
              className={`px-3 py-1.5 text-xs font-medium rounded border transition-colors ${
                draft.entrySide === opt.value
                  ? 'bg-slate-800 text-white border-slate-800'
                  : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center gap-4">
        <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={draft.foreignOnly}
            onChange={(e) => onChange({ foreignOnly: e.target.checked })}
            className="accent-slate-800"
          />
          International (forex) only
        </label>
        <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={draft.excludeZero}
            onChange={(e) => onChange({ excludeZero: e.target.checked })}
            className="accent-slate-800"
          />
          Exclude zero-value rows
        </label>
      </div>

      {/* ── Columns to show in the ledger ─────────────────────────────── */}
      {colPrefs && onColumnsChange && (
        <div>
          <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1.5">
            Columns to show
          </label>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
            {COLUMN_OPTIONS.map((opt) => {
              const checked = colPrefs[opt.key];
              // Keep at least one amount column visible
              const disableUncheck = checked && visibleCount === 1;
              return (
                <label
                  key={opt.key}
                  className={`flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none ${
                    disableUncheck ? 'opacity-50 cursor-not-allowed' : ''
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={disableUncheck}
                    onChange={(e) => onColumnsChange({ [opt.key]: e.target.checked })}
                    className="accent-slate-800"
                  />
                  {opt.label}
                </label>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};