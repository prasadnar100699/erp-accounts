// src/modules/accounting/payroll/services/cash-payroll.service.ts
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { SalarySyncRepository } from '../repositories/salary-sync.repository';
import { SalarySyncService } from './salary-sync.service';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';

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

@Injectable()
export class CashPayrollService {
  constructor(
    private readonly repo: SalarySyncRepository,
    private readonly salarySyncService: SalarySyncService,
    private readonly eventPostingService: EventPostingService,
    @InjectDataSource() private readonly accountsDs: DataSource,
  ) {}

  async getCashEntries(
    search?: string,
    status?: string,
    companyKey?: number,
    ): Promise<CashPayrollRow[]> {
    const rows = await this.repo.getCashEntries(search, status, companyKey);

    return rows.map((r) => {
        const cashStatus =
        r.cash_payment_status ??
        (r.cash_paid ? 'PAID' : r.payment_status === 'PAID' ? 'PAID' : r.payment_status);

        return {
        salary_id: r.salary_id,
        employee_id: r.employee_id,
        employee_code: r.employee_code,
        employee_name: r.employee_name,
        salary_month: r.salary_month,
        salary_year: r.salary_year,
        cash_amount: Number(r.cash_amount ?? r.cash_payment ?? r.rounded_salary ?? r.net_salary ?? 0),

        accounting_posted: !!r.accounting_posted,
        journal_entry_id: r.journal_entry_id ?? null,

        payment_status: cashStatus,                                    // "PAID" once cash is done
        payment_journal_entry_id: r.cash_journal_entry_id ?? r.payment_journal_entry_id ?? null,

        // optional but useful for Print / Download
        cash_voucher_no: r.cash_voucher_no ?? null,
        cash_paid_at: r.cash_paid_at ?? null,
        cash_paid: !!r.cash_paid,
        };
    });
  }

  getPreview(salaryId: number, companyKey?: number) {
    return this.salarySyncService.getAccountingPreview(salaryId, companyKey);
  }

  /**
   * Cashier-only cash disbursement (not bank).
   * Amount = cash_payment, or full payable if pure cash.
   */
  async createCashPayrollPayment(
    salaryId: number,
    companyKey?: number,
    cashierName?: string,
  ) {
    const s = await this.repo.getById(salaryId, companyKey);
    if (!s) throw new NotFoundException(`Salary run ${salaryId} not found`);
    if (!s.accounting_posted) {
      throw new BadRequestException(
        `Salary ${salaryId} must be accrued in Payroll before cash disbursement`,
      );
    }
    if (s.payment_status === 'PAID' || s.cash_paid) {
      throw new BadRequestException(`Salary ${salaryId} cash already paid`);
    }

    const cashAmt = Number(s.cash_payment || 0);
    const fullPayable = Number(s.rounded_salary ?? s.net_salary ?? 0);
    const amount = cashAmt > 0 ? cashAmt : fullPayable;

    if (amount <= 0) {
      throw new BadRequestException(`Salary ${salaryId} has zero cash amount`);
    }

    const isCash =
      cashAmt > 0 ||
      (String(s.payment_mode || '').toUpperCase() === 'CASH' &&
        Number(s.bank_transfer || 0) <= 0);
    if (!isCash) {
      throw new BadRequestException(
        `Salary ${salaryId} is not a cash payroll entry`,
      );
    }

    const cashAccountId = await this.resolveCashInHandId();

    const context: PostingContext = {
      reference_id: salaryId,
      reference_no: `SALCASH-${s.employee_code}-${s.salary_month}-${s.salary_year}`,
      reference_type: 'SALARY_PAYMENT',
      employee_key: Number(s.employee_id),
      company_key: String(s.company_key),
      company_id: Number(s.company_key) || 1,
      amount,
      payment_mode: 'CASH',
      cash_account_id: cashAccountId,
      currency: 'BIF',
      exchange_rate: 1,
      narration:
        `Cash salary payment — ${s.employee_name} (${s.salary_month}/${s.salary_year})` +
        (cashierName ? ` — Cashier: ${cashierName}` : ''),
    };

    const result = await this.eventPostingService.postEvent(
      'SALARY_PAYMENT',
      context,
    );

    if (result.status !== 'SUCCESS' || !result.journalEntryId) {
      throw new BadRequestException(
        `Cash payroll payment failed: ${JSON.stringify(result)}`,
      );
    }

    await this.repo.markCashPaymentPosted(salaryId, result.journalEntryId, {
      voucherNo: result.voucherNumber,
      cashierName,
      cashAccountId,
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
      paymentMode: 'CASH',
      cashierName: cashierName ?? null,
      paymentDate: new Date().toISOString().slice(0, 10),
    };
  }

  private async resolveCashInHandId(): Promise<number> {
    const rows = await this.accountsDs.query(
      `SELECT id FROM chart_of_accounts
       WHERE code = '1110' AND IFNULL(allow_posting, 1) = 1
       LIMIT 1`,
    );
    if (rows?.[0]?.id) return Number(rows[0].id);
    return 5;
  }
}