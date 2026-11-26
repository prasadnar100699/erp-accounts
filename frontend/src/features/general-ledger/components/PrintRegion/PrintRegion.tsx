// frontend/src/features/general-ledger/components/PrintRegion/PrintRegion.tsx
import React from 'react';
import type { ColPrefs, LedgerEntry, SelectedAccount } from '../../types';
import { formatCurrency, getCurrencySymbol } from '@/lib/currencyFormatting';

interface PrintRegionProps {
  selectedAccount: SelectedAccount | null;
  periodLabel: string;
  entries: LedgerEntry[];
  colPrefs: ColPrefs;
  openingBalance: number;
  totals: { totalDebit: number; totalCredit: number; closing: number };
}

export const PrintRegion: React.FC<PrintRegionProps> = ({
  selectedAccount,
  periodLabel,
  entries,
  colPrefs,
  openingBalance,
  totals,
}) => {
  if (!selectedAccount) {
    return <div id="gl-print-region" style={{ display: 'none' }} aria-hidden="true" />;
  }

  return (
    <div id="gl-print-region" style={{ display: 'none' }} aria-hidden="true">
      <div className="print-header">
        <div className="print-header-left">
          <h1>
            {selectedAccount.code} — {selectedAccount.name}
          </h1>
          <p>
            {selectedAccount.account_type}
            {selectedAccount.currency ? ` · ${selectedAccount.currency}` : ''}
            {' · '}Period: {periodLabel}
          </p>
        </div>
        <div className="print-header-right">
          <div>General Ledger</div>
          <div>
            Printed:{' '}
            {new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
          </div>
        </div>
      </div>

      <table className="print-table">
        <thead>
          <tr>
            <th>Date</th>
            <th>Particulars</th>
            <th>Voucher Type</th>
            <th>Voucher No</th>
            {colPrefs.showForeign && (
              <>
                <th className="text-right">Foreign Amt</th>
                <th>FC</th>
                <th className="text-right">Rate</th>
              </>
            )}
            {colPrefs.showDebit && <th className="text-right">Debit</th>}
            {colPrefs.showCredit && <th className="text-right">Credit</th>}
            {colPrefs.showBalance && <th className="text-right">Balance</th>}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry, i) => {
            const isNeg = entry.balance !== undefined && Number(entry.balance) < 0;
            return (
              <tr key={i}>
                <td>
                  {entry.posting_date
                    ? new Date(entry.posting_date).toLocaleDateString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                      })
                    : '-'}
                </td>
                <td>
                  {entry.particulars || '-'}
                  {entry.narration && <span className="narration">{entry.narration}</span>}
                </td>
                <td>{entry.voucher_type || '-'}</td>
                <td className="text-blue">{entry.voucher_no || '-'}</td>
                {colPrefs.showForeign && (
                  <>
                    <td className="text-right">
                      {entry.foreign_amount != null
                        ? formatCurrency(entry.foreign_amount, {
                            currencyCode: entry.foreign_currency,
                            includeSymbol: false,
                          })
                        : '—'}
                    </td>
                    <td>{entry.foreign_currency ? getCurrencySymbol(entry.foreign_currency) || '—' : '—'}</td>
                    <td className="text-right">
                      {entry.exchange_rate != null && entry.foreign_currency
                        ? Number(entry.exchange_rate).toLocaleString('en-IN', { maximumFractionDigits: 6 })
                        : '—'}
                    </td>
                  </>
                )}
                {colPrefs.showDebit && (
                  <td className="text-right">
                    {Number(entry.debit) > 0
                      ? formatCurrency(entry.debit, { currencyCode: selectedAccount.currency })
                      : '—'}
                  </td>
                )}
                {colPrefs.showCredit && (
                  <td className="text-right">
                    {Number(entry.credit) > 0
                      ? formatCurrency(entry.credit, { currencyCode: selectedAccount.currency })
                      : '—'}
                  </td>
                )}
                {colPrefs.showBalance && (
                  <td className={`text-right ${isNeg ? 'text-red' : 'text-green'}`}>
                    {formatCurrency(entry.balance, { currencyCode: selectedAccount.currency })}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="print-footer">
        <span className="pf-label">Period Summary</span>
        <div style={{ display: 'flex', gap: '32px' }}>
          <div className="pf-cell">
            <div className="pf-label">Opening</div>
            <div className="pf-value">
              {formatCurrency(openingBalance, { currencyCode: selectedAccount.currency })}
            </div>
          </div>
          {colPrefs.showDebit && (
            <div className="pf-cell">
              <div className="pf-label">Debit</div>
              <div className="pf-value">
                {formatCurrency(totals.totalDebit, { currencyCode: selectedAccount.currency })}
              </div>
            </div>
          )}
          {colPrefs.showCredit && (
            <div className="pf-cell">
              <div className="pf-label">Credit</div>
              <div className="pf-value">
                {formatCurrency(totals.totalCredit, { currencyCode: selectedAccount.currency })}
              </div>
            </div>
          )}
          {colPrefs.showBalance && (
            <div className="pf-cell">
              <div className="pf-label">Closing</div>
              <div className={`pf-value ${totals.closing < 0 ? 'red' : 'green'}`}>
                {formatCurrency(totals.closing, { currencyCode: selectedAccount.currency })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
