// frontend/src/features/general-ledger/utils/exportExcel.ts
import dayjs from 'dayjs';
import { todayYmd } from '@/lib/dateFormat';
import type { LedgerEntry, SelectedAccount } from '../types';
import { formatCurrency, getCurrencySymbol } from '@/lib/currencyFormatting';

export function exportLedgerToExcel(
  account: SelectedAccount,
  openingBalance: number,
  rows: LedgerEntry[],
  totals: { totalDebit: number; totalCredit: number; closing: number },
) {
  const esc = (v: unknown) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  const fmt = (n: number, currencyCode?: string | null, includeSymbol = true) =>
    n ? formatCurrency(n, { currencyCode, includeSymbol }) : '';

  const headerCells = [
    'Date',
    'Particulars',
    'Voucher Type',
    'Voucher No',
    'Foreign Amt',
    'FC',
    'Rate',
    'Debit',
    'Credit',
    'Balance',
  ]
    .map((h) => `<th style="background:#1e293b;color:#fff;padding:6px;">${h}</th>`)
    .join('');

  const bodyRows = rows
    .map(
      (e) => `<tr>
        <td>${e.posting_date ? dayjs(e.posting_date).format('DD/MM/YYYY') : ''}</td>
        <td>${esc(e.particulars)}</td>
        <td>${esc(e.voucher_type)}</td>
        <td>${esc(e.voucher_no)}</td>
        <td style="mso-number-format:'0.00'">${e.foreign_amount != null ? fmt(Number(e.foreign_amount), e.foreign_currency, false) : ''}</td>
        <td>${esc(e.foreign_currency ? getCurrencySymbol(e.foreign_currency) : '')}</td>
        <td>${e.exchange_rate != null && e.foreign_currency ? e.exchange_rate : ''}</td>
        <td style="mso-number-format:'0.00'">${fmt(e.debit, account.currency)}</td>
        <td style="mso-number-format:'0.00'">${fmt(e.credit, account.currency)}</td>
        <td style="mso-number-format:'0.00'">${fmt(e.balance ?? 0, account.currency)}</td>
      </tr>`,
    )
    .join('');

  const summaryRow = `<tr style="background:#1e293b;color:#fff;font-weight:bold;">
    <td colspan="7">Period Summary</td>
    <td>${fmt(totals.totalDebit, account.currency)}</td>
    <td>${fmt(totals.totalCredit, account.currency)}</td>
    <td>${fmt(totals.closing, account.currency)}</td>
  </tr>`;

  const html = `
    <html><head><meta charset="UTF-8"></head><body>
    <h3>${esc(account.code)} — ${esc(account.name)} (General Ledger)</h3>
    <p>Opening Balance: ${fmt(openingBalance)}</p>
    <table border="1" cellspacing="0" cellpadding="4">
      <thead><tr>${headerCells}</tr></thead>
      <tbody>${bodyRows}${summaryRow}</tbody>
    </table>
    </body></html>`;

  const blob = new Blob([html], { type: 'application/vnd.ms-excel' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `GL_${account.code}_${todayYmd().replace(/-/g, '')}_${dayjs().format('HHmm')}.xls`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
