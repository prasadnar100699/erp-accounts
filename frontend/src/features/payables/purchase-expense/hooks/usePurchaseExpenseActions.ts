import { useCallback, useState } from 'react';
import { Modal, message } from 'antd';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import {
  fetchVoucherPdf,
  getPaymentIdForExpense,
} from '../api/purchaseExpensePaymentApi';
import { openPdfPrintPreview } from '@/lib/pdfPrintPreview';

export interface ConfirmPaymentTarget {
  paymentId: number;
  invoiceNumber?: string | null;
}

async function resolvePaymentId(record: PurchaseExpense): Promise<number | null> {
  if (record.paymentId != null && Number(record.paymentId) > 0) {
    return Number(record.paymentId);
  }
  return getPaymentIdForExpense(record.expenseId);
}

/** Row-level actions for the Bank / Cheque and Cash Allocation tables (voucher, confirm lookup). */
export function usePurchaseExpenseActions(onChanged: () => void) {
  const downloadVoucher = useCallback(async (record: PurchaseExpense) => {
    try {
      await openPdfPrintPreview(async () => {
        const paymentId = await resolvePaymentId(record);
        if (!paymentId) throw new Error('Payment not found');
        return fetchVoucherPdf(paymentId);
      });
      message.success('Voucher print preview opened');
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.response?.data?.detail ||
        'Failed to open voucher print preview';
      message.error(typeof msg === 'string' ? msg : JSON.stringify(msg));
    }
  }, []);

  /** Same as downloadVoucher, but for callers that already know the paymentId
   *  (e.g. Cash Allocation rows) and don't have a full PurchaseExpense object. */
  const downloadVoucherByPaymentId = useCallback(
    async (paymentId: number) => {
      try {
        await openPdfPrintPreview(() => fetchVoucherPdf(paymentId));
        message.success('Voucher print preview opened');
      } catch (err: any) {
        const msg =
          err?.response?.data?.message ||
          err?.response?.data?.detail ||
          'Failed to open voucher print preview';
        message.error(typeof msg === 'string' ? msg : JSON.stringify(msg));
      }
    },
    [],
  );

  return {
    downloadVoucher,
    downloadVoucherByPaymentId,
  };
}