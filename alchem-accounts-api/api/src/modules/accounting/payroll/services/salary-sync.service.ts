import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { SalarySyncRepository } from '../repositories/salary-sync.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { PostingResult } from '../../posting/interfaces/posting-result.interface';
import { getBusinessToday } from '../../../../common/date/business-date.util';

function isMysqlDeadlock(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const value = error as {
    code?: unknown;
    errno?: unknown;
    driverError?: { code?: unknown; errno?: unknown };
  };
  return (
    value.code === 'ER_LOCK_DEADLOCK' ||
    Number(value.errno) === 1213 ||
    value.driverError?.code === 'ER_LOCK_DEADLOCK' ||
    Number(value.driverError?.errno) === 1213
  );
}

async function previewWithDeadlockRetry<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (!isMysqlDeadlock(error) || attempt >= 3) throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, 50 * attempt + Math.random() * 50),
      );
    }
  }
}

/**
 * Period accrual posts ONE journal voucher:
 *   - Aggregated totals on fixed ledgers (Salary Expense, SS, Tax, Pension, Loan, …)
 *   - One CREDIT line per employee on their Salary Payable ledger
 *
 * Single-employee accrual (syncAccrual) remains available for edge cases
 * and still posts the classic per-employee voucher via SALARY_ACCRUAL mapping.
 */
@Injectable()
export class SalarySyncService {
  private readonly logger = new Logger(SalarySyncService.name);

  constructor(
    private readonly repo: SalarySyncRepository,
    private readonly eventPostingService: EventPostingService,
  ) {}

  /** Single source of truth: rounded_salary is what's actually paid/posted. */
  private payableAmount(s: any): number {
    return Number(s.rounded_salary ?? s.net_salary ?? 0);
  }

  async getPendingQueue(companyKey?: number) {
    return this.repo.getPendingQueue(companyKey);
  }

  async getPendingCount(companyKey?: number) {
    return this.repo.getPendingCount(companyKey);
  }

  async getAccountingPreview(salaryId: number, companyKey?: number) {
    const s = await this.repo.getById(salaryId, companyKey);
    if (!s) throw new NotFoundException(`Salary run ${salaryId} not found`);

    const grossAmount = Number(s.gross_salary ?? 0);
    const employerSs = Number(s.employer_social_security ?? 0);
    const employeeSs = Number(s.employee_social_security ?? 0);
    const tax = Number(s.ipr_tax ?? 0);
    const loanRecovery = Number(s.loan_recovery ?? 0);
    const monthlyRecovery = Number(s.monthly_recovery_amount ?? 0);
    const pension = Number(s.pension ?? 0);
    const netAmount = this.payableAmount(s);

    const netSalaryExact = Number(s.net_salary ?? netAmount);
    const roundingDiff = Number((netAmount - netSalaryExact).toFixed(2));

    const lines = [
      {
        entry_type: 'DEBIT',
        account: 'Salary Expense',
        amount: grossAmount,
        description: `Gross salary — ${s.employee_name}`,
      },
      {
        entry_type: 'DEBIT',
        account: 'Employer Social Security Exp.',
        amount: employerSs,
        description: 'Employer contribution',
      },
      {
        entry_type: 'CREDIT',
        account: 'Employee SS Payable',
        amount: employeeSs,
        description: 'Employee contribution withheld',
      },
      {
        entry_type: 'CREDIT',
        account: 'Employer SS Payable',
        amount: employerSs,
        description: 'Employer contribution payable',
      },
      {
        entry_type: 'CREDIT',
        account: 'IPR / TDS Payable',
        amount: tax,
        description: 'Income tax withheld',
      },
      {
        entry_type: 'CREDIT',
        account: 'Pension Payable',
        amount: pension,
        description: 'Pension contribution withheld',
      },
      {
        entry_type: 'CREDIT',
        account: 'Staff Loan Recovery Clearing',
        amount: loanRecovery,
        description: 'Loan installment recovered',
      },
      {
        entry_type: 'CREDIT',
        account: 'Other Recovery Clearing',
        amount: monthlyRecovery,
        description: 'Other monthly recovery',
      },
      roundingDiff !== 0
        ? {
            entry_type: roundingDiff > 0 ? 'DEBIT' : 'CREDIT',
            account: 'Rounding Off',
            amount: Math.abs(roundingDiff),
            description: 'Rounding adjustment to rounded_salary',
          }
        : null,
      {
        entry_type: 'CREDIT',
        account: `Salary Payable — ${s.employee_name}`,
        amount: netAmount,
        description: 'Net pay due to employee (rounded)',
      },
    ].filter((r): r is any => !!r && r.amount > 0);

    const totalDebit = lines
      .filter((l) => l.entry_type === 'DEBIT')
      .reduce((a, l) => a + l.amount, 0);
    const totalCredit = lines
      .filter((l) => l.entry_type === 'CREDIT')
      .reduce((a, l) => a + l.amount, 0);

    return {
      salary: {
        salary_id: salaryId,
        employee_name: s.employee_name,
        employee_code: s.employee_code,
        month: s.salary_month,
        year: s.salary_year,
        posting_status: s.accounting_posted ? 'POSTED' : 'PENDING',
        present_days: Number(s.present_days ?? 0),
        week_off_days: Number(s.week_off_days ?? 0),
        holiday_days: Number(s.holiday_days ?? 0),
        paid_leave_days: Number(s.paid_leave_days ?? 0),
        absent_days: Number(s.absent_days ?? 0),
        payable_days: Number(s.payable_days ?? 0),
        base_salary: Number(s.base_salary ?? 0),
        transport_allowance: Number(s.transport_allowance ?? 0),
        family_allowance: Number(s.family_allowance ?? 0),
        housing_allowance: Number(s.housing_allowance ?? 0),
        payable_base_salary: Number(s.payable_base_salary ?? 0),
        payable_transport_allowance: Number(s.payable_transport_allowance ?? 0),
        payable_family_allowance: Number(s.payable_family_allowance ?? 0),
        payable_housing_allowance: Number(s.payable_housing_allowance ?? 0),
        overtime_amount: Number(s.overtime_amount ?? 0),
        gross_amount: grossAmount,
        pension,
        employee_social_security: employeeSs,
        employer_social_security: employerSs,
        taxable_salary: Number(s.taxable_salary ?? 0),
        ipr_tax: tax,
        loan_recovery: loanRecovery,
        monthly_recovery_amount: monthlyRecovery,
        net_salary: netSalaryExact,
        rounded_salary: netAmount,
        net_amount: netAmount,
        payment_mode: s.payment_mode,
        bank_transfer: Number(s.bank_transfer ?? 0),
        cash_payment: Number(s.cash_payment ?? 0),
      },
      accountingPreview: lines,
      totals: { totalDebit, totalCredit },
    };
  }

