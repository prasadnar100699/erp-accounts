// frontend/src/features/general-ledger/components/LedgerTable/LedgerTable.tsx
import React from 'react';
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
  paddingBottom: number;
}

export const LedgerTable: React.FC<LedgerTableProps> = ({
  loading,
  selectedAccount,
  entries,
  colPrefs,
  headerStyleFor,
  onStartColResize,
  onOpenVoucher,
  paddingBottom,
}) => {
  const colSpan =
    4 +
    (colPrefs.showForeign ? 3 : 0) +
    (colPrefs.showDebit ? 1 : 0) +
    (colPrefs.showCredit ? 1 : 0) +
    (colPrefs.showBalance ? 1 : 0);

  if (loading) {
    return (
      <div className="h-full flex items-center justify-center">
        <div className="animate-spin h-8 w-8 border-2 border-blue-500 border-t-transparent rounded-full" />
      </div>
    );
  }

  if (selectedAccount === null) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-slate-400 text-sm gap-2">
        <FileText className="w-10 h-10 text-slate-300" />
        Select an account to view its ledger
      </div>
    );
  }

  return (
    <table className="w-full border-separate border-spacing-0 min-w-max" style={{ marginBottom: paddingBottom }}>
      <thead className="sticky top-0 z-30 bg-slate-100 shadow-sm">
        <tr className="text-[11px] uppercase tracking-wider text-slate-500">
          <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">Date</th>
          <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">Particulars</th>
          <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">Voucher Type</th>
          <th className="px-3 py-2 text-left font-semibold border-b border-slate-200">Voucher No</th>
          {colPrefs.showForeign && (
            <>
              <th
                className="px-3 py-2 text-right font-semibold border-b border-slate-200 select-none relative"
                style={headerStyleFor('foreignAmount')}
              >
                Foreign Amt
                <span
                  className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                  onMouseDown={onStartColResize('foreignAmount')}
                />
              </th>
              <th
                className="px-3 py-2 text-center font-semibold border-b border-slate-200 select-none relative"
                style={headerStyleFor('foreignCurrency')}
              >
                FC
                <span
                  className="absolute right-0 top-0 h-full w-1 cursor-col-resize hover:bg-blue-400"
                  onMouseDown={onStartColResize('foreignCurrency')}
                />
              </th>
              <th
                className="px-3 py-2 text-right font-semibold border-b border-slate-200 select-none relative"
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
              className="px-3 py-2 text-right font-semibold border-b border-slate-200 select-none relative"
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
              className="px-3 py-2 text-right font-semibold border-b border-slate-200 select-none relative"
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
              className="px-3 py-2 text-right font-semibold border-b border-slate-200 select-none relative"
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
        {entries.length === 0 ? (
          <tr>
            <td colSpan={colSpan} className="px-3 py-12 text-center text-slate-500 text-sm">
              No transactions match the current filters
            </td>
          </tr>
        ) : (
          entries.map((entry) => (
            <LedgerRow
              key={`${entry.journal_id}-${entry.voucher_no}`}
              entry={entry}
              currencyCode={selectedAccount.currency}
              colPrefs={colPrefs}
              onOpenVoucher={onOpenVoucher}
            />
          ))
        )}
      </tbody>
    </table>
  );
};
