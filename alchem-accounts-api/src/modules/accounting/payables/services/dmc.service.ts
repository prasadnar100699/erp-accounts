// src/modules/accounting/payables/services/dmc.service.ts
import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { DmcRepository } from '../repositories/dmc.repository';
import { BookDmcExpenseDto } from '../dto/dmc/book-dmc-expense.dto';
import { AllocateDmcCashDto } from '../dto/dmc/allocate-dmc-cash.dto';
import { VoucherService } from '../../voucher/services/voucher.service';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';

const toNumberOrNull = (value: unknown): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

@Injectable()
export class DmcService {
  constructor(
    private readonly repo: DmcRepository,
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
    private readonly voucherService: VoucherService,
    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  async getList(companyKey?: number) {
    const rows = await this.repo.findDmcs(companyKey);
    return this.mapRows(rows);
  }

  async getDetail(dmcId: number) {
    const header = await this.repo.findById(dmcId);
    if (!header) {
      throw new NotFoundException(`DMC ${dmcId} not found`);
    }

    const [details, acc] = await Promise.all([
      this.repo.findDetails(dmcId),
      this.repo.findAccountingByDmcId(dmcId).catch(() => null),
    ]);

    return {
      ...this.mapSingle(header, acc),
      lines: details.map((d) => ({
        dmctaxDetailId: Number(d.dmctax_detail_id),
        amount: d.amount != null ? Number(d.amount) : null,
        companyKey: toNumberOrNull(d.company_key),
        dmcTaxId: toNumberOrNull(d.dmc_tax_id),
        userId: toNumberOrNull(d.user_id),
        dmcId: Number(d.dmc_id),
        reimbursable: !!d.reimbursable,
      })),
    };
  }

  private async mapRows(rows: any[]) {
    const dmcIds = rows.map((r) => Number(r.dmcid)).filter(Boolean);

    let accountingMap = new Map<number, any>();

    if (dmcIds.length) {
      const accountingRows = await this.repo
        .findAccountingByDmcIds(dmcIds)
        .catch(() => []);

      accountingMap = new Map(
        (accountingRows as any[]).map((a) => [Number(a.dmc_id), a]),
      );
    }

    return rows.map((row) => {
      const dmcId = Number(row.dmcid);
      const acc = accountingMap.get(dmcId);

      return this.mapSingle(row, acc);
    });
  }

  private mapSingle(row: any, acc?: any) {
    // ─────────────────────────────────────────────────────────────
    // Accounting states
    // ─────────────────────────────────────────────────────────────
    const dmcBooked = !!acc?.expense_journal_entry_id;
    const dmcAllocated = !!acc?.allocation_journal_entry_id;
    const reimbursementBooked =
      !!acc?.reimbursement_journal_entry_id;
    // ─────────────────────────────────────────────────────────────
    // Overall accounting status
    // ─────────────────────────────────────────────────────────────
    let accountingStatus = 'NOT_BOOKED';
    if (dmcBooked && !dmcAllocated) {
      accountingStatus = 'EXPENSE_BOOKED';
    }
    if (dmcBooked && dmcAllocated) {
      accountingStatus = 'PAYMENT_ALLOCATED';
    }
    if (dmcBooked && dmcAllocated && reimbursementBooked) {
      accountingStatus = 'REIMBURSED';
    }

    // ─────────────────────────────────────────────────────────────
    // Return normalized DMC record
    // ─────────────────────────────────────────────────────────────
    return {
      // ─────────────────────────────
      // DMC information
      // ─────────────────────────────
      dmcId: Number(row.dmcid),
      dmcNumber:
        row.dmc_number ??
        row.dmcnumber ??
        null,
      dmcDate: row.dmc_date,
      entryDate: row.entry_date,
      chequeDate: row.cheque_date,
      chequeNumber: row.cheque_number,
      companyKey: toNumberOrNull(row.company_key),
      invoiceKey: toNumberOrNull(row.invoice_key),
      modeOfPayment: row.mode_of_payment,
      totalAmount:
        row.total_amount != null
          ? Number(row.total_amount)
          : null,
      userId: toNumberOrNull(row.user_id),
      voucherNumber: row.voucher_number,
      bankKey: toNumberOrNull(row.bank_key),
      paymentPurpose: row.payment_purpose,
      supplementDmcAmount:
        row.supplement_dmc_amount != null
          ? Number(row.supplement_dmc_amount)
          : null,
      // ─────────────────────────────
      // Reimbursement information
      // ─────────────────────────────
      globalReimbursable: !!row.global_reimbursable,
      amountReturnDate: row.amount_return_date,
      bankReturn: toNumberOrNull(row.bank_return),
      reimbursableAmount:
        row.reimbursable_amount != null
          ? Number(row.reimbursable_amount)
          : 0,
      reimbursementStatus:
        row.reimbursement_status ??
        'No Reimbursable',
      // ─────────────────────────────
      // Expense JV
      // ─────────────────────────────
      dmcBooked,
      dmcExpenseVoucherNumber:
        acc?.expense_voucher_number ??
        null,
      dmcJournalEntryId:
        acc?.expense_journal_entry_id != null
          ? Number(acc.expense_journal_entry_id)
          : null,
      dmcExpenseBookedAt:
        acc?.expense_booked_at ??
        null,
      // ─────────────────────────────
      // Payment / Allocation JV
      // ─────────────────────────────
      dmcAllocated,
      dmcAllocationVoucherNumber:
        acc?.allocation_voucher_number ??
        null,
      dmcAllocationJournalEntryId:
        acc?.allocation_journal_entry_id != null
          ? Number(acc.allocation_journal_entry_id)
          : null,
      dmcAllocationBookedAt:
        acc?.allocation_booked_at ??
        null,
      paymentId:
        acc?.payment_id != null
          ? Number(acc.payment_id)
          : null,

      // ─────────────────────────────
      // Reimbursement JV
      // ─────────────────────────────
      reimbursementBooked,
      reimbursementVoucherNumber:
        acc?.reimbursement_voucher_number ??
        null,
      reimbursementJournalEntryId:
        acc?.reimbursement_journal_entry_id != null
          ? Number(acc.reimbursement_journal_entry_id)
          : null,
      reimbursementBookedAt:
        acc?.reimbursement_booked_at ??
        null,
      reimbursementAmount:
        acc?.reimbursement_amount != null
          ? Number(acc.reimbursement_amount)
          : null,

      // ─────────────────────────────
      // Overall accounting state
      // ─────────────────────────────
      accountingStatus,
    };
  }

  async bookExpense(dto: BookDmcExpenseDto, userId: number) {
    const header = await this.repo.findById(dto.dmc_id);
    if (!header) {
      throw new NotFoundException(`DMC ${dto.dmc_id} not found`);
    }

    const mode = dto.mode === 'reimbursement' ? 'reimbursement' : 'expense';
    const existing = await this.repo.findAccountingByDmcId(dto.dmc_id);

    // ─── Reimbursement JV path ───────────────────────────────────────────
    if (mode === 'reimbursement') {
      if (existing?.reimbursement_journal_entry_id) {
        return {
          success: false,
          already_booked: true,
          message: 'Reimbursement journal voucher already booked',
          dmc_id: dto.dmc_id,
          journal_entry_id: Number(existing.reimbursement_journal_entry_id),
          voucher_number: existing.reimbursement_voucher_number,
        };
      }

      // Prefer expense booked first (optional business rule — keep if desired)
      if (!existing?.expense_journal_entry_id) {
        throw new BadRequestException(
          'Book the DMC expense before creating the reimbursable journal voucher',
        );
      }

      if (!dto.lines || dto.lines.length < 2) {
        throw new BadRequestException('At least two journal lines are required');
      }

      // Use reimbursable amount (from detail aggregate / total_reimbursable flag)
      let amount = Number(header.reimbursable_amount ?? 0);
      if (amount <= 0) {
        // Fallback: compute from header if findById already embeds it
        amount = Number(header.total_reimbursable === 1 || header.total_reimbursable === true
          ? header.total_amount ?? 0
          : header.reimbursable_amount ?? 0);
      }
      if (amount <= 0) {
        throw new BadRequestException('DMC has zero reimbursable amount');
      }

      await this.fiscalPeriodService.validateFiscalPeriod(dto.fiscal_period_id);

      const totalDebit = dto.lines.reduce(
        (s, l) => s + Number(l.debit || 0),
        0,
      );
      const totalCredit = dto.lines.reduce(
        (s, l) => s + Number(l.credit || 0),
        0,
      );
      if (Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new BadRequestException('Debit and credit totals must match');
      }
      if (Math.abs(totalDebit - amount) > 0.01) {
        throw new BadRequestException(
          `Journal total must equal reimbursable amount ${amount.toFixed(2)}`,
        );
      }

      const journal = await this.voucherService.createManualJournal({
        date: dto.date,
        fiscal_period_id: dto.fiscal_period_id,
        narration: dto.narration,
        reference:
          dto.reference ||
          header.dmc_number ||
          header.voucher_number ||
          `DMC-REIMB-${dto.dmc_id}`,
        lines: dto.lines.map((l) => ({
          account_id: l.account_id,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          line_narration: l.line_narration,
        })),
        voucher_type: 'JOURNAL',
      });

      const posted = await this.voucherService.postVoucher(
        journal.voucher_number,
        { user_id: userId },
      );

      const queryRunner = this.accountsDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();
      try {
        await this.repo.upsertReimbursementBooking(
          {
            dmc_id: dto.dmc_id,
            company_key:
              header.company_key != null ? Number(header.company_key) : null,
            reimbursement_journal_entry_id: Number(posted.journal_id),
            reimbursement_voucher_number: String(posted.voucher_number),
            reimbursement_amount: amount,
          },
          queryRunner,
        );
        await queryRunner.commitTransaction();
      } catch (e) {
        await queryRunner.rollbackTransaction();
        throw e;
      } finally {
        await queryRunner.release();
      }

      return {
        success: true,
        message: 'DMC reimbursement journal voucher posted',
        dmc_id: dto.dmc_id,
        journal_entry_id: Number(posted.journal_id),
        voucher_number: posted.voucher_number,
        reimbursement_booked: true,
      };
    }

    // ─── Expense JV path (existing behaviour) ────────────────────────────
    if (existing?.expense_journal_entry_id) {
      return {
        success: false,
        already_booked: true,
        message: 'Importation Expenses already booked',
        dmc_id: dto.dmc_id,
        journal_entry_id: Number(existing.expense_journal_entry_id),
        voucher_number: existing.expense_voucher_number,
      };
    }

    if (!dto.lines || dto.lines.length < 2) {
      throw new BadRequestException('At least two journal lines are required');
    }

    const amount = Number(header.total_amount ?? 0);
    if (amount <= 0) {
      throw new BadRequestException('DMC has zero/negative amount');
    }

    await this.fiscalPeriodService.validateFiscalPeriod(dto.fiscal_period_id);

    const totalDebit = dto.lines.reduce(
      (s, l) => s + Number(l.debit || 0),
      0,
    );
    const totalCredit = dto.lines.reduce(
      (s, l) => s + Number(l.credit || 0),
      0,
    );
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Debit and credit totals must match');
    }
    if (Math.abs(totalDebit - amount) > 0.01) {
      throw new BadRequestException(
        `Journal total must equal DMC amount ${amount.toFixed(2)}`,
      );
    }

    const journal = await this.voucherService.createManualJournal({
      date: dto.date,
      fiscal_period_id: dto.fiscal_period_id,
      narration: dto.narration,
      reference:
        dto.reference ||
        header.dmc_number ||
        header.voucher_number ||
        `DMC-${dto.dmc_id}`,
      lines: dto.lines.map((l) => ({
        account_id: l.account_id,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        line_narration: l.line_narration,
      })),
      voucher_type: 'JOURNAL',
    });

    const posted = await this.voucherService.postVoucher(
      journal.voucher_number,
      { user_id: userId },
    );

    const queryRunner = this.accountsDataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      await this.repo.upsertExpenseBooking(
        {
          dmc_id: dto.dmc_id,
          company_key:
            header.company_key != null ? Number(header.company_key) : null,
          expense_journal_entry_id: Number(posted.journal_id),
          expense_voucher_number: String(posted.voucher_number),
        },
        queryRunner,
      );
      await queryRunner.commitTransaction();
    } catch (e) {
      await queryRunner.rollbackTransaction();
      throw e;
    } finally {
      await queryRunner.release();
    }

