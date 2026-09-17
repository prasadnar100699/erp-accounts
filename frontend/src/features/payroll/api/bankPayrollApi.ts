// src/features/payroll/api/bankPayrollApi.ts
import api from '@/lib/api';
import type { BankPayrollRow, BankPaymentVoucher } from '../types/bankPayroll.types';

export const bankPayrollApi = {
  getEntries: (params: {
    search?: string;
    status?: string;
    companyKey?: number;
  }) =>
    api.get<BankPayrollRow[]>('/payroll/bank', { params }).then((r) => r.data),

  getPreview: (salaryId: number, companyKey?: number) =>
    api
      .get(`/payroll/bank/${salaryId}/preview`, {
        params: companyKey ? { companyKey } : undefined,
      })
      .then((r) => r.data),

  // IMPORTANT: never send null body
  pay: (
    salaryId: number,
    payload: {
      bankAccountId?: number;
      amount?: number;
      narration?: string;
      date?: string;
      lines?: Array<{
        account_id: number;
        debit: number;
        credit: number;
        line_narration?: string;
      }>;
    } = {},
    companyKey?: number,
  ) =>
    api
      .post<BankPaymentVoucher>(
        `/payroll/bank/${salaryId}/pay`,
        payload, // always an object, never null
        { params: companyKey ? { companyKey } : undefined },
      )
      .then((r) => r.data),
};