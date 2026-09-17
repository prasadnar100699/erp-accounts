export interface CashPayrollRow {
  salary_id: number;
  employee_id: number;
  employee_code: string;
  employee_name: string;
  salary_month: number;
  salary_year: number;
  cash_amount: number;
  accounting_posted: boolean;
  journal_entry_id: number | null;
  payment_status: string | null;
  payment_journal_entry_id: number | null;
}

// Response shape from POST /payroll/cash/:salaryId/pay
export interface CashPaymentVoucher {
  salaryId: number;
  status: 'SUCCESS' | 'FAILED';
  journalEntryId?: number;
  voucherNumber?: string;
  employeeName?: string;
  employeeCode?: string;
  salaryMonth?: number;
  salaryYear?: number;
  amount?: number;
  paymentMode?: string;
  cashierName?: string | null;
  paymentDate?: string;
  error?: string;
}