  /**
   * Single-employee accrual (legacy / edge case).
   * Posts one voucher via SALARY_ACCRUAL mapping.
   */
  async syncAccrual(salaryId: number, companyKey?: number) {
    const s = await this.repo.getById(salaryId, companyKey);
    if (!s) throw new NotFoundException(`Salary run ${salaryId} not found`);
    if (s.accounting_posted) {
      return { salaryId, status: 'ALREADY_POSTED' };
    }

    const grossAmount = Number(s.gross_salary ?? 0);
    const netAmount = this.payableAmount(s);

    if (grossAmount <= 0 || netAmount <= 0) {
      throw new BadRequestException(
        `Salary ${salaryId} has zero/invalid amounts`,
      );
    }

    const context: PostingContext = {
      reference_id: salaryId,
      reference_no: `SAL-${s.employee_code}-${s.salary_month}-${s.salary_year}`,
      reference_type: 'SALARY_ACCRUAL',
      employee_key: Number(s.employee_id),
      company_key: String(s.company_key),
      company_id: Number(s.company_key) || 1,
      gross_amount: grossAmount,
      employer_ss_amount: Number(s.employer_social_security ?? 0),
      employee_ss_amount: Number(s.employee_social_security ?? 0),
      tax_amount: Number(s.ipr_tax ?? 0),
      loan_recovery_amount: Number(s.loan_recovery ?? 0),
      pension_amount: Number(s.pension ?? 0),
      net_amount: netAmount,
      currency: 'BIF',
      exchange_rate: 1,
      narration: `Salary accrual — ${s.employee_name} (${s.salary_month}/${s.salary_year})`,
      description: `Salary - ${s.employee_name} - ${s.salary_month}/${s.salary_year}`,
    };

    const result = await this.eventPostingService.postEvent(
      'SALARY_ACCRUAL',
      context,
    );

    if (result.status !== 'SUCCESS' || !result.journalEntryId) {
      throw new BadRequestException(
        `Salary accrual posting failed: ${JSON.stringify(result)}`,
      );
    }

    await this.repo.markAccrualPosted(s, result.journalEntryId, result.voucherNumber);

    return {
      salaryId,
      status: 'SUCCESS',
      journalEntryId: result.journalEntryId,
      voucherNumber: result.voucherNumber,
      net_amount: netAmount,
    };
  }

  async syncPendingAccruals(companyKey?: number) {
    const queue = await this.repo.getPendingQueue(companyKey);
    // Group by period and run batch per period
    const byPeriod = new Map<string, any[]>();
    for (const row of queue) {
      const key = `${row.salary_year}-${row.salary_month}`;
      if (!byPeriod.has(key)) byPeriod.set(key, []);
      byPeriod.get(key)!.push(row);
    }

    let success = 0;
    let failed = 0;
    const results: any[] = [];

    for (const [, rows] of byPeriod) {
      const month = Number(rows[0].salary_month);
      const year = Number(rows[0].salary_year);
      try {
        const batch = await this.syncPendingAccrualsForPeriod(
          month,
          year,
          false,
          companyKey,
        );
        success += batch.success;
        failed += batch.failed;
        results.push(...batch.results);
      } catch (e: any) {
        for (const row of rows) {
          results.push({
            salaryId: row.salary_id,
            status: 'FAILED',
            error: e.message,
          });
          failed++;
        }
      }
    }

    return { success, failed, total: queue.length, results };
  }

  async getPendingPeriods(companyKey?: number) {
    return this.repo.getPendingPeriods(companyKey);
  }

  async getPendingByPeriod(
    month: number,
    year: number,
    onlineOnly = false,
    companyKey?: number,
    search?: string,
    mode?: string,
    status?: string,
  ) {
    return this.repo.getPendingByPeriod(
      month,
      year,
      onlineOnly,
      companyKey,
      search,
      mode,
      status,
    );
  }

