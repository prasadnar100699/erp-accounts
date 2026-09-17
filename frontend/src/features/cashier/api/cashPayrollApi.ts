// src/features/cashier/api/cashPayrollApi.ts
import api from '@/lib/api';
import type { CashPayrollRow, CashPaymentVoucher } from '../types/cashPayroll.types';

const BASE = '/payroll/cash';

export const cashPayrollApi = {
  getEntries: (params?: { search?: string; status?: string }) =>
    api
      .get<CashPayrollRow[]>(BASE, {
        params: {
          search: params?.search || undefined,
          status: params?.status || 'ACCRUED',
        },
      })
      .then((r) => r.data),

  getPreview: (salaryId: number) =>
    api.get(`${BASE}/${salaryId}/preview`).then((r) => r.data),

  pay: (salaryId: number) =>
    api.post<CashPaymentVoucher>(`${BASE}/${salaryId}/pay`).then((r) => r.data),
};