// frontend/src/features/general-ledger/components/LedgerTable/LedgerTable.tsx
import React, { useRef, useState, useEffect, useCallback } from 'react';
import { FileText } from 'lucide-react';
import { LedgerRow } from './LedgerRow';
import type { ColPrefs, LedgerEntry, SelectedAccount } from '../../types';

interface LedgerTableProps {
  loading: boolean;
  selectedAccount: SelectedAccount | null;
  entries: LedgerEntry[];
  colPrefs: ColPrefs;
  headerStyleFor: (key: keyof ColPrefs['widths']) => { width: number; minWidth: number };
  onStartColResize: (key: keyof ColPrefs['widths']) => (e: React.MouseEvent) => void;
  onOpenVoucher: (journalId: number) => void;
}

const ROW_HEIGHT = 40;
const OVERSCAN = 12;

export const LedgerTable: React.FC<LedgerTableProps> = ({
  loading,
  selectedAccount,
  entries,
  colPrefs,
  headerStyleFor,
  onStartColResize,
  onOpenVoucher,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(600);

  // Measure scroll container height
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const update = () => setViewportHeight(el.clientHeight || 600);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [selectedAccount?.id, loading]);

  // Reset scroll to top when switching accounts or reloading entries
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 0;
      setScrollTop(0);
    }
  }, [selectedAccount?.id, entries]);

  const onScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    setScrollTop(e.currentTarget.scrollTop);
  }, []);

  const colSpan =
    4 +
    (colPrefs.showForeign ? 3 : 0) +
    (colPrefs.showDebit ? 1 : 0) +
    (colPrefs.showCredit ? 1 : 0) +
    (colPrefs.showBalance ? 1 : 0);

  if (loading) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 text-slate-400 text-xs">
        <div className="animate-spin h-7 w-7 border-2 border-slate-800 border-t-transparent rounded-full" />
        <span>Loading ledger entries…</span>
      </div>
    );
  }

  if (selectedAccount === null) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-slate-400 text-sm gap-2">
        <FileText className="w-10 h-10 text-slate-300" />
        <span>Select an account from the Chart of Accounts to view its ledger</span>
      </div>
    );
  }

  // Virtual window calculation
  const totalRows = entries.length;
  const startIndex = Math.max(
    0,
    Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN
  );
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const endIndex = Math.min(totalRows, startIndex + visibleCount);
  const visibleEntries = entries.slice(startIndex, endIndex);

  const topSpacer = startIndex * ROW_HEIGHT;
  const bottomSpacer = Math.max(0, (totalRows - endIndex) * ROW_HEIGHT);

  return (
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className="h-full w-full overflow-auto scrollbar-thin scrollbar-thumb-slate-300 hover:scrollbar-thumb-slate-400 bg-white"
    >
      <table className="w-full border-separate border-spacing-0 min-w-max tabular-nums">
        <thead className="sticky top-0 z-20 bg-slate-100/95 backdrop-blur-sm shadow-[0_1px_0_0_#e2e8f0]">
          <tr className="text-[11px] uppercase tracking-wider text-slate-500">
            <th className="px-3 py-2.5 text-left font-semibold w-[96px]">Date</th>
            <th className="px-3 py-2.5 text-left font-semibold min-w-[200px]">Particulars</th>
            <th className="px-3 py-2.5 text-left font-semibold w-[125px]">Voucher Type</th>
            <th className="px-3 py-2.5 text-left font-semibold w-[130px]">Voucher No</th>

            {colPrefs.showForeign && (
              <>
                <th
                  className="px-3 py-2.5 text-right font-semibold select-none relative"
                  style={headerStyleFor('foreignAmount')}
                >
                  Foreign Amt
                  <span
                    className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                    onMouseDown={onStartColResize('foreignAmount')}
                  />
                </th>
                <th
                  className="px-3 py-2.5 text-center font-semibold select-none relative"
                  style={headerStyleFor('foreignCurrency')}
                >
                  FC
                  <span
                    className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                    onMouseDown={onStartColResize('foreignCurrency')}
                  />
                </th>
                <th
                  className="px-3 py-2.5 text-right font-semibold select-none relative"
                  style={headerStyleFor('exchangeRate')}
                >
                  Rate
                  <span
                    className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                    onMouseDown={onStartColResize('exchangeRate')}
                  />
                </th>
              </>
            )}

            {colPrefs.showDebit && (
              <th
                className="px-3 py-2.5 text-right font-semibold select-none relative"
                style={headerStyleFor('debit')}
              >
                Debit
                <span
                  className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                  onMouseDown={onStartColResize('debit')}
                />
              </th>
            )}

            {colPrefs.showCredit && (
              <th
                className="px-3 py-2.5 text-right font-semibold select-none relative"
                style={headerStyleFor('credit')}
              >
                Credit
                <span
                  className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                  onMouseDown={onStartColResize('credit')}
                />
              </th>
            )}

            {colPrefs.showBalance && (
              <th
                className="px-3 py-2.5 text-right font-semibold select-none relative"
                style={headerStyleFor('balance')}
              >
                Balance
                <span
                  className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                  onMouseDown={onStartColResize('balance')}
                />
              </th>
            )}
          </tr>
        </thead>

        <tbody>
          {totalRows === 0 ? (
            <tr>
              <td colSpan={colSpan} className="px-3 py-14 text-center text-slate-500 text-sm">
                No transactions match the current filters
              </td>
            </tr>
          ) : (
            <>
              {topSpacer > 0 && (
                <tr aria-hidden="true">
                  <td colSpan={colSpan} style={{ height: topSpacer, padding: 0, border: 0 }} />
                </tr>
              )}

              {visibleEntries.map((entry, idx) => (
                <LedgerRow
                  key={`${entry.journal_id ?? 'row'}-${entry.voucher_no ?? ''}-${startIndex + idx}`}
                  entry={entry}
                  currencyCode={selectedAccount.currency}
                  colPrefs={colPrefs}
                  onOpenVoucher={onOpenVoucher}
                />
              ))}

              {bottomSpacer > 0 && (
                <tr aria-hidden="true">
                  <td colSpan={colSpan} style={{ height: bottomSpacer, padding: 0, border: 0 }} />
                </tr>
              )}
            </>
          )}
        </tbody>
      </table>
    </div>
  );
};
