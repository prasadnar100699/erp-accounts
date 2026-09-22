import { useCallback, useState } from 'react';
import { Modal, message } from 'antd';
import type { PurchaseExpense } from '../types/purchaseExpense.types';
import {
  fetchBankSlipPdf,
  fetchVoucherPdf,
  generateBankSlip,
  getPaymentIdForExpense,
} from '../api/purchaseExpensePaymentApi';
import { downloadBlob } from '../utils/download';

export interface ConfirmPaymentTarget {
  paymentId: number;
  invoiceNumber?: string | null;
}

/** Row-level actions for the Bank / Cheque table (bank slip, voucher, confirm lookup). */
export function usePurchaseExpenseActions(onChanged: () => void) {
  const [slipGeneratingId, setSlipGeneratingId] = useState<number | null>(null);

  const confirmGenerateBankSlip = useCallback(
    (record: PurchaseExpense) => {
      Modal.confirm({
        title: 'Generate Bank Slip?',
        content: `Generate bank slip for ${record.invoiceNumber || record.expenseId}?`,
        okText: 'Generate',
        onOk: async () => {
          try {
            setSlipGeneratingId(record.expenseId);
            const paymentId = await getPaymentIdForExpense(record.expenseId);
            if (!paymentId) {
              message.error('No payment record found. Create payment first.');
              return;
            }
            await generateBankSlip(paymentId);
            message.success('Bank slip generated');
            onChanged();
          } catch (err: any) {
            message.error(err?.response?.data?.message || 'Failed to generate bank slip');
          } finally {
            setSlipGeneratingId(null);
          }
        },
      });
    },
    [onChanged],
  );

  const downloadBankSlip = useCallback(async (record: PurchaseExpense) => {
    try {
      const paymentId = await getPaymentIdForExpense(record.expenseId);
      if (!paymentId) {
        message.error('Payment not found');
        return;
      }
      const blob = await fetchBankSlipPdf(paymentId);
      downloadBlob(blob, `PE_Bank_Slip_${record.invoiceNumber || record.expenseId}.pdf`);
      message.success('Bank Slip downloaded');
    } catch (err: any) {
      message.error(err?.response?.data?.message || 'Download failed');
    }
  }, []);

  const downloadVoucher = useCallback(async (record: PurchaseExpense) => {
    try {
      const paymentId = await getPaymentIdForExpense(record.expenseId);
      if (!paymentId) {
        message.error('Payment not found');
        return;
      }
      const blob = await fetchVoucherPdf(paymentId);
      downloadBlob(blob, `PE_Payment_${record.invoiceNumber || record.expenseId}.pdf`);
      message.success('Voucher downloaded');
    } catch {
      message.error('Failed to download voucher');
    }
  }, []);

  /** Looks up the payment for an expense so the confirmation modal can be opened. */
  const prepareConfirmPayment = useCallback(
    async (record: PurchaseExpense): Promise<ConfirmPaymentTarget | null> => {
      try {
        const paymentId = await getPaymentIdForExpense(record.expenseId);
        if (!paymentId) {
          message.error('Payment record not found');
          return null;
        }
        return { paymentId, invoiceNumber: record.invoiceNumber };
      } catch {
        message.error('Payment record not found');
        return null;
      }
    },
    [],
  );

  return {
    slipGeneratingId,
    confirmGenerateBankSlip,
    downloadBankSlip,
    downloadVoucher,
    prepareConfirmPayment,
  };
}