import { useCallback } from 'react';
import { message } from 'antd';
import type { Dmc } from '../types/dmc.types';
import { fetchDmcVoucherPdf, getPaymentIdForDmc } from '../api/dmcApi';
import { openPdfPrintPreview } from '@/lib/pdfPrintPreview';

/** Row-level actions for the DMC table (voucher download). */
export function useDmcActions() {
  const downloadVoucher = useCallback(async (record: Dmc) => {
    try {
      // Voucher is served keyed off the DMC id; if your backend instead
      // returns it via a payment_id, resolve it first and swap the call.
      await openPdfPrintPreview(async () => {
        await getPaymentIdForDmc(record.dmcId).catch(() => null);
        return fetchDmcVoucherPdf(record.dmcId);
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

  return { downloadVoucher };
}