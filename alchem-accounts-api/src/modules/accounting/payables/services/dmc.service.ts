// src/modules/accounting/payables/services/dmc.service.ts
import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Logger,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { DmcRepository } from '../repositories/dmc.repository';
import { BookDmcExpenseDto } from '../dto/dmc/book-dmc-expense.dto';
import { AllocateDmcCashDto } from '../dto/dmc/allocate-dmc-cash.dto';
import { VoucherService } from '../../voucher/services/voucher.service';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { CashTransactionRepository } from '../../cashier/repositories/cash-transaction.repository';
import { CreateDmcCashPaymentDto } from '../dto/dmc/create-dmc-cash-payment.dto';
import { PostingService } from '../../voucher/services/posting.service';
import { fetchUserNames } from '../../../../common/utils/user-key.util';
import { DmcFilterDto } from '../dto/filters/dmc-filter.dto';
import { assertDateRange, toBit } from '../utils/filter.util';
import { getBusinessToday } from '../../../../common/date/business-date.util';


const toNumberOrNull = (value: unknown): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

@Injectable()
export class DmcService {
  private readonly logger = new Logger(DmcService.name);
  constructor(
    private readonly repo: DmcRepository,
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
    private readonly voucherService: VoucherService,
    private readonly postingService: PostingService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly cashTxRepo: CashTransactionRepository,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  async getFilterOptions(companyKey?: number) {
    return this.repo.findFilterOptions(companyKey);
  }

  async getList(companyKey?: number, filters: DmcFilterDto = {}) {
    assertDateRange(filters.date_from, filters.date_to);
    const rows = await this.repo.findDmcs(companyKey, filters);
    const items = await this.mapRows(rows);
    return items.filter((item) => this.matchesComputedFilters(item, filters));
  }

  private matchesComputedFilters(
    item: {
      reimbursementStatus: string;
      accountingStatus: string;
      modeOfPayment?: string | null;
      dmcAllocated: boolean;
      paymentId: number | null;
      cashPaid: boolean;
    },
    filters: DmcFilterDto,
  ): boolean {
    if (
      filters.reimbursement_status &&
      item.reimbursementStatus !== filters.reimbursement_status
    ) {
      return false;
    }

    const isCash =
      String(item.modeOfPayment ?? '').trim().toUpperCase() === 'CASH';

    if (
      filters.accounting_status &&
      !isCash &&
      item.accountingStatus !== filters.accounting_status
    ) {
      return false;
    }

    if (filters.cash_status && isCash) {
      // Same rule as the UI's cash status tag.
      const cashStatus =
        item.dmcAllocated || Number(item.paymentId ?? 0) > 0
          ? 'PAID'
          : item.cashPaid
            ? 'CASH_PAID'
            : 'NOT_PAID';
      if (cashStatus !== filters.cash_status) return false;
    }

    return true;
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
        reimbursable: toBit(d.reimbursable),
      })),
    };
  }

  private async mapRows(rows: any[]) {
    const dmcIds = rows.map((r) => Number(r.dmcid)).filter(Boolean);

    let accountingMap = new Map<number, any>();
    let cashMap = new Map<number, any>();

    if (dmcIds.length) {
      const [accountingRows, cashRows] = await Promise.all([
        this.repo.findAccountingByDmcIds(dmcIds).catch(() => []),
        this.repo.findCashTransactionsByDmcIds(dmcIds).catch(() => []),
      ]);

      const cashRowsWithNames = cashRows as Array<{
        source_id: number | string;
        paid_by: number | string | null;
      }>;
      const names = await fetchUserNames(
        this.usersDs,
        cashRowsWithNames.map((cash) => cash.paid_by),
      );
      const namedCashRows = cashRowsWithNames.map((cash) => ({
        ...cash,
        paid_by_name:
          cash.paid_by != null ? names.get(Number(cash.paid_by)) ?? null : null,
      }));

      accountingMap = new Map(
        (accountingRows as any[]).map((a) => [Number(a.dmc_id), a]),
      );
      for (const c of namedCashRows) {
        const k = Number(c.source_id);
        if (!cashMap.has(k)) cashMap.set(k, c); // newest wins
      }
    }

    return rows.map((row) => {
      const dmcId = Number(row.dmcid);
      return this.mapSingle(row, accountingMap.get(dmcId), cashMap.get(dmcId));
    });
  }

  private mapSingle(row: any, acc?: any, cash?: any) {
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
      globalReimbursable: toBit(
        row.global_reimbursable ?? row.total_reimbursable,
      ),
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

      cashPaid: !!cash,
      cashTransactionId: cash?.id != null ? Number(cash.id) : null,
      cashPaidDate: cash?.payment_date ?? null,
      cashPaidByName: cash?.paid_by_name ?? null,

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

        // Bank/cheque DMC → BANK_PAYMENT (BP); Cash DMC → CASH_PAYMENT (CP)
    const isCashDmc =
      String(header.mode_of_payment ?? '').trim().toUpperCase() === 'CASH';
    const voucherType = isCashDmc ? 'CASH_PAYMENT' : 'BANK_PAYMENT';
    const voucherLabel = isCashDmc ? 'Cash Payment' : 'Bank Payment';

    let journal: { id: number; voucher_number: string } | undefined;
    try {
      journal = await this.voucherService.createManualJournal({
        date: dto.date,
        fiscal_period_id: dto.fiscal_period_id,
        narration:
          dto.narration ||
          `${voucherLabel} for DMC ${header.dmc_number ?? dto.dmc_id}`,
        reference:
          dto.reference ||
          header.cheque_number ||
          header.dmc_number ||
          `DMC-PAYMENT-${dto.dmc_id}`,
        lines: dto.lines.map((l) => ({
          account_id: l.account_id,
          debit: Number(l.debit || 0),
          credit: Number(l.credit || 0),
          line_narration: l.line_narration,
        })),
        voucher_type: voucherType,
      });

      await this.postingService.postJournal(journal.id, userId);
    } catch (e) {
      if (journal?.id) {
        await this.voucherService
          .deleteVoucher(journal.id)
          .catch((err) =>
            this.logger.warn(
              `Cleanup of draft journal ${journal!.id} failed: ${err?.message}`,
            ),
          );
      }
      throw e;
    }

    const posted = {
      journal_id: journal.id,
      voucher_number: journal.voucher_number,
    };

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
      message: `DMC ${voucherLabel} voucher posted`,
      dmc_id: dto.dmc_id,
      journal_entry_id: Number(posted.journal_id),
      voucher_number: posted.voucher_number,
      voucher_type: voucherType,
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

  async createCashPayment(dto: CreateDmcCashPaymentDto, userId: number) {
    const header = await this.repo.findById(dto.dmc_id);
    if (!header) {
      throw new NotFoundException(`DMC ${dto.dmc_id} not found`);
    }

    const mode = String(header.mode_of_payment ?? '').trim().toUpperCase();
    if (mode !== 'CASH') {
      throw new BadRequestException(
        'Only CASH mode DMC can be confirmed here. Use allocate-cash for bank/cheque.',
      );
    }

    const existingCash = await this.repo.findCashTransactionByDmcId(dto.dmc_id);
    if (existingCash) {
      throw new ConflictException('Cash payment already recorded for this DMC');
    }

    // Optional: block if allocation already posted
    const acc = await this.repo.findAccountingByDmcId(dto.dmc_id).catch(() => null);
    if (acc?.allocation_journal_entry_id) {
      throw new ConflictException('DMC cash already allocated to ledger');
    }

    const amount = Number(header.total_amount ?? 0);
    if (amount <= 0) {
      throw new BadRequestException('DMC has zero/negative amount');
    }

    let ledgerAccountId = dto.ledger_account_id ?? null;
    if (ledgerAccountId == null) {
      ledgerAccountId = await this.resolveDefaultCashLedgerId();
    }
    if (ledgerAccountId == null) {
      throw new BadRequestException('No Cash ledger account configured');
    }

    const localCurrency = await this.resolveLocalCurrency(header.company_key);
    // DMC amounts in this system are treated as local (same as PE cash when currency = local)
    const currency = localCurrency;
    const fxRate = 1;
    const localAmount = amount;
    const narration =
      dto.narration?.trim() ||
      dto.remarks?.trim() ||
      `Cash paid - DMC ${header.dmc_number || dto.dmc_id}`;

    const queryRunner = this.accountsDataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      await this.cashTxRepo.insert(
        {
          source_type: 'DMC',
          source_id: dto.dmc_id,
          source_ref:
            header.dmc_number ||
            header.voucher_number ||
            `DMC-${dto.dmc_id}`,
          company_key:
            header.company_key != null ? Number(header.company_key) : null,
          payment_date:
            dto.payment_date || getBusinessToday(),
          amount,
          currency_code: currency,
          local_currency: localCurrency,
          exchange_rate: fxRate,
          local_amount: localAmount,
          narration,
          receiver_name: dto.receiver_name.trim(),
          paid_by: userId,
          ledger_account_id: ledgerAccountId,
          // no purchase_expense_payment_id for DMC
        },
        queryRunner,
      );
      await queryRunner.commitTransaction();
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }

    return {
      success: true,
      message: 'Cash payment recorded (not posted to ledger)',
      dmc_id: dto.dmc_id,
      payment_status: 'CASH_PAID',
      is_posted: false,
    };
  }

  private async resolveDefaultCashLedgerId(): Promise<number | null> {
    const rows = await this.accountsDataSource.query(`
      SELECT id FROM chart_of_accounts
      WHERE UPPER(IFNULL(account_type,'')) IN ('CASH','CASH_AND_BANK')
        OR UPPER(name) LIKE '%CASH%'
      ORDER BY id ASC
      LIMIT 1
    `);
    return rows?.[0]?.id != null ? Number(rows[0].id) : null;
  }

  private async resolveLocalCurrency(
    _companyKey?: number | string | null,
  ): Promise<string> {
    try {
      const rows = await this.accountsDataSource.query(
        `SELECT default_currency FROM company_fiscal_settings ORDER BY id ASC LIMIT 1`,
      );
      const code = rows?.[0]?.default_currency;
      if (code && String(code).trim()) return String(code).trim().toUpperCase();
    } catch {}
    return 'BIF';
  }

  /**
   * Preview lines for Reimbursable JV = reverse of the payment (allocation) voucher.
   * Works for both bank (BP) and cash (CP). Amounts scaled to reimbursable_amount.
   */
  async getReimbursementPreview(dmcId: number) {
    const header = await this.repo.findById(dmcId);
    if (!header) {
      throw new NotFoundException(`DMC ${dmcId} not found`);
    }

    const acc = await this.repo.findAccountingByDmcId(dmcId);
    if (!acc?.expense_journal_entry_id) {
      throw new BadRequestException(
        'Book the DMC expense before creating the reimbursable journal voucher',
      );
    }
    if (!acc?.allocation_journal_entry_id) {
      throw new BadRequestException(
        'Create the payment voucher (Bank/Cash) before the reimbursable journal voucher',
      );
    }
    if (acc?.reimbursement_journal_entry_id) {
      throw new ConflictException(
        'Reimbursement journal voucher already posted',
      );
    }

    const totalAmount = Number(header.total_amount ?? 0);
    let reimbursableAmount = Number(header.reimbursable_amount ?? 0);
    if (reimbursableAmount <= 0 && (header.total_reimbursable == 1 || header.total_reimbursable === true)) {
      reimbursableAmount = totalAmount;
    }
    if (reimbursableAmount <= 0) {
      throw new BadRequestException('DMC has zero reimbursable amount');
    }
    if (totalAmount <= 0) {
      throw new BadRequestException('DMC has zero total amount');
    }

    const scale = reimbursableAmount / totalAmount;

    // Load payment (allocation) journal lines
    const paymentJournalId = Number(acc.allocation_journal_entry_id);
    const [journalRows, lineRows] = await Promise.all([
      this.accountsDataSource.query(
        `
        SELECT id, voucher_number, voucher_type, description, date, is_posted
        FROM journal_entries
        WHERE id = ?
        LIMIT 1
        `,
        [paymentJournalId],
      ),
      this.accountsDataSource.query(
        `
        SELECT
          jl.account_id,
          jl.debit,
          jl.credit,
          jl.line_description,
          coa.code AS account_code,
          coa.name AS account_name
        FROM journal_lines jl
        LEFT JOIN chart_of_accounts coa ON coa.id = jl.account_id
        WHERE jl.journal_id = ?
        ORDER BY jl.id
        `,
        [paymentJournalId],
      ),
    ]);

    const journal = journalRows?.[0];
    if (!journal) {
      throw new NotFoundException(
        `Payment journal ${paymentJournalId} not found`,
      );
    }
    if (!lineRows?.length) {
      throw new BadRequestException(
        'Payment voucher has no lines to reverse',
      );
    }

    // Reverse: Dr ↔ Cr, scale to reimbursable portion
    const lines = (lineRows as any[]).map((row, index) => {
      const origDebit = Number(row.debit || 0);
      const origCredit = Number(row.credit || 0);
      const revDebit = Math.round(origCredit * scale * 100) / 100;
      const revCredit = Math.round(origDebit * scale * 100) / 100;
      return {
        key: String(index + 1),
        account_id: Number(row.account_id),
        account_code: row.account_code ?? null,
        account_name: row.account_name ?? null,
        debit: revDebit,
        credit: revCredit,
        line_narration:
          row.line_description ||
          `Reversal of ${journal.voucher_number || 'payment'}`,
      };
    });

    // Fix rounding so totals still match reimbursableAmount
    const sumDebit = lines.reduce((s, l) => s + l.debit, 0);
    const sumCredit = lines.reduce((s, l) => s + l.credit, 0);
    const debitDiff = Math.round((reimbursableAmount - sumDebit) * 100) / 100;
    const creditDiff = Math.round((reimbursableAmount - sumCredit) * 100) / 100;
    if (Math.abs(debitDiff) >= 0.01) {
      const firstDr = lines.find((l) => l.debit > 0);
      if (firstDr) firstDr.debit = Math.round((firstDr.debit + debitDiff) * 100) / 100;
    }
    if (Math.abs(creditDiff) >= 0.01) {
      const firstCr = lines.find((l) => l.credit > 0);
      if (firstCr) firstCr.credit = Math.round((firstCr.credit + creditDiff) * 100) / 100;
    }

    const isCash =
      String(header.mode_of_payment ?? '').trim().toUpperCase() === 'CASH';

    return {
      dmc_id: dmcId,
      dmc_number: header.dmc_number ?? null,
      mode_of_payment: header.mode_of_payment ?? null,
      payment_voucher_number: journal.voucher_number ?? acc.allocation_voucher_number ?? null,
      payment_voucher_type: journal.voucher_type ?? (isCash ? 'CASH_PAYMENT' : 'BANK_PAYMENT'),
      payment_journal_id: paymentJournalId,
      total_amount: totalAmount,
      reimbursable_amount: reimbursableAmount,
      scale,
      suggested_date: getBusinessToday(),
      suggested_narration: `Reimbursement (reverse of ${journal.voucher_number || 'payment'}) - DMC ${
        header.dmc_number || dmcId
      }${header.payment_purpose ? ` / ${header.payment_purpose}` : ''}`,
      suggested_reference:
        header.dmc_number ||
        header.voucher_number ||
        `DMC-REIMB-${dmcId}`,
      lines,
    };
  }
}