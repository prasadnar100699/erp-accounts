// frontend/src/features/general-ledger/components/OpenLedgerDialog/OpenLedgerDialog.tsx
import React, { useState, useEffect } from 'react';
import { DatePicker, Select } from 'antd';
import dayjs from 'dayjs';
import { Calendar, ChevronDown, ChevronUp, SlidersHorizontal, X } from 'lucide-react';
import { todayYmd } from '@/lib/dateFormat';
import { getAccountTypeStyle } from '../../utils/accountStyle';
import { DEFAULT_FILTERS, VOUCHER_TYPE_OPTIONS, ENTRY_SIDE_OPTIONS } from '../../constants';
import type { Account, ColPrefs, FilterState } from '../../types';

interface OpenLedgerDialogProps {
  account: Account | null;
  fiscalPeriodLabel: string;
  defaultFrom: string;
  defaultTo: string;
  colPrefs: ColPrefs;
  onCancel: () => void;
  onConfirm: (
    filters: FilterState,
    columns: Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>,
  ) => void;
}

const COLUMN_OPTIONS: {
  key: keyof Pick<ColPrefs, 'showDebit' | 'showCredit' | 'showBalance' | 'showForeign'>;
  label: string;
}[] = [
  { key: 'showDebit', label: 'Debit' },
  { key: 'showCredit', label: 'Credit' },
  { key: 'showBalance', label: 'Balance' },
  { key: 'showForeign', label: 'Foreign / FC / Rate' },
];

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

  const [draftCols, setDraftCols] = useState({
    showDebit: colPrefs.showDebit,
    showCredit: colPrefs.showCredit,
    showBalance: colPrefs.showBalance,
    showForeign: colPrefs.showForeign,
  });

  const [showAdvanced, setShowAdvanced] = useState(false);

  useEffect(() => {
    setDraft({ ...DEFAULT_FILTERS, from: defaultFrom, to: defaultTo });
    setDraftCols({
      showDebit: colPrefs.showDebit,
      showCredit: colPrefs.showCredit,
      showBalance: colPrefs.showBalance,
      showForeign: colPrefs.showForeign,
    });
    setShowAdvanced(false);
  }, [defaultFrom, defaultTo, account?.id, colPrefs]);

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
  const visibleColCount = COLUMN_OPTIONS.filter((o) => draftCols[o.key]).length;

  const today = dayjs(todayYmd());
  const presets = [
    { label: 'Today', from: today.format('YYYY-MM-DD'), to: today.format('YYYY-MM-DD') },
    { label: 'Last 7 Days', from: today.subtract(6, 'day').format('YYYY-MM-DD'), to: today.format('YYYY-MM-DD') },
    { label: 'This Month', from: today.startOf('month').format('YYYY-MM-DD'), to: today.format('YYYY-MM-DD') },
    { label: 'Last 30 Days', from: today.subtract(29, 'day').format('YYYY-MM-DD'), to: today.format('YYYY-MM-DD') },
    { label: 'Full Period', from: undefined, to: undefined },
  ];

  const patch = (p: Partial<FilterState>) => setDraft((prev) => ({ ...prev, ...p }));

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/45 backdrop-blur-[2px] px-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="open-ledger-title"
      onClick={onCancel}
    >
      <div
        className="w-full max-w-xl bg-white rounded-xl shadow-2xl border border-slate-200 overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header with Account Identity */}
        <div className="px-5 py-4 border-b border-slate-200 bg-slate-50/80 flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className={`w-10 h-10 rounded-lg flex items-center justify-center flex-shrink-0 ${typeStyle.bg}`}>
              <TypeIcon className={`w-5 h-5 ${typeStyle.color}`} />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700">
                  {account.code}
                </span>
                <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${typeStyle.bg} ${typeStyle.color}`}>
                  {account.account_type}
                </span>
                {account.currency && (
                  <span className="text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-600">
                    {account.currency}
                  </span>
                )}
              </div>
              <h2 id="open-ledger-title" className="text-sm font-bold text-slate-900 truncate mt-1">
                {account.name}
              </h2>
              <div className="flex items-center gap-1.5 text-[11px] text-slate-500 mt-0.5">
                <Calendar className="w-3 h-3 text-slate-400" />
                <span>{fiscalPeriodLabel}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 rounded-lg transition-colors"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-4 overflow-y-auto">
          {/* Quick Date Presets */}
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1.5">
              Date Range
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2.5">
              {presets.map((p) => {
                const active = draft.from === p.from && draft.to === p.to;
                return (
                  <button
                    key={p.label}
                    type="button"
                    onClick={() => patch({ from: p.from, to: p.to })}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md border transition-colors ${
                      active
                        ? 'bg-slate-800 text-white border-slate-800'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {p.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <DatePicker
                value={draft.from ? dayjs(draft.from) : null}
                onChange={(d) => patch({ from: d ? d.format('YYYY-MM-DD') : undefined })}
                format="DD/MM/YYYY"
                placeholder="From date"
                className="w-full"
                disabledDate={(c) => !!c && c.isAfter(today, 'day')}
              />
              <DatePicker
                value={draft.to ? dayjs(draft.to) : null}
                onChange={(d) => patch({ to: d ? d.format('YYYY-MM-DD') : undefined })}
                format="DD/MM/YYYY"
                placeholder="To date"
                className="w-full"
                disabledDate={(c) => !!c && c.isAfter(today, 'day')}
              />
            </div>
          </div>

          {/* Voucher Types */}
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
              Voucher Types
            </label>
            <Select
              mode="multiple"
              placeholder="All voucher types"
              className="w-full"
              value={draft.voucherTypes}
              onChange={(values: string[]) => patch({ voucherTypes: values })}
              options={VOUCHER_TYPE_OPTIONS}
              maxTagCount={3}
              allowClear
            />
          </div>

          {/* Columns Pill Toggles */}
          <div>
            <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1.5">
              Visible Columns
            </label>
            <div className="flex flex-wrap gap-2">
              {COLUMN_OPTIONS.map((opt) => {
                const active = draftCols[opt.key];
                const locked = active && visibleColCount === 1;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={locked}
                    onClick={() => setDraftCols((prev) => ({ ...prev, [opt.key]: !prev[opt.key] }))}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                      active
                        ? 'bg-blue-50 text-blue-700 border-blue-200'
                        : 'bg-white text-slate-500 border-slate-200 hover:bg-slate-50'
                    } ${locked ? 'opacity-50 cursor-not-allowed' : ''}`}
                  >
                    {active ? '✓ ' : '+ '}
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible Advanced Filters */}
          <div className="border border-slate-200 rounded-lg overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="w-full px-3.5 py-2.5 bg-slate-50/70 hover:bg-slate-100/70 flex items-center justify-between text-xs font-semibold text-slate-700 transition-colors"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="w-3.5 h-3.5 text-slate-500" />
                Advanced Filters
                <span className="font-normal text-slate-400">(Amount, Narration, Entry Side, Sort)</span>
              </span>
              {showAdvanced ? <ChevronUp className="w-4 h-4 text-slate-400" /> : <ChevronDown className="w-4 h-4 text-slate-400" />}
            </button>

            {showAdvanced && (
              <div className="p-3.5 space-y-3.5 bg-white border-t border-slate-200">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                      Min Amount
                    </label>
                    <input
                      type="number"
                      value={draft.minAmount ?? ''}
                      onChange={(e) => patch({ minAmount: e.target.value ? Number(e.target.value) : undefined })}
                      className="w-full text-xs border border-slate-300 px-2.5 py-1.5 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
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
                      onChange={(e) => patch({ maxAmount: e.target.value ? Number(e.target.value) : undefined })}
                      className="w-full text-xs border border-slate-300 px-2.5 py-1.5 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                      placeholder="Any"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                      Invoice / Reference No.
                    </label>
                    <input
                      value={draft.invoice}
                      onChange={(e) => patch({ invoice: e.target.value })}
                      className="w-full text-xs border border-slate-300 px-2.5 py-1.5 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                      placeholder="Invoice / reference..."
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                      Narration Contains
                    </label>
                    <input
                      value={draft.narration}
                      onChange={(e) => patch({ narration: e.target.value })}
                      className="w-full text-xs border border-slate-300 px-2.5 py-1.5 rounded-md focus:outline-none focus:ring-1 focus:ring-blue-500"
                      placeholder="Keyword..."
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                      Sort Order
                    </label>
                    <Select
                      size="small"
                      className="w-full"
                      value={draft.sortOrder}
                      onChange={(val) => patch({ sortOrder: val })}
                      options={[
                        { label: 'Oldest First', value: 'ASC' },
                        { label: 'Newest First', value: 'DESC' },
                      ]}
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
                        onClick={() => patch({ entrySide: opt.value })}
                        className={`px-3 py-1 text-xs font-medium rounded-md border transition-colors ${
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

                <div className="flex flex-wrap items-center gap-4 pt-1">
                  <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.foreignOnly}
                      onChange={(e) => patch({ foreignOnly: e.target.checked })}
                      className="accent-slate-800"
                    />
                    International (forex) only
                  </label>
                  <label className="flex items-center gap-1.5 text-xs text-slate-600 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={draft.excludeZero}
                      onChange={(e) => patch({ excludeZero: e.target.checked })}
                      className="accent-slate-800"
                    />
                    Exclude zero-value rows
                  </label>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50/80 flex items-center justify-between gap-2">
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            Press <kbd className="px-1.5 py-0.5 bg-white border border-slate-200 rounded text-[10px] font-mono">Esc</kbd> to cancel
          </span>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onCancel}
              className="px-4 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-200/80 rounded-lg transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => onConfirm(draft, draftCols)}
              autoFocus
              className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg shadow-sm transition-colors"
            >
              Open Ledger
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