    /**
   * Accounting preview for a period — resolved through the SAME
   * mapping-driven engine that syncPendingAccrualsForPeriod uses to post,
   * so the account names/codes shown here are real (never hardcoded) and
   * guaranteed to match what will actually post. Resolving missing employee
   * payable ledgers may create their COA and employee mapping records.
   */
  async getPeriodPreview(
    month: number,
    year: number,
    onlineOnly = false,
    companyKey?: number,
  ) {
    const rows = await this.repo.getPendingByPeriod(
      month,
      year,
      onlineOnly,
      companyKey,
    );

    if (!rows.length) {
      return {
        period: { month, year },
        employeeCount: 0,
        summary: [],
        totals: { totalDebit: 0, totalCredit: 0 },
        employees: [],
        reconciled: true,
        totalPayable: 0,
      };
    }

    let totalGross = 0;
    let totalEmployerSs = 0;
    let totalEmployeeSs = 0;
    let totalTax = 0;
    let totalLoan = 0;
    let totalPension = 0;
    let totalMonthlyRecovery = 0;
    let totalNet = 0; // sum of rounded / payable amounts (what posts)
    let totalExactNet = 0; // sum of pre-rounding net_salary

    const employeeLinesForPreview: Array<{
      employeeKey: number;
      amount: number;
      description: string;
    }> = [];

    const employees = rows.map((s) => {
      const gross = Number(s.gross_salary || 0);
      const employerSs = Number(s.employer_social_security || 0);
      const employeeSs = Number(s.employee_social_security || 0);
      const tax = Number(s.ipr_tax || 0);
      const loan = Number(s.loan_recovery || 0);
      const pension = Number(s.pension || 0);
      const monthlyRecovery = Number(s.monthly_recovery_amount || 0);
      const net = this.payableAmount(s); // rounded_salary ?? net_salary
      const exactNet = Number(s.net_salary || 0);

      totalGross += gross;
      totalEmployerSs += employerSs;
      totalEmployeeSs += employeeSs;
      totalTax += tax;
      totalLoan += loan;
      totalPension += pension;
      totalMonthlyRecovery += monthlyRecovery;
      totalNet += net;
      totalExactNet += exactNet;

      if (net > 0) {
        employeeLinesForPreview.push({
          employeeKey: Number(s.employee_id),
          amount: net,
          description: `Salary Payable — ${s.employee_name} (${s.employee_code})`,
        });
      }

      return {
        salary_id: s.salary_id,
        employee_name: s.employee_name,
        employee_code: s.employee_code,
        payable_days: Number(s.payable_days || 0),
        gross_amount: gross,
        employer_ss: employerSs,
        employee_ss: employeeSs,
        tax,
        pension,
        loan_recovery: loan,
        net_salary: exactNet,
        net_amount: net,
        payment_mode: s.payment_mode,
      };
    });

    // Same rounding adjustment the batch post uses so preview Dr/Cr match post.
    const roundingAdjustment = Number((totalNet - totalExactNet).toFixed(2));

    const companyId = Number(rows[0].company_key) || 1;

    const aggregateContext: PostingContext = {
      reference_id: 0,
      reference_no: `SAL-BATCH-${year}-${String(month).padStart(2, '0')}`,
      reference_type: 'SALARY_ACCRUAL',
      company_key: String(companyId),
      company_id: companyId,
      gross_amount: totalGross,
      employer_ss_amount: totalEmployerSs,
      employee_ss_amount: totalEmployeeSs,
      tax_amount: totalTax,
      loan_recovery_amount: totalLoan,
      pension_amount: totalPension,
      monthly_recovery_amount: totalMonthlyRecovery,
      net_amount: totalNet,
      rounding_adjustment: roundingAdjustment,
      currency: 'BIF',
      exchange_rate: 1,
      narration: `Salary accrual batch — ${month}/${year} (${employees.length} employees)`,
      description: `Salary accrual ${month}/${year}`,
    };

    let summary: Array<{
      entry_type: 'DEBIT' | 'CREDIT';
      account: string;
      account_code?: string | null;
      account_id?: number | null;
      amount: number;
      description?: string;
      is_employee_line?: boolean;
    }>;

    try {
      const previewLines = await previewWithDeadlockRetry(() =>
        this.eventPostingService.previewBatchAccrual(
          'SALARY_ACCRUAL',
          aggregateContext,
          employeeLinesForPreview,
        ),
      );

      // Keep EVERY engine line — fixed mapping + one CREDIT per employee.
      // Do not collapse employee ledgers; UI needs real COA ids selected.
      summary = previewLines.map((l) => ({
        entry_type: l.entry_type,
        account: l.account_name,
        account_code: l.account_code ?? null,
        account_id: l.account_id ?? (l as any).accountId ?? null,
        amount: Number(l.amount || 0),
        description: l.description,
        is_employee_line: !!l.is_employee_line,
      }));
    } catch (e: unknown) {
      const error = e instanceof Error ? e : new Error(String(e));
      this.logger.error(
        `Failed to build accounting preview for ${month}/${year}: ${error.message}`,
        error.stack,
      );
      if (isMysqlDeadlock(e)) {
        throw new ServiceUnavailableException(
          'Accounting preview is temporarily unavailable due to database contention. Please retry.',
        );
      }
      throw new BadRequestException(
        `Unable to build accounting preview: ${error.message}`,
      );
    }

    const totalDebit = summary
      .filter((l) => l.entry_type === 'DEBIT')
      .reduce((a, l) => a + l.amount, 0);
    const totalCredit = summary
      .filter((l) => l.entry_type === 'CREDIT')
      .reduce((a, l) => a + l.amount, 0);

    const employeePayableSum = employees.reduce((s, e) => s + e.net_amount, 0);
    const reconciled =
      Math.abs(employeePayableSum - totalNet) < 0.01 &&
      Math.abs(totalDebit - totalCredit) < 0.01;

    return {
      period: { month, year },
      employeeCount: rows.length,
      summary,
      totals: { totalDebit, totalCredit },
      employees,
      reconciled,
      totalPayable: totalNet,
      roundingAdjustment,
    };
  }

