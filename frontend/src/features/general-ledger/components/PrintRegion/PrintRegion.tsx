// frontend/src/features/general-ledger/components/PrintRegion/PrintRegion.tsx
import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import api from '@/lib/api';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import type { ColPrefs, FilterState, LedgerEntry, SelectedAccount } from '../../types';
import { formatCurrency, getCurrencySymbol } from '@/lib/currencyFormatting';

interface CompanyProfile {
  company_name?: string;
  contact_no?: string;
  email?: string;
  reg_no?: string;
  nif_no?: string;
  company_logo?: string;
}

interface PrintRegionProps {
  selectedAccount: SelectedAccount | null;
  periodLabel: string;
  entries: LedgerEntry[];
  colPrefs: ColPrefs;
  openingBalance: number;
  totals: { totalDebit: number; totalCredit: number; closing: number };
  openingBalanceType: 'DR' | 'CR';
  closingBalanceType: 'DR' | 'CR';
  filters: FilterState;
  totalCount: number;
}

export const PrintRegion: React.FC<PrintRegionProps> = ({
  selectedAccount,
  periodLabel,
  entries,
  colPrefs,
  openingBalance,
  totals,
  openingBalanceType,
  closingBalanceType,
  filters,
  totalCount,
}) => {
  const [company, setCompany] = useState<CompanyProfile | null>(null);

  useEffect(() => {
    let active = true;
    api.get('/company/profile')
      .then(({ data }) => { if (active) setCompany(data ?? null); })
      .catch((error) => console.error('Failed to load company profile for General Ledger print', error));
    return () => { active = false; };
  }, []);

  const currencyCode = selectedAccount?.currency || 'INR';
  const money = (value: number | string | undefined) =>
    formatCurrency(Number(value) || 0, { currencyCode });
  const appliedPeriodLabel = filters.from && filters.to
    ? `${dayjs(filters.from).format('DD/MM/YYYY')} – ${dayjs(filters.to).format('DD/MM/YYYY')}`
    : filters.period === 'last_30'
      ? 'Last 30 Days'
      : filters.period === 'last_quarter'
        ? 'Last 90 Days'
        : periodLabel;
  const filterSummary = [
    filters.from || filters.to ? `Date: ${filters.from || 'Beginning'} to ${filters.to || 'Present'}` : '',
    filters.voucherTypes.length ? `Voucher Types: ${filters.voucherTypes.join(', ')}` : '',
    filters.search ? `Search: ${filters.search}` : '',
    filters.narration ? `Narration: ${filters.narration}` : '',
    filters.invoice ? `Invoice / Reference: ${filters.invoice}` : '',
    filters.minAmount != null || filters.maxAmount != null ? `Amount: ${filters.minAmount ?? '—'} to ${filters.maxAmount ?? '—'}` : '',
    filters.currency ? `Currency: ${filters.currency}` : '',
    filters.foreignOnly ? 'Foreign Currency Only' : '',
    filters.entrySide !== 'ALL' ? `Entry Side: ${filters.entrySide}` : '',
    filters.voucherNoFrom || filters.voucherNoTo ? `Voucher No: ${filters.voucherNoFrom || '—'} to ${filters.voucherNoTo || '—'}` : '',
    filters.excludeZero ? 'Zero-value entries excluded' : '',
    filters.sortOrder === 'DESC' ? 'Sort: Newest First' : '',
  ].filter(Boolean);

  if (!selectedAccount) {
    return null;
  }

  return createPortal(
    <div id="gl-print-region" style={{ display: 'none' }} aria-hidden="true">
      <div className="gl-print-company-header">
        <div className="gl-print-logo">
          {company?.company_logo ? <img src={company.company_logo} alt="Company logo" /> : null}
        </div>
        <div className="gl-print-company-details">
          <h1>{company?.company_name || 'Company'}</h1>
          <div>{[company?.contact_no, company?.email].filter(Boolean).join(' | ')}</div>
          <div>{[company?.reg_no ? `Registration No: ${company.reg_no}` : '', company?.nif_no ? `NIF: ${company.nif_no}` : ''].filter(Boolean).join(' | ')}</div>
        </div>
        <div className="gl-print-document-meta">
          <strong>GENERAL LEDGER</strong>
          <span>Printed: {dayjs(todayYmd()).format('DD/MM/YYYY')}</span>
        </div>
      </div>
      <div className="gl-print-ledger-heading">
        <h2>GENERAL LEDGER</h2>
        <div><strong>{selectedAccount.code}</strong> — {selectedAccount.name}</div>
        <div>Period: {appliedPeriodLabel} &nbsp; | &nbsp; Currency: {currencyCode} &nbsp; | &nbsp; Transactions: {totalCount}</div>
        {filterSummary.length > 0 && <div className="gl-print-filter-summary"><strong>Applied Filters:</strong> {filterSummary.join('  •  ')}</div>}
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
          <tr className="gl-print-opening-row"><td colSpan={4 + (colPrefs.showForeign ? 3 : 0)}>Opening Balance</td>{colPrefs.showDebit && <td className="text-right">{openingBalanceType === 'DR' ? money(openingBalance) : '—'}</td>}{colPrefs.showCredit && <td className="text-right">{openingBalanceType === 'CR' ? money(openingBalance) : '—'}</td>}{colPrefs.showBalance && <td className="text-right">{money(openingBalance)} {openingBalanceType}</td>}</tr>
          {entries.filter((entry) => entry.reference_type !== 'OPENING_BALANCE').map((entry, i) => {
            const isNeg = entry.balance !== undefined && Number(entry.balance) < 0;
            return (
              <tr key={i}>
                <td>
                  {entry.posting_date ? dayjs(entry.posting_date).format('DD/MM/YYYY') : '-'}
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
                      ? formatCurrency(entry.debit, { currencyCode })
                      : '—'}
                  </td>
                )}
                {colPrefs.showCredit && (
                  <td className="text-right">
                    {Number(entry.credit) > 0
                      ? formatCurrency(entry.credit, { currencyCode })
                      : '—'}
                  </td>
                )}
                {colPrefs.showBalance && (
                  <td className="text-right">
                    {formatCurrency(entry.balance, { currencyCode })} {entry.balance_type || ''}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>

      <section className="gl-print-summary-page">
        <h2>General Ledger – Period Summary</h2>
        <div className="gl-print-summary-meta">
          <span><b>Ledger:</b> {selectedAccount.name}</span>
          <span><b>Ledger Code:</b> {selectedAccount.code}</span>
          <span><b>Print Period:</b> {appliedPeriodLabel}</span>
          <span><b>Currency:</b> {currencyCode}</span>
        </div>
        <table className="gl-print-summary-table">
          <tbody>
            <tr><th>Opening Balance</th><td>{money(openingBalance)} {openingBalanceType}</td></tr>
            <tr><th>Total Debit</th><td>{money(totals.totalDebit)}</td></tr>
            <tr><th>Total Credit</th><td>{money(totals.totalCredit)}</td></tr>
            <tr><th>Period Movement (Debit − Credit)</th><td>{money(totals.totalDebit - totals.totalCredit)}</td></tr>
            <tr className="closing"><th>Closing Balance</th><td>{money(Math.abs(totals.closing))} {closingBalanceType}</td></tr>
          </tbody>
        </table>
        <div className="gl-print-summary-note">This report includes {totalCount} filtered transaction(s). Generated from the General Ledger.</div>
      </section>
    </div>,
    document.body,
  );
};
