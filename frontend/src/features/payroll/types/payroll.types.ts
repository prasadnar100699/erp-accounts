// frontend/src/features/payroll/types/payroll.types.ts

export interface PendingSalaryRow {
  salary_id: number;
  employee_id: number;
  employee_code: string;
  employee_name: string;
  company_key: number;
  salary_month: number;
  salary_year: number;

  // attendance
  present_days?: number;
  week_off_days?: number;
  holiday_days?: number;
  paid_leave_days?: number;
  absent_days?: number;
  payable_days?: number;

  // earnings
  base_salary?: number;
  transport_allowance?: number;
  family_allowance?: number;
  housing_allowance?: number;
  payable_base_salary?: number;
  payable_transport_allowance?: number;
  payable_family_allowance?: number;
  payable_housing_allowance?: number;
  overtime_amount?: number;
  leave_compensation?: number;
  gross_salary: number;

  // deductions
  pension?: number;
  employee_social_security?: number;
  employer_social_security?: number;
  taxable_salary?: number;
  ipr_tax?: number;
  loan_recovery?: number;
  monthly_recovery_amount?: number;
  scholarship_recovery?: number;
  total_deductions?: number;

  // final payable
  net_salary: number;
  rounded_salary?: number;

  // payment
  payment_mode?: string;
  bank_transfer?: number;
  cash_payment?: number;
  bcb_amount?: number;
  bancob_amount?: number;
  ibb_amount?: number;

  status: string;
  date_of_creation?: string;
  update_date?: string;

  // accounting sync state (from AccountingSyncLog)
  accounting_posted?: boolean | number;
  journal_entry_id?: number | null;
  payment_status?: string;
  payment_journal_entry_id?: number | null;
}

export interface SalaryPeriodSummary {
  salary_year: number;
  salary_month: number;
  pending_count: number;
  total_gross: number;
  total_net: number;
  total_employer_ss: number;
  total_employee_ss: number;
  total_tax: number;
  total_loan: number;
  total_pension?: number;
}

export interface AccountingPreviewLine {
  entry_type: 'DEBIT' | 'CREDIT';
  account: string;
  account_code?: string | null;
  account_id?: number | null;
  amount: number;
  description?: string;
  is_employee_line?: boolean;
}

export interface CashPaymentPreview {
  period: { month: number; year: number };
  employeeCount: number;
  summary: AccountingPreviewLine[];
  totals: { totalDebit: number; totalCredit: number };
  employees: Array<{
    salary_id: number | string;
    employee_name: string;
    employee_code: string;
    cash_amount: number;
    accounting_posted?: boolean;
    employee_coa_id?: number | null;
  }>;
  message?: string;
}

export interface PeriodPreview {
  period: { month: number; year: number };
  employeeCount: number;
  summary: AccountingPreviewLine[];
  totals: { totalDebit: number; totalCredit: number };
  employees: Array<{
    salary_id: number;
    employee_name: string;
    employee_code: string;
    payable_days?: number;
    gross_amount: number;
    employer_ss: number;
    employee_ss: number;
    tax: number;
    pension?: number;
    loan_recovery: number;
    net_salary?: number;
    net_amount: number;
    payment_mode?: string;
  }>;
  reconciled?: boolean;   // NEW
  totalPayable?: number;  // NEW
}

export interface BankPaymentPreview {
  period: { month: number; year: number };
  employeeCount: number;
  summary: AccountingPreviewLine[];
  totals: { totalDebit: number; totalCredit: number };
  employees: Array<{
    salary_id: number;
    employee_name: string;
    employee_code: string;
    bank_amount: number;
  }>;
}

export interface AccrueResult {
  salaryId: number;
  status: 'SUCCESS' | 'ALREADY_POSTED' | 'FAILED';
  journalEntryId?: number;
  voucherNumber?: string;
  net_amount?: number;
  error?: string;
}

export interface BatchAccrueResult {
  success: number;
  failed: number;
  total: number;
  results: AccrueResult[];
}

export interface BatchPayBankResult {
  success: number;
  failed: number;
  total: number;
  results: Array<{
    salaryId: number;
    status: 'SUCCESS' | 'FAILED';
    journalEntryId?: number;
    voucherNumber?: string;
    amount?: number;
    error?: string;
  }>;
}