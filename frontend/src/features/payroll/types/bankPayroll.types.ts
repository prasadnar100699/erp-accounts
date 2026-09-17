// src/features/payroll/types/bankPayroll.types.ts
export interface BankPayrollRow {
  salary_id: number;
  employee_id: number;
  employee_code: string;
  employee_name: string;
  salary_month: number;
  salary_year: number;
  bank_amount: number;
  accounting_posted: boolean;
  journal_entry_id: number | null;
  payment_status: string | null;
  payment_journal_entry_id: number | null;
  bank_paid?: boolean;
  bank_voucher_no?: string | null;
  bank_paid_at?: string | null;
  account_number?: string | null;
  ifsc_number?: string | null;
  branch_name?: string | null;
  employee_coa_id?: number | null;
}

export interface BankPaymentLine {
  key: string;
  drCr: 'Dr' | 'Cr';
  accountId: string;
  accountName: string;
  accountCode: string;
  amount: number;
  narration: string;
}

export interface BankPaymentVoucher {
  salaryId: number;
  status: 'SUCCESS' | string;
  journalEntryId: number;
  voucherNumber?: string;
  employeeName: string;
  employeeCode: string;
  salaryMonth: number;
  salaryYear: number;
  amount: number;
  paymentMode: 'BANK';
  paidBy?: string | null;
  paymentDate: string;
}