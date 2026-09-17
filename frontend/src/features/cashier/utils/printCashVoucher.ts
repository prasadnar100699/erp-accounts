// src/features/cashier/utils/printCashVoucher.ts
import dayjs from 'dayjs';
import type { CashPaymentVoucher } from '../types/cashPayroll.types';

const MONTH_NAMES = [
  '', 'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const currency = (v?: number) =>
  (v ?? 0).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 0 });

function numberToWords(n: number): string {
  if (!n || n === 0) return 'ZERO';
  const ones = [
    '', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE',
    'TEN', 'ELEVEN', 'TWELVE', 'THIRTEEN', 'FOURTEEN', 'FIFTEEN', 'SIXTEEN',
    'SEVENTEEN', 'EIGHTEEN', 'NINETEEN',
  ];
  const tens = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY'];

  const toWords = (num: number): string => {
    if (num < 20) return ones[num];
    if (num < 100) return tens[Math.floor(num / 10)] + (num % 10 ? ' ' + ones[num % 10] : '');
    if (num < 1000) return ones[Math.floor(num / 100)] + ' HUNDRED' + (num % 100 ? ' ' + toWords(num % 100) : '');
    if (num < 1000000) {
      return toWords(Math.floor(num / 1000)) + ' THOUSAND' + (num % 1000 ? ' ' + toWords(num % 1000) : '');
    }
    return toWords(Math.floor(num / 1000000)) + ' MILLION' + (num % 1000000 ? ' ' + toWords(num % 1000000) : '');
  };

  return toWords(Math.floor(n)) + ' BIF ONLY';
}

