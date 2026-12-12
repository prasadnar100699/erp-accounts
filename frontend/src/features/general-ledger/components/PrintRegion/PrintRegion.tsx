// frontend/src/features/general-ledger/components/PrintRegion/PrintRegion.tsx
import React, { useEffect, useState } from 'react';
import api from '@/lib/api';
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import type { ColPrefs, LedgerEntry, SelectedAccount } from '../../types';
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
}

export const PrintRegion: React.FC<PrintRegionProps> = ({
  selectedAccount,
  periodLabel,
  entries,
  colPrefs,
  openingBalance,
  totals,
}) => {
  const [company, setCompany] = useState<CompanyProfile | null>(null);

  useEffect(() => {
    let active = true;
    api.get('/company/profile')
      .then(({ data }) => { if (active) setCompany(data ?? null); })
      .catch((error) => console.error('Failed to load company profile for General Ledger print', error));
    return () => { active = false; };
  }, []);

  const bif = (value: number | string | undefined) =>
    formatCurrency(Number(value) || 0, { currencyCode: 'BIF' });

  if (!selectedAccount) {
    return <div id="gl-print-region" style={{ display: 'none' }} aria-hidden="true" />;
  }

  return (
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
        <h2>{selectedAccount.name}</h2>
        <div>Ledger Code: {selectedAccount.code}</div>
        <div>Print Period: {periodLabel}</div>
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
                      ? formatCurrency(entry.debit, { currencyCode: 'BIF' })
                      : '—'}
                  </td>
                )}
                {colPrefs.showCredit && (
                  <td className="text-right">
                    {Number(entry.credit) > 0
                      ? formatCurrency(entry.credit, { currencyCode: 'BIF' })
                      : '—'}
                  </td>
                )}
                {colPrefs.showBalance && (
                  <td className={`text-right ${isNeg ? 'text-red' : 'text-green'}`}>
                    {formatCurrency(entry.balance, { currencyCode: 'BIF' })}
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
          <span><b>Print Period:</b> {periodLabel}</span>
          <span><b>Currency:</b> BIF</span>
        </div>
        <table className="gl-print-summary-table">
          <tbody>
            <tr><th>Opening Balance</th><td>{bif(openingBalance)}</td></tr>
            <tr><th>Total Debit</th><td>{bif(totals.totalDebit)}</td></tr>
            <tr><th>Total Credit</th><td>{bif(totals.totalCredit)}</td></tr>
            <tr><th>Balance (Debit − Credit)</th><td>{bif(totals.totalDebit - totals.totalCredit)}</td></tr>
            <tr className="closing"><th>Closing Balance</th><td>{bif(totals.closing)}</td></tr>
          </tbody>
        </table>
        <div className="gl-print-summary-note">All amounts are presented in Burundian Franc (BIF).</div>
      </section>
    </div>
  );
};
