import { useCallback } from 'react';
import { message } from 'antd';
import type { PurchaseExpense } from '@/features/payables/purchase-expense/types/purchaseExpense.types';
import { openPdfPrintPreview } from '@/lib/pdfPrintPreview';
import {
  fetchExonerationVoucherPdf,
  getPaymentIdForExoneration,
} from '../api/exonerationApi';

export function useExonerationActions() {
  const downloadVoucher = useCallback(async (record: PurchaseExpense) => {
    try {
      await openPdfPrintPreview(async () => {
        const exonerationId = Number(
          record.exonerationId ?? Math.abs(Number(record.expenseId)),
        );
        const paymentId =
          record.paymentId && Number(record.paymentId) > 0
            ? Number(record.paymentId)
            : await getPaymentIdForExoneration(exonerationId);

        if (!paymentId) throw new Error('Payment not found');
        return fetchExonerationVoucherPdf(paymentId);
      });
      message.success('Voucher print preview opened');
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.detail ||
        err?.message ||
        'Failed to open voucher print preview';
      message.error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
  }, []);

  return { downloadVoucher };
}
