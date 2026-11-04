import api from '@/lib/api';
import type { AdvanceExpense, ExpenseClaim } from '../types/employeeExpense.types';

export type BookEmployeeExpensePayload = {
  kind: 'advance' | 'claim';
  record_id: number;
  date: string;
  fiscal_period_id: number;
  narration: string;
  reference?: string;
  lines: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
};

export type CreateEmployeePaymentPayload = {
  kind: 'advance' | 'claim';
  record_id: number;
  payment_mode: 'BANK_TRANSFER' | 'CHEQUE' | 'CASH';
  ledger_account_id: number;
  date: string;
  fiscal_period_id: number;
  reference_no?: string;
  narration: string;
  lines: Array<{
    account_id: number;
    debit: number;
    credit: number;
    line_narration?: string;
  }>;
};

const asList = (data: any): any[] =>
  Array.isArray(data) ? data : data?.items ?? data?.data ?? [];

export async function getAdvanceExpenses(
  companyKey: number | null,
): Promise<AdvanceExpense[]> {
  const res = await api.get('/employee-expenses/advances', {
    params: { company_key: companyKey ?? undefined },
  });
  return asList(res.data);
}

export async function getAdvanceExpenseDetail(id: number): Promise<AdvanceExpense> {
  const res = await api.get(`/employee-expenses/advances/${id}`);
  return res.data;
}

export async function getExpenseClaims(
  companyKey: number | null,
): Promise<ExpenseClaim[]> {
  const res = await api.get('/employee-expenses/claims', {
    params: { company_key: companyKey ?? undefined },
  });
  return asList(res.data);
}

export async function getExpenseClaimDetail(id: number): Promise<ExpenseClaim> {
  const res = await api.get(`/employee-expenses/claims/${id}`);
  return res.data;
}

export async function bookEmployeeExpense(payload: BookEmployeeExpensePayload) {
  const res = await api.post('/employee-expenses/book-expense', payload);
  return res.data;
}

export async function createEmployeePayment(payload: CreateEmployeePaymentPayload) {
  const res = await api.post('/employee-expenses/payments', payload);
  return res.data;
}

export async function getPaymentIdForEmployeeExpense(
  kind: 'advance' | 'claim',
  recordId: number,
): Promise<number | null> {
  const res = await api.get(`/employee-expenses/payments/check/${kind}/${recordId}`);
  return res.data?.payment_id == null ? null : Number(res.data.payment_id);
}

export async function fetchEmployeePaymentPdf(paymentId: number): Promise<Blob> {
  const res = await api.get(`/employee-expenses/payments/${paymentId}/pdf`, {
    responseType: 'blob',
  });
  return res.data;
}

export type EmployeeLedger = { id: number; code: string | null; name: string | null };

export async function getEmployeeLedger(employeeKey: number): Promise<EmployeeLedger | null> {
  const res = await api.get(`/employee-expenses/employee-ledger/${employeeKey}`);
  return res.data?.mapped ? res.data.ledger : null;
}

export async function mapEmployeeLedger(employeeKey: number, coaAccountId: number) {
  const res = await api.post('/employee-expenses/employee-ledger', {
    employee_key: employeeKey,
    coa_account_id: coaAccountId,
  });
  return res.data;
}

export async function getEmployeePaymentVoucher(paymentId: number): Promise<EmployeePaymentVoucher> {
  const res = await api.get(`/employee-expenses/payments/${paymentId}/voucher`);
  return res.data;
}