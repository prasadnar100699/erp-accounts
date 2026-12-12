import type { PurchaseExpense } from '../types/purchaseExpense.types';
import { formatCurrency } from '@/lib/currencyFormatting';
import { formatAmount, formatDate } from './formatters';
import { getReimbursementLabel, isForeignCurrency } from './purchaseExpense.utils';
import { downloadBlob } from './download';
import { todayYmd } from '@/lib/dateFormat';

const HEADERS = [
  'Invoice No',
  'Date',
  'Supporting Account',
  'Amount',
  'Currency',
  'FX Rate',
  'Local Value',
  'Payment Method',
  'Reimbursement',
  'Transport',
  'Status',
  'Remarks',
];

export function exportPurchaseExpensesCsv(rows: PurchaseExpense[]): void {
  const body = rows.map((e) => {
    const foreign = isForeignCurrency(e);

    const fxDisplay = !foreign
      ? ''
      : e.fxRateMissing || e.fxRate == null
        ? 'MISSING'
        : `1 ${e.currencyCode} = ${Number(e.fxRate).toFixed(4)} ${e.localCurrency}`;

    const localDisplay =
      foreign && e.amountLocal != null
        ? formatAmount(e.amountLocal, e.localCurrency)
        : '';

    return [
      e.invoiceNumber || e.invoiceOrVoucherNumber || '',
      formatDate(e.date),
      e.supportingAccountName || '',
      formatCurrency(e.amount, {
        currencyCode: e.currencyCode,
        includeSymbol: false,
      }),
      e.currencyCode || '',
      fxDisplay,
      localDisplay,
      e.paymentMethod || '',
      getReimbursementLabel(e),
      e.transportMode || '',
      e.status || e.paymentStatus || '',
      e.remarks || '',
    ];
  });

  const csv = [HEADERS, ...body]
    .map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  downloadBlob(
    new Blob([csv], { type: 'text/csv;charset=utf-8;' }),
    `purchase-expenses-${todayYmd()}.csv`,
  );
}