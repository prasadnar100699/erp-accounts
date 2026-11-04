import { useCallback } from 'react';
import { message } from 'antd';
import type { EmployeeExpenseKind, EmployeePaymentVoucher } from '../types/employeeExpense.types';
import { getEmployeePaymentVoucher, getPaymentIdForEmployeeExpense } from '../api/employeeExpenseApi';

export function useEmployeePaymentActions() {
  const loadVoucher = useCallback(
    async (
      kind: EmployeeExpenseKind,
      rec: { id: number; paymentId?: number | null },
    ): Promise<EmployeePaymentVoucher | null> => {
      try {
        const paymentId =
          rec.paymentId != null && rec.paymentId > 0
            ? rec.paymentId
            : await getPaymentIdForEmployeeExpense(kind, rec.id);
        if (!paymentId) {
          message.error('Payment not found');
          return null;
        }
        return await getEmployeePaymentVoucher(paymentId);
      } catch (err: any) {
        const msg = err?.response?.data?.message || 'Failed to load payment voucher';
        message.error(typeof msg === 'string' ? msg : JSON.stringify(msg));
        return null;
      }
    },
    [],
  );
  return { loadVoucher };
}