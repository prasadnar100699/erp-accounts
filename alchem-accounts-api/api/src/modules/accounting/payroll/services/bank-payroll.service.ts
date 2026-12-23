// src/modules/accounting/payroll/services/bank-payroll.service.ts
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SalarySyncRepository } from '../repositories/salary-sync.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { getBusinessToday } from '../../../../common/date/business-date.util';

@Injectable()
export class BankPayrollService {
  private readonly logger = new Logger(BankPayrollService.name);

  constructor(
    private readonly repo: SalarySyncRepository,
    private readonly eventPostingService: EventPostingService,
    @InjectDataSource() private readonly accountsDs: DataSource,
  ) {}

  async getBankEntries(
    search?: string,
    status?: string,
    companyKey?: number,
  ) {
    return this.repo.getBankEntries(search, status, companyKey);
  }

  async getPreview(salaryId: number, companyKey?: number) {
    const s = await this.repo.getById(salaryId, companyKey);
    if (!s) throw new NotFoundException(`Salary ${salaryId} not found`);

    const amount = this.resolveBankAmount(s);
    if (amount <= 0) {
      throw new BadRequestException(
        `Salary ${salaryId} has no bank transfer amount`,
      );
    }

    // Preview only — same event the pay path uses
    const context: PostingContext = this.buildPaymentContext(s, amount, undefined);

    // If you expose previewBatch / previewEvent, use it; otherwise mirror cash preview shape
    return {
      salary_id: salaryId,
      employee_name: s.employee_name,
      employee_code: s.employee_code,
      salary_month: s.salary_month,
      salary_year: s.salary_year,
      bank_amount: amount,
      accounting_posted: !!s.accounting_posted,
      bank_paid: !!s.bank_paid,
      payment_mode: 'BANK',
      narration: context.narration,
    };
  }

  async createBankPayrollPayment(
    salaryId: number,
    companyKey: number | undefined,
    paidBy: string,
    body: Record<string, any> = {},
  ) {
    const s = await this.repo.getById(salaryId, companyKey);
    if (!s) throw new NotFoundException(`Salary ${salaryId} not found`);

    if (!s.accounting_posted) {
      throw new BadRequestException(
        `Salary ${salaryId} must be accrued before bank payment`,
      );
    }
    if (s.bank_paid) {
      throw new BadRequestException(
        `Salary ${salaryId} bank portion is already paid`,
      );
    }

    const amount = Number(body.amount ?? this.resolveBankAmount(s));
    if (amount <= 0) {
      throw new BadRequestException(
        `Salary ${salaryId} has no bank amount to pay`,
      );
    }

    // Optional override from modal (Cr line = bank ledger)
    const bankAccountId =
      body.bankAccountId != null
        ? Number(body.bankAccountId)
        : undefined;

    const context = this.buildPaymentContext(
      s,
      amount,
      paidBy,
      bankAccountId,
      body.narration,
      body.date,
    );

    // Custom lines from modal are accepted for validation / audit only when present.
    // Actual GL accounts still come from SALARY_PAYMENT mapping + dynamic sources.
    if (Array.isArray(body.lines) && body.lines.length >= 2) {
      const unbalanced = this.linesUnbalanced(body.lines);
      if (unbalanced) {
        throw new BadRequestException(
          'Bank payment lines are out of balance',
        );
      }
      // Prefer bank account from first credit line if not already set
      if (!context.bank_account_id) {
        const cr = body.lines.find(
          (l: any) => Number(l.credit || 0) > 0 && l.account_id,
        );
        if (cr) context.bank_account_id = Number(cr.account_id);
      }
    }

    const result = await this.eventPostingService.postEvent(
      'SALARY_PAYMENT',
      context,
    );

    if (result.status !== 'SUCCESS' || !result.journalEntryId) {
      throw new BadRequestException(
        `Bank payroll payment failed: ${JSON.stringify(result)}`,
      );
    }

    await this.repo.markBankPaymentPosted(salaryId, result.journalEntryId, {
      voucherNo: result.voucherNumber,
      paidBy,
    });

    return {
      salaryId,
      status: 'SUCCESS' as const,
      journalEntryId: result.journalEntryId,
      voucherNumber: result.voucherNumber,
      employeeName: s.employee_name,
      employeeCode: s.employee_code,
      salaryMonth: s.salary_month,
      salaryYear: s.salary_year,
      amount,
      paymentMode: 'BANK' as const,
      paidBy: paidBy ?? null,
      paymentDate:
        body.date || getBusinessToday(),
    };
  }

  private buildPaymentContext(
    s: any,
    amount: number,
    paidBy?: string,
    bankAccountId?: number,
    narration?: string,
    date?: string,
  ): PostingContext {
    const period = `${s.salary_month}/${s.salary_year}`;
    return {
      reference_id: Number(s.salary_id),
      reference_no: `SALBANK-${s.employee_code}-${s.salary_month}-${s.salary_year}`,
      reference_type: 'SALARY_PAYMENT',
      employee_key: Number(s.employee_id),
      company_key: String(s.company_key),
      company_id: Number(s.company_key) || 1,
      amount,
      payment_mode: 'BANK',
      // Used by AccountResolverService CASH_OR_BANK_LEDGER → resolveBankAccount
      bank_account_id: bankAccountId,
      currency: 'BIF',
      exchange_rate: 1,
      narration:
        (narration && String(narration).trim()) ||
        `Bank salary payment — ${s.employee_name} (${period})` +
          (paidBy ? ` — Paid by ${paidBy}` : ''),
      description: `Bank salary payment ${s.employee_name} ${period}`,
      ...(date ? { receipt_date: date } : {}),
    };
  }

  private resolveBankAmount(s: any): number {
    const bank = Number(s.bank_transfer || 0);
    if (bank > 0) return bank;

    if (Number(s.cash_payment || 0) > 0) return 0;

    const mode = String(s.payment_mode || '').toUpperCase();
    const payable = Number(s.rounded_salary ?? s.net_salary ?? 0);
    return payable > 0 && (mode === 'ONLINE' || mode === 'BANK' || mode === '')
      ? payable
      : 0;
  }

  private linesUnbalanced(
    lines: Array<{ debit?: number; credit?: number }>,
  ): boolean {
    let dr = 0;
    let cr = 0;
    for (const l of lines) {
      dr += Number(l.debit || 0);
      cr += Number(l.credit || 0);
    }
    return Math.abs(dr - cr) > 0.01;
  }

  async getBankPeriodsSummary(companyKey?: number) {
    return this.repo.getBankPeriodsSummary(companyKey);
  }
}