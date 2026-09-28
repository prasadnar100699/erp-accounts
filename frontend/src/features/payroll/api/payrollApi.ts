// src/features/payroll/api/payrollApi.ts

import api from '@/lib/api';
import type {
  PendingSalaryRow,
  SalaryPeriodSummary,
  PeriodPreview,
  BankPaymentPreview,
  CashPaymentPreview,
  BatchAccrueResult,
  BatchPayBankResult,
  AccrueResult,
} from '../types/payroll.types';

const BASE = '/payroll';

export const payrollApi = {
  /**
   * Get all salary periods.
   */
  getPeriods: () =>
    api
      .get<SalaryPeriodSummary[]>(`${BASE}/periods`)
      .then((r) => r.data),

  /**
   * Get salary records for a specific period.
   */
  getByPeriod: (
    year: number,
    month: number,
    params?: {
      onlineOnly?: boolean;
      search?: string;
      mode?: string;
      status?: string;
    },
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

  /**
   * Get salary period preview.
   */
  getPeriodPreview: (
    year: number,
    month: number,
    onlineOnly = false,
  ) =>
    api
      .get<PeriodPreview>(
        `${BASE}/period/${year}/${month}/preview`,
        {
          params: {
            onlineOnly,
          },
        },
      )
      .then((r) => r.data),

  /**
   * Get bank payment preview.
   *
   * Bank account is resolved by the backend/mapping.
   */
  getBankPaymentPreview: (
    year: number,
    month: number,
  ) =>
    api
      .get<BankPaymentPreview>(
        `${BASE}/period/${year}/${month}/pay-bank/preview`,
      )
      .then((r) => r.data),

  /**
   * Get cash payment preview.
   *
   * IMPORTANT:
   * cashAccountId is intentionally NOT sent from the frontend.
   *
   * The backend resolves the cash account from the configured
   * account mapping.
   */
  getCashPaymentPreview: (year: number, month: number) =>
    api
      .get<CashPaymentPreview>(
        `${BASE}/period/${year}/${month}/pay-cash/preview`,
      )
      .then((r) => r.data),

  /**
   * Accrue salary for the period.
   */
  accruePeriod: (
    year: number,
    month: number,
    onlineOnly = false,
  ) =>
    api
      .post<BatchAccrueResult>(
        `${BASE}/period/${year}/${month}/accrue`,
        {},
        {
          params: {
            onlineOnly,
          },
        },
      )
      .then((r) => r.data),

  /**
   * Pay salary through bank.
   *
   * bankAccountId is optional because the backend can resolve
   * the account from mapping when it is not provided.
   */
  payBankPeriod: (
    year: number,
    month: number,
    body: {
      bankAccountId?: number;
      narration?: string;
    } = {},
  ) =>
    api
      .post<BatchPayBankResult>(
        `${BASE}/period/${year}/${month}/pay-bank`,
        body,
      )
      .then((r) => r.data),

  /**
   * Pay salary through cash.
   *
   * IMPORTANT:
   * cashAccountId is intentionally removed from the request body.
   *
   * The posting engine uses the configured cash-account mapping.
   * The frontend only sends the optional narration.
   */
  payCashPeriod: (
    year: number,
    month: number,
    body: {
      narration?: string;
    } = {},
  ) =>
    api
      .post<BatchPayBankResult>(
        `${BASE}/period/${year}/${month}/pay-cash`,
        body,
      )
      .then((r) => r.data),

  /**
   * Accrue an individual salary record.
   */
  accrue: (salaryId: number) =>
    api
      .post<AccrueResult>(
        `${BASE}/${salaryId}/accrue`,
      )
      .then((r) => r.data),

  /**
   * Pay an individual salary record.
   */
  pay: (salaryId: number) =>
    api
      .post(
        `${BASE}/${salaryId}/pay`,
      )
      .then((r) => r.data),

  /**
   * Get preview for an individual salary record.
   */
  getPreview: (salaryId: number) =>
    api
      .get(`${BASE}/${salaryId}/preview`)
      .then((r) => r.data),
};