    /**
   * Accrue ALL pending salaries for a period as ONE journal voucher:
   *
   * Fixed ledgers (Salary Expense, Employer/Employee SS, Tax, Pension,
   * Loan Recovery, Other Recovery) → one aggregated line each.
   * Employee Salary Payable → one CREDIT line per employee (individual net).
   *
   * Every account is resolved through the SALARY_ACCRUAL mapping configured
   * in accounting_event_mapping_line — no ledger account id/code is
   * hardcoded anywhere in this method.
   */
  async syncPendingAccrualsForPeriod(
    month: number,
    year: number,
    onlineOnly = false,
    companyKey?: number,
  ) {
    // Only PENDING (not yet accrued)
    const queue = await this.repo.getPendingByPeriod(
      month,
      year,
      onlineOnly,
      companyKey,
      undefined,
      undefined,
      'PENDING',
    );

    if (!queue.length) {
      return { success: 0, failed: 0, total: 0, results: [] };
    }

    let totalGross = 0;
    let totalEmployerSs = 0;
    let totalEmployeeSs = 0;
    let totalTax = 0;
    let totalLoan = 0;
    let totalPension = 0;
    let totalMonthlyRecovery = 0;
    let totalNet = 0;       // sum of rounded_salary (what is actually paid)
    let totalExactNet = 0;  // sum of net_salary (pre-rounding)

    const employeeAccrualLines: Array<{
      salary: any;
      employeeKey: number;
      amount: number;
      description: string;
    }> = [];

    for (const s of queue) {
      const gross = Number(s.gross_salary || 0);
      const net = this.payableAmount(s); // rounded_salary ?? net_salary
      if (gross <= 0 || net <= 0) continue;

      totalGross += gross;
      totalEmployerSs += Number(s.employer_social_security || 0);
      totalEmployeeSs += Number(s.employee_social_security || 0);
      totalTax += Number(s.ipr_tax || 0);
      totalLoan += Number(s.loan_recovery || 0);
      totalPension += Number(s.pension || 0);
      totalMonthlyRecovery += Number(s.monthly_recovery_amount || 0);
      totalNet += net;
      totalExactNet += Number(s.net_salary || 0);

      employeeAccrualLines.push({
        salary: s,
        employeeKey: Number(s.employee_id),
        amount: net,
        description: `Salary Payable — ${s.employee_name} (${s.employee_code})`,
      });
    }

    if (!employeeAccrualLines.length) {
      return { success: 0, failed: 0, total: queue.length, results: [] };
    }

    // Rounding difference between what employees are paid (rounded) and
    // the exact pre-rounding net. JournalBuilder posts this on the
    // 'rounding_adjustment' mapping line (account 5390) when non-zero.
    const roundingAdjustment = Number((totalNet - totalExactNet).toFixed(2));

    const companyId = Number(queue[0].company_key) || 1;
    const referenceNo = `SAL-BATCH-${year}-${String(month).padStart(2, '0')}`;

    // Amounts for the fixed ledgers travel via these named context fields —
    // WHICH ACCOUNT each one lands on is entirely determined by the
    // accounting_event_mapping_line rows configured for 'SALARY_ACCRUAL'
    // (same mapping the single-employee syncAccrual() already uses).
    const aggregateContext: PostingContext = {
      reference_id: 0, // batch — no single salary id
      reference_no: referenceNo,
      reference_type: 'SALARY_ACCRUAL',
      company_key: String(companyId),
      company_id: companyId,
      gross_amount: totalGross,
      employer_ss_amount: totalEmployerSs,
      employee_ss_amount: totalEmployeeSs,
      tax_amount: totalTax,
      loan_recovery_amount: totalLoan,
      pension_amount: totalPension,
      monthly_recovery_amount: totalMonthlyRecovery,
      net_amount: totalNet,
      rounding_adjustment: roundingAdjustment,
      currency: 'BIF',
      exchange_rate: 1,
      narration: `Salary accrual batch — ${month}/${year} (${employeeAccrualLines.length} employees)`,
      description: `Salary accrual ${month}/${year}`,
    };

    const employeeLinesForPosting = employeeAccrualLines.map((e) => ({
      employeeKey: e.employeeKey,
      amount: e.amount,
      description: e.description,
    }));

    let result: PostingResult;

    try {
      result = await this.eventPostingService.postBatchAccrual(
        'SALARY_ACCRUAL',
        aggregateContext,
        employeeLinesForPosting,
      );
    } catch (e: any) {
      const errorMessage = e.message || 'Batch accrual posting failed';
      this.logger.error(`Batch salary accrual failed: ${errorMessage}`, e.stack);
      return {
        success: 0,
        failed: employeeAccrualLines.length,
        total: employeeAccrualLines.length,
        results: employeeAccrualLines.map((e) => ({
          salaryId: e.salary.salary_id,
          status: 'FAILED',
          error: errorMessage,
        })),
      };
    }

    if (result.status !== 'SUCCESS' || !result.journalEntryId) {
      const errMsg = `Batch salary accrual failed: ${JSON.stringify(result)}`;
      this.logger.error(errMsg);
      return {
        success: 0,
        failed: employeeAccrualLines.length,
        total: employeeAccrualLines.length,
        results: employeeAccrualLines.map((e) => ({
          salaryId: e.salary.salary_id,
          status: 'FAILED',
          error: errMsg,
        })),
      };
    }

    const journalEntryId = result.journalEntryId;
    const voucherNumber = result.voucherNumber;

    // Mark every employee accrued against the SAME journal entry
    const results: any[] = [];
    let success = 0;
    let failed = 0;

    for (const emp of employeeAccrualLines) {
      try {
        await this.repo.markAccrualPosted(emp.salary, journalEntryId, voucherNumber);
        results.push({
          salaryId: emp.salary.salary_id,
          status: 'SUCCESS',
          journalEntryId,
          voucherNumber,
          net_amount: emp.amount,
        });
        success++;
      } catch (e: any) {
        results.push({
          salaryId: emp.salary.salary_id,
          status: 'FAILED',
          error: e.message,
          journalEntryId,
        });
        failed++;
      }
    }

    return {
      success,
      failed,
      total: employeeAccrualLines.length,
      journalEntryId,
      voucherNumber,
      results,
    };
  }

