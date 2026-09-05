// frontend/src/features/general-ledger/utils/exportExcel.ts
import dayjs from 'dayjs';
import type { LedgerEntry, SelectedAccount } from '../types';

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
  const fmt = (n: number) =>
    n ? Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2 }) : '';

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
        <td>${e.posting_date ? new Date(e.posting_date).toLocaleDateString('en-IN') : ''}</td>
        <td>${esc(e.particulars)}</td>
        <td>${esc(e.voucher_type)}</td>
        <td>${esc(e.voucher_no)}</td>
        <td style="mso-number-format:'0.00'">${e.foreign_amount != null ? fmt(Number(e.foreign_amount)) : ''}</td>
        <td>${esc(e.foreign_currency)}</td>
        <td>${e.exchange_rate != null && e.foreign_currency ? e.exchange_rate : ''}</td>
        <td style="mso-number-format:'0.00'">${fmt(e.debit)}</td>
        <td style="mso-number-format:'0.00'">${fmt(e.credit)}</td>
        <td style="mso-number-format:'0.00'">${fmt(e.balance ?? 0)}</td>
      </tr>`,
    )
    .join('');

  const summaryRow = `<tr style="background:#1e293b;color:#fff;font-weight:bold;">
    <td colspan="7">Period Summary</td>
    <td>${fmt(totals.totalDebit)}</td>
    <td>${fmt(totals.totalCredit)}</td>
    <td>${fmt(totals.closing)}</td>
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
  a.download = `GL_${account.code}_${dayjs().format('YYYYMMDD_HHmm')}.xls`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