    return {
      success: true,
      message: 'DMC expense booked to ledger',
      dmc_id: dto.dmc_id,
      journal_entry_id: Number(posted.journal_id),
      voucher_number: posted.voucher_number,
      dmc_booked: true,
    };
  }

  async allocateCash(dto: AllocateDmcCashDto, userId: number) {
    const header = await this.repo.findById(dto.dmc_id);
    if (!header) {
      throw new NotFoundException(`DMC ${dto.dmc_id} not found`);
    }

    const existing = await this.repo.findAccountingByDmcId(dto.dmc_id);

    // The expense liability must be booked before cash can be allocated
    // against it — mirrors how you can't pay a bill that was never booked.
    if (!existing?.expense_journal_entry_id) {
      throw new BadRequestException(
        'DMC expense must be booked before cash can be allocated',
      );
    }

    if (existing?.allocation_journal_entry_id) {
      return {
        success: false,
        already_allocated: true,
        message: 'DMC cash already allocated',
        dmc_id: dto.dmc_id,
        journal_entry_id: Number(existing.allocation_journal_entry_id),
        voucher_number: existing.allocation_voucher_number,
        payment_id:
          existing.payment_id != null ? Number(existing.payment_id) : null,
      };
    }

    if (!dto.lines || dto.lines.length < 2) {
      throw new BadRequestException('At least two journal lines are required');
    }

    const amount = Number(header.total_amount ?? 0);
    if (amount <= 0) {
      throw new BadRequestException('DMC has zero/negative amount');
    }

    await this.fiscalPeriodService.validateFiscalPeriod(dto.fiscal_period_id);

    const totalDebit = dto.lines.reduce(
      (s, l) => s + Number(l.debit || 0),
      0,
    );
    const totalCredit = dto.lines.reduce(
      (s, l) => s + Number(l.credit || 0),
      0,
    );
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Debit and credit totals must match');
    }
    if (Math.abs(totalDebit - amount) > 0.01) {
      throw new BadRequestException(
        `Allocation total must equal DMC amount ${amount.toFixed(2)}`,
      );
    }

    const journal = await this.voucherService.createManualJournal({
      date: dto.date,
      fiscal_period_id: dto.fiscal_period_id,
      narration:
        dto.narration ||
        `Cash allocation for DMC ${header.dmc_number ?? dto.dmc_id}`,
      reference:
        dto.reference ||
        header.cheque_number ||
        header.dmc_number ||
        `DMC-ALLOC-${dto.dmc_id}`,
      lines: dto.lines.map((l) => ({
        account_id: l.account_id,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        line_narration: l.line_narration,
      })),
      voucher_type: 'JOURNAL',
    });

    const posted = await this.voucherService.postVoucher(
      journal.voucher_number,
      { user_id: userId },
    );

    const queryRunner = this.accountsDataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();
    try {
      await this.repo.upsertAllocationBooking(
        {
          dmc_id: dto.dmc_id,
          company_key:
            header.company_key != null ? Number(header.company_key) : null,
          allocation_journal_entry_id: Number(posted.journal_id),
          allocation_voucher_number: String(posted.voucher_number),
          payment_id: dto.payment_id ?? null,
        },
        queryRunner,
      );
      await queryRunner.commitTransaction();
    } catch (e) {
      await queryRunner.rollbackTransaction();
      throw e;
    } finally {
      await queryRunner.release();
    }

    return {
      success: true,
      message: 'DMC cash allocated to ledger',
      dmc_id: dto.dmc_id,
      journal_entry_id: Number(posted.journal_id),
      voucher_number: posted.voucher_number,
      payment_id: dto.payment_id ?? null,
      dmc_allocated: true,
    };
  }

  async checkPaymentExists(dmcId: number) {
    const acc = await this.repo.findAccountingByDmcId(dmcId).catch(() => null);
    return {
      exists: !!acc?.payment_id || !!acc?.allocation_journal_entry_id,
      payment_id: acc?.payment_id != null ? Number(acc.payment_id) : null,
    };
  }

  async generateVoucherPdf(dmcId: number) {
    const header = await this.repo.findById(dmcId);
    if (!header) {
      throw new NotFoundException(`DMC ${dmcId} not found`);
    }
    throw new BadRequestException('DMC voucher PDF not implemented yet');
  }
}