  async syncPayment(
    salaryId: number,
    companyKey?: number,
    paidBy?: string,
  ) {
    const s = await this.repo.getById(salaryId, companyKey);
    if (!s) throw new NotFoundException(`Salary run ${salaryId} not found`);
    if (!s.accounting_posted) {
      throw new BadRequestException(
        `Salary ${salaryId} must be accrued before payment posting`,
      );
    }

    const netAmount = this.payableAmount(s);

    const context: PostingContext = {
      reference_id: salaryId,
      reference_no: `SALPAY-${s.employee_code}-${s.salary_month}-${s.salary_year}`,
      reference_type: 'SALARY_PAYMENT',
      employee_key: Number(s.employee_id),
      company_key: String(s.company_key),
      company_id: Number(s.company_key) || 1,
      amount: netAmount,
      payment_mode: 'BANK', // bank only
      currency: 'BIF',
      exchange_rate: 1,
      narration:
        `Salary payment — ${s.employee_name} (${s.salary_month}/${s.salary_year})` +
        (paidBy ? ` — Paid by ${paidBy}` : ''),
    };

    const result = await this.eventPostingService.postEvent(
      'SALARY_PAYMENT',
      context,
    );

    if (result.status !== 'SUCCESS' || !result.journalEntryId) {
      throw new BadRequestException(
        `Salary payment posting failed: ${JSON.stringify(result)}`,
      );
    }

    await this.repo.markBankPaymentPosted(salaryId, result.journalEntryId, {
      voucherNo: result.voucherNumber,
      paidBy,
    });

    return {
      salaryId,
      status: 'SUCCESS',
      journalEntryId: result.journalEntryId,
      voucherNumber: result.voucherNumber,
      employeeName: s.employee_name,
      employeeCode: s.employee_code,
      salaryMonth: s.salary_month,
      salaryYear: s.salary_year,
      amount: netAmount,
      paymentMode: 'BANK',
      paidBy: paidBy ?? null,
      paymentDate: getBusinessToday(),
    };
  }

    /**
   * Bank disburse ALL accrued salaries in a period as ONE journal voucher:
   *   - One DEBIT line per employee (Salary Payable / EMPLOYEE_LEDGER)
   *   - One CREDIT line on the bank ledger (total)
   *
   * Optional body.bankAccountId is applied to the bank credit side.
   */
  async payBankForPeriod(
    month: number,
    year: number,
    companyKey?: number,
    paidBy?: string,
    body: Record<string, any> = {},
  ) {
    const rows = await this.repo.getPendingByPeriod(
      month,
      year,
      false,
      companyKey,
      undefined,
      undefined,
      'ACCRUED',
    );

    const queue = rows.filter((s) => {
      return (
        this.resolveBankAmount(s) > 0 &&
        !!s.accounting_posted &&
        !s.bank_paid
      );
    });

    if (!queue.length) {
      return { success: 0, failed: 0, total: 0, results: [] };
    }

    const bankAccountId =
      body.bankAccountId != null ? Number(body.bankAccountId) : undefined;

    let totalBank = 0;
    const employeePaymentLines: Array<{
      salary: any;
      employeeKey: number;
      amount: number;
      description: string;
    }> = [];

    for (const s of queue) {
      const amount = this.resolveBankAmount(s);
      if (amount <= 0) continue;
      totalBank += amount;
      employeePaymentLines.push({
        salary: s,
        employeeKey: Number(s.employee_id),
        amount,
        description: `Salary payable — ${s.employee_name} (${s.employee_code})`,
      });
    }

    if (!employeePaymentLines.length) {
      return { success: 0, failed: 0, total: queue.length, results: [] };
    }

    const companyId = Number(queue[0].company_key) || 1;
    const referenceNo = `SALBANK-${year}-${String(month).padStart(2, '0')}`;

    // Aggregate context: mapping drives accounts.
    // amount / net_amount = total bank; payment_mode + bank_account_id resolve bank credit.
    const aggregateContext: PostingContext = {
      reference_id: 0, // batch — no single salary id
      reference_no: referenceNo,
      reference_type: 'SALARY_PAYMENT',
      company_key: String(companyId),
      company_id: companyId,
      amount: totalBank,
      net_amount: totalBank,
      payment_mode: 'BANK',
      bank_account_id: bankAccountId,
      currency: 'BIF',
      exchange_rate: 1,
      narration:
        (body.narration && String(body.narration).trim()) ||
        `Bank salary expense payment — ${month}/${year} (${employeePaymentLines.length} employees)` +
          (paidBy ? ` — Paid by ${paidBy}` : ''),
      description: `Bank salary payment ${month}/${year}`,
    };

    const employeeLinesForPosting = employeePaymentLines.map((e) => ({
      employeeKey: e.employeeKey,
      amount: e.amount,
      description: e.description,
    }));

    let result: PostingResult;

    try {
      // Same batch pipeline as accrual — one journal, N employee lines + fixed/bank lines from mapping
      result = await this.eventPostingService.postBatchAccrual(
        'SALARY_PAYMENT',
        aggregateContext,
        employeeLinesForPosting,
      );
    } catch (e: any) {
      const errorMessage = e.message || 'Batch bank payment posting failed';
      this.logger.error(`Batch bank payment failed: ${errorMessage}`, e.stack);
      return {
        success: 0,
        failed: employeePaymentLines.length,
        total: employeePaymentLines.length,
        results: employeePaymentLines.map((e) => ({
          salaryId: e.salary.salary_id,
          status: 'FAILED',
          error: errorMessage,
        })),
      };
    }

    if (result.status !== 'SUCCESS' || !result.journalEntryId) {
      const errMsg = `Batch bank payment failed: ${JSON.stringify(result)}`;
      this.logger.error(errMsg);
      return {
        success: 0,
        failed: employeePaymentLines.length,
        total: employeePaymentLines.length,
        results: employeePaymentLines.map((e) => ({
          salaryId: e.salary.salary_id,
          status: 'FAILED',
          error: errMsg,
        })),
      };
    }

    const journalEntryId = result.journalEntryId;
    const voucherNumber = result.voucherNumber;

    // Mark every employee paid against the SAME journal entry
    const results: any[] = [];
    let success = 0;
    let failed = 0;

    for (const emp of employeePaymentLines) {
      try {
        await this.repo.markBankPaymentPosted(
          Number(emp.salary.salary_id),
          journalEntryId,
          { voucherNo: voucherNumber, paidBy },
        );
        results.push({
          salaryId: emp.salary.salary_id,
          status: 'SUCCESS',
          journalEntryId,
          voucherNumber,
          amount: emp.amount,
        });
        success++;
      } catch (e: any) {
        this.logger.error(
          `markBankPaymentPosted failed salary_id=${emp.salary.salary_id}: ${e.message}`,
        );
        results.push({
          salaryId: emp.salary.salary_id,
          status: 'FAILED',
          error: e.message,
          journalEntryId,
        });
        failed++;
      }
    }

    return {
      success,
      failed,
      total: employeePaymentLines.length,
      journalEntryId,
      voucherNumber,
      results,
    };
  }

