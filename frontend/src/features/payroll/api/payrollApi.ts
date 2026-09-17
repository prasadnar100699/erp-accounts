import api from '@/lib/api';
import type {
  PendingSalaryRow,
  SalaryPeriodSummary,
  PeriodPreview,
  BankPaymentPreview,
  BatchAccrueResult,
  BatchPayBankResult,
  AccrueResult,
} from '../types/payroll.types';

const BASE = '/payroll';

export const payrollApi = {
  getPeriods: () =>
    api.get<SalaryPeriodSummary[]>(`${BASE}/periods`).then((r) => r.data),

  getByPeriod: (
    year: number,
    month: number,
    params?: { onlineOnly?: boolean; search?: string; mode?: string; status?: string },
  ) =>
    api
      .get<PendingSalaryRow[]>(`${BASE}/period/${year}/${month}`, {
        params: {
          onlineOnly: params?.onlineOnly,
          search: params?.search || undefined,
          mode: params?.mode || undefined,
          status: params?.status || 'PENDING',
        },
      })
      .then((r) => r.data),

  getPeriodPreview: (year: number, month: number, onlineOnly = false) =>
    api
      .get<PeriodPreview>(`${BASE}/period/${year}/${month}/preview`, {
        params: { onlineOnly },
      })
      .then((r) => r.data),

  getBankPaymentPreview: (year: number, month: number) =>
    api
      .get<BankPaymentPreview>(`${BASE}/period/${year}/${month}/pay-bank/preview`)
      .then((r) => r.data),

  accruePeriod: (year: number, month: number, onlineOnly = false) =>
    api
      .post<BatchAccrueResult>(
        `${BASE}/period/${year}/${month}/accrue`,
        {},   // ← was null
        { params: { onlineOnly } },
      )
      .then((r) => r.data),

  payBankPeriod: (
    year: number,
    month: number,
    body: { bankAccountId?: number; narration?: string } = {},
  ) =>
    api
      .post<BatchPayBankResult>(
        `${BASE}/period/${year}/${month}/pay-bank`,
        body,
        {},
      )
      .then((r) => r.data),

  accrue: (salaryId: number) =>
    api.post<AccrueResult>(`${BASE}/${salaryId}/accrue`).then((r) => r.data),

  pay: (salaryId: number) =>
    api.post(`${BASE}/${salaryId}/pay`).then((r) => r.data),

  getPreview: (salaryId: number) =>
    api.get(`${BASE}/${salaryId}/preview`).then((r) => r.data),
};