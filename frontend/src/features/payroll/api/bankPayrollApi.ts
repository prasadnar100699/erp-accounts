// src/features/payroll/api/bankPayrollApi.ts
import api from '@/lib/api';
import type { BankPayrollRow, BankPaymentVoucher } from '../types/bankPayroll.types';

export interface BankPeriodSummary {
  salary_year: number;
  salary_month: number;
  entries: number;
  pending: number;
  ready: number;
  paid: number;

  // payable
  net_salary: number;
  rounded_salary: number;
  cash_payment: number;
  bank_transfer: number;
  bank_amount: number;

  // paid (backend should add these; until then default 0)
  cash_paid_amount?: number;
  bank_paid_amount?: number;

  // keep full breakdown only for the details modal
  base_salary?: number;
  transport_allowance?: number;
  family_allowance?: number;
  housing_allowance?: number;
  payable_base_salary?: number;
  payable_transport_allowance?: number;
  payable_family_allowance?: number;
  payable_housing_allowance?: number;
  overtime_amount?: number;
  gross_salary?: number;
  pension?: number;
  employee_social_security?: number;
  employer_social_security?: number;
  taxable_salary?: number;
  ipr_tax?: number;
  monthly_recovery_amount?: number;
}

export interface BankPeriodsTotals extends Omit<BankPeriodSummary, 'salary_year' | 'salary_month'> {
  period_count: number;
}

export interface BankPeriodsResponse {
  periods: BankPeriodSummary[];
  totals: BankPeriodsTotals;
}

export const bankPayrollApi = {
  /** All bank/online salary rows (optional status/search filter). */
  getEntries: (params: {
    search?: string;
    status?: string;
    companyKey?: number;
  }) =>
    api.get<BankPayrollRow[]>('/payroll/bank', { params }).then((r) => r.data),

  /**
   * Period list + grand totals from backend.
   * GET /payroll/bank/periods
   */
  getPeriodsSummary: (companyKey?: number) =>
    api
      .get<BankPeriodsResponse>('/payroll/bank/periods', {
        params: companyKey ? { companyKey } : undefined,
      })
      .then((r) => r.data),

  getPreview: (salaryId: number, companyKey?: number) =>
    api
      .get(`/payroll/bank/${salaryId}/preview`, {
        params: companyKey ? { companyKey } : undefined,
      })
      .then((r) => r.data),

  /** IMPORTANT: never send null body */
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
        payload,
        { params: companyKey ? { companyKey } : undefined },
      )
      .then((r) => r.data),
};