  async getBankPaymentPreview(
    month: number,
    year: number,
    companyKey?: number,
    bankAccountId?: number,
  ) {
    // Prefer ACCRUED; if none, still show pending bank rows so UI is not "dead"
    let rows = await this.repo.getPendingByPeriod(
      month,
      year,
      false,
      companyKey,
      undefined,
      undefined,
      'ACCRUED',
    );

    if (!rows.length) {
      rows = await this.repo.getPendingByPeriod(
        month,
        year,
        false,
        companyKey,
        undefined,
        undefined,
        'ALL',
      );
    }

    const queue = rows.filter((s) => {
      const bankAmount = this.resolveBankAmount(s);
      return bankAmount > 0 && !s.bank_paid;
    });

    if (!queue.length) {
      return {
        period: { month, year },
        employeeCount: 0,
        summary: [],
        totals: { totalDebit: 0, totalCredit: 0 },
        employees: [],
        message:
          'No bank salary entries ready to pay (need bank amount > 0 and not already bank-paid). Book expense first if still pending.',
      };
    }

    const employees: Array<{
      salary_id: number;
      employee_name: string;
      employee_code: string;
      bank_amount: number;
      accounting_posted?: boolean;
      employee_coa_id?: number | null;
    }> = [];

    const summary: Array<{
      entry_type: 'DEBIT' | 'CREDIT';
      account: string;
      account_code?: string | null;
      account_id?: number | null;
      amount: number;
      description?: string;
      is_employee_line?: boolean;
    }> = [];

    let totalBank = 0;

    for (const salary of queue) {
      const amount = this.resolveBankAmount(salary);
      totalBank += amount;

      // Resolve employee salary-payable COA (same mapping used at post time)
      let employeeCoaId: number | null = null;
      let employeeCoaCode: string | null = null;
      let employeeCoaName = `Salary Payable — ${salary.employee_name}`;

      try {
        const coaRows = await this.repo['accountsDs'].query(
          `SELECT m.coa_account_id AS id, c.code, c.name
           FROM employee_coa_mapping m
           LEFT JOIN chart_of_accounts c ON c.id = m.coa_account_id
           WHERE m.employee_key = ?
           LIMIT 1`,
          [Number(salary.employee_id)],
        );
        if (coaRows?.[0]?.id) {
          employeeCoaId = Number(coaRows[0].id);
          employeeCoaCode = coaRows[0].code ?? null;
          if (coaRows[0].name) employeeCoaName = coaRows[0].name;
        }
      } catch {
        // leave null — UI will let user pick
      }

      employees.push({
        salary_id: salary.salary_id,
        employee_name: salary.employee_name,
        employee_code: salary.employee_code,
        bank_amount: amount,
        accounting_posted: !!salary.accounting_posted,
        employee_coa_id: employeeCoaId,
      });

      // One DEBIT per employee (clear salary payable)
      summary.push({
        entry_type: 'DEBIT',
        account: employeeCoaName,
        account_code: employeeCoaCode,
        account_id: employeeCoaId,
        amount,
        description: `${salary.employee_code} — ${salary.employee_name}`,
        is_employee_line: true,
      });
    }

    // Single CREDIT = bank ledger (optional override from query)
    let bankCode: string | null = null;
    let bankName = bankAccountId
      ? `Bank ledger (id ${bankAccountId})`
      : 'Bank ledger (from payment_mode / mapping)';

    if (bankAccountId) {
      try {
        const bankRows = await this.repo['accountsDs'].query(
          `SELECT id, code, name FROM chart_of_accounts WHERE id = ? LIMIT 1`,
          [bankAccountId],
        );
        if (bankRows?.[0]) {
          bankCode = bankRows[0].code ?? null;
          bankName = bankRows[0].name || bankName;
        }
      } catch {
        // keep placeholder name
      }
    }

    summary.push({
      entry_type: 'CREDIT',
      account: bankName,
      account_code: bankCode,
      account_id: bankAccountId ?? null,
      amount: totalBank,
      description: 'Bank transfer (batch)',
      is_employee_line: false,
    });

    return {
      period: { month, year },
      employeeCount: queue.length,
      summary,
      totals: { totalDebit: totalBank, totalCredit: totalBank },
      employees,
    };
  }