export function openCashVoucherPrint(voucher: CashPaymentVoucher) {
  const period = voucher.salaryMonth
    ? `${MONTH_NAMES[voucher.salaryMonth]} ${voucher.salaryYear}`
    : '—';

  const voucherNo = voucher.voucherNumber || String(voucher.journalEntryId || '—');
  const paymentDate = voucher.paymentDate
    ? dayjs(voucher.paymentDate).format('DD/MM/YYYY')
    : dayjs().format('DD/MM/YYYY');
  const amountWords = numberToWords(Number(voucher.amount || 0));

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>Cash Payment Voucher - ${voucherNo}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: Arial, sans-serif;
      background: #fff;
      color: #111;
      padding: 12mm;
    }
    @page { size: A4; margin: 8mm; }
    .title {
      text-align: center;
      font-size: 18px;
      font-weight: 700;
      letter-spacing: 1px;
      text-transform: uppercase;
      margin-bottom: 8px;
    }
    .box {
      border: 1.5px solid #222;
      padding: 10px 14px 12px;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      margin-bottom: 8px;
    }
    .logo-wrap {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .logo {
      width: 52px;
      height: 52px;
      border-radius: 50%;
      border: 2px solid #1677ff;
      display: flex;
      align-items: center;
      justify-content: center;
      font-weight: 800;
      font-size: 11px;
      color: #1677ff;
      text-align: center;
      line-height: 1.1;
    }
    .company-name { font-size: 20px; font-weight: 800; letter-spacing: 0.5px; }
    .iso { font-size: 10px; color: #555; }
    .products {
      text-align: right;
      font-size: 10px;
      line-height: 1.45;
      max-width: 260px;
    }
    .address {
      font-size: 9px;
      color: #555;
      margin-bottom: 10px;
      border-bottom: 1px solid #ccc;
      padding-bottom: 6px;
    }
    .meta {
      display: flex;
      justify-content: space-between;
      margin-bottom: 4px;
      font-size: 13px;
    }
    .label {
      font-weight: 600;
      font-size: 12px;
      min-width: 140px;
      display: inline-block;
    }
    .row {
      border-bottom: 1px solid #333;
      padding: 8px 4px;
      display: flex;
      align-items: baseline;
      font-size: 13px;
      min-height: 36px;
    }
    .row:last-child { border-bottom: none; }
    .amount { font-size: 15px; font-weight: 700; }
    .sign-box {
      border: 1.5px solid #222;
      border-top: none;
      padding: 16px 14px 20px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      min-height: 110px;
    }
    .sign {
      text-align: center;
      width: 22%;
    }
    .sign.receiver { width: 28%; }
    .sign-line {
      border-top: 1px solid #333;
      padding-top: 4px;
      margin-top: 48px;
      font-size: 11px;
    }
    .sign-name { font-size: 11px; margin-top: 2px; }
    .footer {
      margin-top: 10px;
      font-size: 9px;
      color: #555;
      display: flex;
      justify-content: space-between;
      align-items: center;
    }
  </style>
</head>
<body>
  <div class="title">CASH PAYMENT VOUCHER</div>

  <div class="box">
    <div class="header">
      <div class="logo-wrap">
        <div class="logo">ALCHEM</div>
        <div>
          <div class="company-name">ALCHEM</div>
          <div class="iso">An ISO 9001 2015 Certified Company</div>
        </div>
      </div>
      <div class="products">
        <div>• Produits pharmaceutiques à usage humain</div>
        <div>• Produits pharmaceutiques à usage vétérinaire</div>
        <div>• Equipements médicaux et diagnostiques</div>
        <div>• Produits pour l'agriculture</div>
        <div>• Produits chimiques et produits de piscine</div>
      </div>
    </div>

    <div class="address">
      13, Rue de la Victoire • B.P. 2491 Bujumbura Burundi • Tel: 22 22 26 22 / 22 24 98 84 • Mob: 75 741 915 • Fax: 22 22 29 55
    </div>

    <div class="meta">
      <div><span class="label">VOUCHER NO:</span> <strong>${voucherNo}</strong></div>
      <div><span class="label">DATE:</span> <strong>${paymentDate}</strong></div>
    </div>

    <div class="row">
      <span class="label">NATURE DE LA EXPENSE / LEDGER:</span>
      <span>Salary Payment – Cash</span>
    </div>
    <div class="row">
      <span class="label">MONTANT / AMOUNT:</span>
      <span class="amount">BIF ${currency(voucher.amount)}</span>
    </div>
    <div class="row">
      <span class="label">NOUS DISONS / IN WORDS:</span>
      <span style="font-weight:600">${amountWords}</span>
    </div>
    <div class="row">
      <span class="label">BENEFICIAIRE / TO PAY:</span>
      <span><strong>${voucher.employeeName || '—'}</strong>${voucher.employeeCode ? ` (${voucher.employeeCode})` : ''}</span>
    </div>
    <div class="row">
      <span class="label">MOTIF / NARRATION:</span>
      <span>Being cash paid towards salary for the period of ${period}</span>
    </div>
    <div class="row">
      <span class="label">NATURE DE LA DEPENSE:</span>
      <span>Staff Salary – Cash Disbursement</span>
    </div>
    <div class="row">
      <span class="label">DATE OF PAYMENT:</span>
      <span>${paymentDate}</span>
    </div>
  </div>

  <div class="sign-box">
    <div class="sign">
      <div class="sign-line">PREPARED BY</div>
      <div class="sign-name">${voucher.cashierName || '—'}</div>
    </div>
    <div class="sign">
      <div class="sign-line">VERIFIED BY</div>
    </div>
    <div class="sign">
      <div class="sign-line">APPROVED BY</div>
    </div>
    <div class="sign receiver">
      <div class="sign-line">RECEIVER'S SIGNATURE</div>
      <div class="sign-name">${voucher.employeeName || '—'}</div>
    </div>
  </div>

  <div class="footer">
    <div>
      <div>BCB A/C N°: 131120-00100062846-02</div>
      <div>IBB A/C N°: 701-0099301-93</div>
    </div>
    <div style="text-align:center">
      <div>BANCOBU A/C N°: 301-00196020101-45</div>
      <div>BSF A/C N°: 800/001/50/25074/1/92</div>
    </div>
    <div style="text-align:right">
      <div>info@alchemburundi.com</div>
      <div>www.alchemburundi.com</div>
    </div>
  </div>

  <script>
    window.onload = function() {
      window.print();
      // Optional: close the tab after print dialog is dismissed
      // window.onafterprint = function() { window.close(); };
    };
  </script>
</body>
</html>
  `;

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    alert('Please allow pop-ups to print the voucher');
    return;
  }
  printWindow.document.open();
  printWindow.document.write(html);
  printWindow.document.close();
}