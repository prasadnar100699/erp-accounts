// src/features/payroll/types/bankPayroll.types.ts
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

  // salary breakdown (from HRMS / list API)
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
  employee_social_security?: number; // INSSQT
  employer_social_security?: number; // INSSQP
  taxable_salary?: number;
  ipr_tax?: number;
  monthly_recovery_amount?: number;
  loan_recovery?: number;
  net_salary?: number;
  rounded_salary?: number;
  payment_mode?: string | null;
  cash_payment?: number;
  bank_transfer?: number;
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