  /**
   * Bank leg amount for ONLINE/BANK when HRMS leaves bank_transfer null.
   * Prefer explicit bank_transfer; else full payable if not cash.
   */
  private resolveBankAmount(s: any): number {
    const bank = Number(s.bank_transfer || 0);
    if (bank > 0) return bank;

    const cash = Number(s.cash_payment || 0);
    if (cash > 0) return 0; // cash leg only / split handled elsewhere

    const mode = String(s.payment_mode || '').toUpperCase();
    const payable = this.payableAmount(s);

    // ONLINE / BANK / empty mode + no cash → entire net is bank
    if (
      payable > 0 &&
      (mode === 'ONLINE' || mode === 'BANK' || mode === '')
    ) {
      return payable;
    }

    return 0;
  }

  private resolveCashAmount(s: any): number {
    return Math.max(0, Number(s.cash_payment || 0));
  }

  /**
   * Preview cash payment journal (batch) — no write.
   * Dr each employee salary payable (cash leg) · Cr Cash-in-Hand
   *
   * Posts under the Cash Payment voucher series (CP) — see
   * JournalBuilderService.mapEventCodeToVoucherType (SALARY_PAYMENT + CASH).
   */
  async getCashPaymentPreview(
    month: number,
    year: number,
    companyKey?: number,
    cashAccountId?: number,
  ) {
    const voucherType = 'CASH_PAYMENT';
    const voucherPrefix = 'CP';

    let rows = await this.repo.getPendingByPeriod(
      month,
      year,
      false,
      companyKey,
      undefined,
      undefined,
      'ACCRUED',
    );

    if (!rows.length) {
      rows = await this.repo.getPendingByPeriod(
        month,
        year,
        false,
        companyKey,
        undefined,
        undefined,
        'ALL',
      );
    }

    const queue = rows.filter((s) => {
      const cashAmount = this.resolveCashAmount(s);
      return cashAmount > 0 && !!s.accounting_posted && !s.cash_paid;
    });

    if (!queue.length) {
      return {
        period: { month, year },
        employeeCount: 0,
        summary: [],
        totals: { totalDebit: 0, totalCredit: 0 },
        employees: [],
        voucherType,
        voucherPrefix,
        message:
          'No cash salary entries ready to pay (need cash_payment > 0, accrued, and not already cash-paid).',
      };
    }

    const employees: Array<{
      salary_id: number;
      employee_name: string;
      employee_code: string;
      cash_amount: number;
      accounting_posted?: boolean;
      employee_coa_id?: number | null;
    }> = [];

    const summary: Array<{
      entry_type: 'DEBIT' | 'CREDIT';
      account: string;
      account_code?: string | null;
      account_id?: number | null;
      amount: number;
      description?: string;
      is_employee_line?: boolean;
    }> = [];

    let totalCash = 0;

    for (const salary of queue) {
      const amount = this.resolveCashAmount(salary);
      totalCash += amount;

      let employeeCoaId: number | null = null;
      let employeeCoaCode: string | null = null;
      let employeeCoaName = `Salary Payable — ${salary.employee_name}`;

      try {
        const coaRows = await this.repo['accountsDs'].query(
          `SELECT m.coa_account_id AS id, c.code, c.name
          FROM employee_coa_mapping m
          LEFT JOIN chart_of_accounts c ON c.id = m.coa_account_id
          WHERE m.employee_key = ?
          LIMIT 1`,
          [Number(salary.employee_id)],
        );
        if (coaRows?.[0]?.id) {
          employeeCoaId = Number(coaRows[0].id);
          employeeCoaCode = coaRows[0].code ?? null;
          if (coaRows[0].name) employeeCoaName = coaRows[0].name;
        }
      } catch {
        // UI can pick
      }

      employees.push({
        salary_id: salary.salary_id,
        employee_name: salary.employee_name,
        employee_code: salary.employee_code,
        cash_amount: amount,
        accounting_posted: !!salary.accounting_posted,
        employee_coa_id: employeeCoaId,
      });

      // One DEBIT per employee (clear salary payable — cash leg)
      summary.push({
        entry_type: 'DEBIT',
        account: employeeCoaName,
        account_code: employeeCoaCode,
        account_id: employeeCoaId,
        amount,
        description: `${salary.employee_code} — ${salary.employee_name}`,
        is_employee_line: true,
      });
    }

    // Single CREDIT = cash ledger (optional override from query)
    let cashCode: string | null = null;
    let cashName = cashAccountId
      ? `Cash ledger (id ${cashAccountId})`
      : 'Cash-in-Hand (from mapping / payment_mode)';

    if (cashAccountId) {
      try {
        const cashRows = await this.repo['accountsDs'].query(
          `SELECT id, code, name FROM chart_of_accounts WHERE id = ? LIMIT 1`,
          [cashAccountId],
        );
        if (cashRows?.[0]) {
          cashCode = cashRows[0].code ?? null;
          cashName = cashRows[0].name || cashName;
        }
      } catch {
        // placeholder
      }
    }

    summary.push({
      entry_type: 'CREDIT',
      account: cashName,
      account_code: cashCode,
      account_id: cashAccountId ?? null,
      amount: totalCash,
      description: 'Cash payment (batch)',
      is_employee_line: false,
    });

    return {
      period: { month, year },
      employeeCount: queue.length,
      summary,
      totals: { totalDebit: totalCash, totalCredit: totalCash },
      employees,
      voucherType,
      voucherPrefix,
    };
  }

