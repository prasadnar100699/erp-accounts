import { useCallback } from 'react';
import { message } from 'antd';
import type { EmployeeExpenseKind } from '../types/employeeExpense.types';
import {
  fetchEmployeePaymentPdf,
  getPaymentIdForEmployeeExpense,
} from '../api/employeeExpenseApi';
import { downloadBlob } from '@/features/payables/purchase-expense/utils/download';

export function useEmployeePaymentActions() {
  const downloadVoucher = useCallback(
    async (
      kind: EmployeeExpenseKind,
      rec: { id: number; paymentId?: number | null },
      label: string,
    ) => {
      try {
        const paymentId =
          rec.paymentId != null && rec.paymentId > 0
            ? rec.paymentId
            : await getPaymentIdForEmployeeExpense(kind, rec.id);
        if (!paymentId) {
          message.error('Payment not found');
          return;
        }
        downloadBlob(await fetchEmployeePaymentPdf(paymentId), `EMP_Payment_${label}.pdf`);
        message.success('Voucher downloaded');
      } catch (err: any) {
        const msg = err?.response?.data?.message || 'Failed to download voucher';
        message.error(typeof msg === 'string' ? msg : JSON.stringify(msg));
      }
    },
    [],
  );
  return { downloadVoucher };
}