// frontend/src/features/general-ledger/components/LedgerTable/LedgerRow.tsx
import React from 'react';
import type { ColPrefs, LedgerEntry } from '../../types';
import { formatCurrency, getCurrencySymbol } from '@/lib/currencyFormatting';

interface LedgerRowProps {
  entry: LedgerEntry;
  currencyCode?: string | null;
  colPrefs: ColPrefs;
  onOpenVoucher: (journalId: number) => void;
}

export const LedgerRow: React.FC<LedgerRowProps> = React.memo(
  ({ entry, currencyCode, colPrefs, onOpenVoucher }) => {
    const isNegative = entry.balance !== undefined && Number(entry.balance) < 0;

    return (
      <tr className="odd:bg-white even:bg-slate-50/60 hover:bg-blue-50/60 transition-colors text-[11px] h-8 leading-snug">
        <td className="px-3 py-1 text-slate-600 font-mono whitespace-nowrap">
          {entry.posting_date
            ? new Date(entry.posting_date).toLocaleDateString('en-IN', {
                day: '2-digit',
                month: 'short',
              })
            : '-'}
        </td>
        <td className="px-3 py-1 text-slate-900 max-w-[220px] min-w-[120px]">
          <div className="font-medium truncate">{entry.particulars || '-'}</div>
          {entry.narration && (
            <div className="text-[10px] text-slate-400 italic truncate mt-0.5">
              {entry.narration}
            </div>
          )}
        </td>
        <td className="px-3 py-1 whitespace-nowrap text-slate-700 font-medium">
          {entry.voucher_type || '-'}
        </td>
        <td className="px-3 py-1 text-slate-700 font-mono whitespace-nowrap">
          {entry.voucher_no ? (
            <button
              type="button"
              onClick={() => entry.journal_id && onOpenVoucher(entry.journal_id)}
              className="hover:underline text-blue-700 font-medium"
            >
              {entry.voucher_no}
            </button>
          ) : (
            '-'
          )}
        </td>
        {colPrefs.showForeign && (
          <>
            <td
              style={{ width: colPrefs.widths.foreignAmount, minWidth: colPrefs.widths.foreignAmount }}
              className="px-3 py-1 text-right font-mono whitespace-nowrap text-[11px] text-blue-700"
            >
              {entry.foreign_amount != null
                ? formatCurrency(entry.foreign_amount, {
                    currencyCode: entry.foreign_currency,
                    includeSymbol: false,
                  })
                : '—'}
            </td>
            <td
              style={{ width: colPrefs.widths.foreignCurrency, minWidth: colPrefs.widths.foreignCurrency }}
              className="px-3 py-1 text-center font-mono whitespace-nowrap text-[11px] text-slate-700"
            >
              {entry.foreign_currency ? getCurrencySymbol(entry.foreign_currency) || '—' : '—'}
            </td>
            <td
              style={{ width: colPrefs.widths.exchangeRate, minWidth: colPrefs.widths.exchangeRate }}
              className="px-3 py-1 text-right font-mono whitespace-nowrap text-[11px] text-slate-600"
            >
              {entry.exchange_rate != null && entry.foreign_currency
                ? Number(entry.exchange_rate).toLocaleString('en-IN', { maximumFractionDigits: 6 })
                : '—'}
            </td>
          </>
        )}
        {colPrefs.showDebit && (
          <td
            style={{ width: colPrefs.widths.debit, minWidth: colPrefs.widths.debit }}
            className="px-3 py-1 text-right font-mono whitespace-nowrap text-[11px] text-slate-700"
          >
            {Number(entry.debit) > 0 ? formatCurrency(entry.debit, { currencyCode }) : '—'}
          </td>
        )}
        {colPrefs.showCredit && (
          <td
            style={{ width: colPrefs.widths.credit, minWidth: colPrefs.widths.credit }}
            className="px-3 py-1 text-right font-mono whitespace-nowrap text-[11px] text-slate-700"
          >
            {Number(entry.credit) > 0 ? formatCurrency(entry.credit, { currencyCode }) : '—'}
          </td>
        )}
        {colPrefs.showBalance && (
          <td
            style={{ width: colPrefs.widths.balance, minWidth: colPrefs.widths.balance }}
            className={`px-3 py-1 text-right font-semibold whitespace-nowrap ${
              isNegative ? 'text-red-600' : 'text-emerald-700'
            } text-[11px]`}
          >
            {formatCurrency(entry.balance, { currencyCode })}
          </td>
        )}
      </tr>
    );
  },
);
LedgerRow.displayName = 'LedgerRow';