  /**
   * Cash disburse ALL accrued cash legs in a period as ONE journal:
   *   - One DEBIT per employee (Salary Payable)
   *   - One CREDIT on Cash-in-Hand
   */
  async payCashForPeriod(
    month: number,
    year: number,
    companyKey?: number,
    paidBy?: string,
    body: Record<string, any> = {},
  ) {
    const rows = await this.repo.getPendingByPeriod(
      month,
      year,
      false,
      companyKey,
      undefined,
      undefined,
      'ACCRUED',
    );

    const queue = rows.filter((s) => {
      return (
        this.resolveCashAmount(s) > 0 &&
        !!s.accounting_posted &&
        !s.cash_paid
      );
    });

    if (!queue.length) {
      return { success: 0, failed: 0, total: 0, results: [] };
    }

    const cashAccountId =
      body.cashAccountId != null
        ? Number(body.cashAccountId)
        : body.bankAccountId != null
          ? Number(body.bankAccountId) // allow reuse of same field name from modal
          : undefined;

    let totalCash = 0;
    const employeePaymentLines: Array<{
      salary: any;
      employeeKey: number;
      amount: number;
      description: string;
    }> = [];

    for (const s of queue) {
      const amount = this.resolveCashAmount(s);
      if (amount <= 0) continue;
      totalCash += amount;
      employeePaymentLines.push({
        salary: s,
        employeeKey: Number(s.employee_id),
        amount,
        description: `Salary payable (cash) — ${s.employee_name} (${s.employee_code})`,
      });
    }

    if (!employeePaymentLines.length) {
      return { success: 0, failed: 0, total: queue.length, results: [] };
    }

    const companyId = Number(queue[0].company_key) || 1;
    const referenceNo = `SALCASH-${year}-${String(month).padStart(2, '0')}`;

    const aggregateContext: PostingContext = {
      reference_id: 0,
      reference_no: referenceNo,
      reference_type: 'SALARY_PAYMENT',
      company_key: String(companyId),
      company_id: companyId,
      amount: totalCash,
      net_amount: totalCash,
      payment_mode: 'CASH',
      bank_account_id: cashAccountId, // posting engine resolves CASH_OR_BANK from mode + id
      currency: 'BIF',
      exchange_rate: 1,
      narration:
        (body.narration && String(body.narration).trim()) ||
        `Cash salary payment — ${month}/${year} (${employeePaymentLines.length} employees)` +
          (paidBy ? ` — Paid by ${paidBy}` : ''),
      description: `Cash salary payment ${month}/${year}`,
    };

    const employeeLinesForPosting = employeePaymentLines.map((e) => ({
      employeeKey: e.employeeKey,
      amount: e.amount,
      description: e.description,
    }));

    let result: PostingResult;

    try {
      result = await this.eventPostingService.postBatchAccrual(
        'SALARY_PAYMENT',
        aggregateContext,
        employeeLinesForPosting,
      );
    } catch (e: any) {
      const errorMessage = e.message || 'Batch cash payment posting failed';
      this.logger.error(`Batch cash payment failed: ${errorMessage}`, e.stack);
      return {
        success: 0,
        failed: employeePaymentLines.length,
        total: employeePaymentLines.length,
        results: employeePaymentLines.map((e) => ({
          salaryId: e.salary.salary_id,
          status: 'FAILED',
          error: errorMessage,
        })),
      };
    }

    if (result.status !== 'SUCCESS' || !result.journalEntryId) {
      const errMsg = `Batch cash payment failed: ${JSON.stringify(result)}`;
      this.logger.error(errMsg);
      return {
        success: 0,
        failed: employeePaymentLines.length,
        total: employeePaymentLines.length,
        results: employeePaymentLines.map((e) => ({
          salaryId: e.salary.salary_id,
          status: 'FAILED',
          error: errMsg,
        })),
      };
    }

    const journalEntryId = result.journalEntryId;
    const voucherNumber = result.voucherNumber;

    const results: any[] = [];
    let success = 0;
    let failed = 0;

    for (const emp of employeePaymentLines) {
      try {
        await this.repo.markCashPaymentPosted(
          Number(emp.salary.salary_id),
          journalEntryId,
          { voucherNo: voucherNumber, paidBy },
        );
        results.push({
          salaryId: emp.salary.salary_id,
          status: 'SUCCESS',
          journalEntryId,
          voucherNumber,
          amount: emp.amount,
        });
        success++;
      } catch (e: any) {
        this.logger.error(
          `markCashPaymentPosted failed salary_id=${emp.salary.salary_id}: ${e.message}`,
        );
        results.push({
          salaryId: emp.salary.salary_id,
          status: 'FAILED',
          error: e.message,
          journalEntryId,
        });
        failed++;
      }
    }

    return {
      success,
      failed,
      total: employeePaymentLines.length,
      journalEntryId,
      voucherNumber,
      results,
    };
  }
}