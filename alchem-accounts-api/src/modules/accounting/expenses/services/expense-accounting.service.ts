// src/modules/accounting/expense/services/expense-accounting.service.ts
//
// Responsibilities: load expense, validate, map request,
// call VoucherService.createManualJournal, call PostingService.postJournal,
// insert audit row, recalculate totals/status, update sti_expense_details.
// All steps run inside ONE transaction owned by this service.
import {
  BadRequestException,
  ConflictException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { VoucherService } from '../../voucher/services/voucher.service';
import { PostingService } from '../../voucher/services/posting.service';
import { CreateJournalVoucherDto } from '../../voucher/dto/create-journal-voucher.dto';

import { ExpenseAccountingRepository } from '../repositories/expense-accounting.repository';
import { BookExpenseDto } from '../dto/book-expense.dto';
import { BookExpenseResponseDto } from '../dto/book-expense-response.dto';
import {
  AccountingStatus,
} from '../../entities/sti_expense_details.entity';
import { ExpenseEntryStatus } from '../../entities/sti_expense_entries_audit.entity';

export interface CurrentUser {
  id: number;
  name: string;
}

const EXPENSE_REFERENCE_TYPE = 'SI_EXPENSE';

@Injectable()
export class ExpenseAccountingService {
  private readonly logger = new Logger(ExpenseAccountingService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly voucherService: VoucherService,
    private readonly postingService: PostingService,
    private readonly expenseRepository: ExpenseAccountingRepository,
  ) {}

  async bookExpense(
    expenseId: number,
    dto: BookExpenseDto,
    currentUser: CurrentUser,
  ): Promise<BookExpenseResponseDto> {
    // ---------------------------------------------------------------
    // 1. Pre-transaction load + validate
    // ---------------------------------------------------------------
    const expense = await this.expenseRepository.findByExpenseId(expenseId);

    if (!expense) {
      throw new NotFoundException('Expense not found.');
    }

    if (expense.paymentStatus !== 'PAID') {
      throw new BadRequestException(
        'Expense cannot be booked until payment has been confirmed (payment_status must be PAID).',
      );
    }

    // Fully posted expenses cannot be booked again; PARTIAL is allowed.
    if (expense.accountingStatus === AccountingStatus.POSTED) {
      throw new ConflictException(
        'Expense has already been fully booked to accounting.',
      );
    }

    this.validateLines(dto);

    // Booking amount for this voucher = sum of debits
    const bookingAmount = dto.lines.reduce(
      (sum, l) => sum + Number(l.debit || 0),
      0,
    );

    if (bookingAmount <= 0) {
      throw new BadRequestException('Booking amount must be greater than zero.');
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // -------------------------------------------------------------
      // 2. Re-check inside transaction with row lock
      // -------------------------------------------------------------
      const lockedExpense =
        await this.expenseRepository.findByExpenseIdWithManager(
          queryRunner.manager,
          expenseId,
        );

      if (!lockedExpense) {
        throw new NotFoundException('Expense not found.');
      }

      if (lockedExpense.accountingStatus === AccountingStatus.POSTED) {
        throw new ConflictException(
          'Expense has already been fully booked to accounting.',
        );
      }

      const expenseAmount = Number(lockedExpense.expenseAmount ?? 0);
      const alreadyPosted = Number(lockedExpense.postedAmount ?? 0);
      const available = expenseAmount - alreadyPosted;

      if (bookingAmount - available > 0.01) {
        throw new BadRequestException(
          `Booking amount (${bookingAmount}) exceeds remaining expense amount (${available}).`,
        );
      }

      // -------------------------------------------------------------
      // 3. Create journal voucher
      // -------------------------------------------------------------
      const journalDto: CreateJournalVoucherDto = {
        date: dto.voucher_date,
        fiscal_period_id: dto.fiscal_period_id,
        narration: dto.narration,
        reference: lockedExpense.expenseNo,
        voucher_type: 'CASH_PAYMENT', // -> VoucherNumberService prefix 'CP'
        lines: dto.lines,
      };

      const journal = await this.voucherService.createManualJournal(journalDto);

      // -------------------------------------------------------------
      // 4. Post journal to GL
      // -------------------------------------------------------------
      const postResult = await this.postingService.postJournal(
        journal.id,
        currentUser.id,
        currentUser.name,
      );
      this.logger.log(
        `Expense ${expenseId} posted: journal ${journal.id}, gl_count=${postResult.gl_count}`,
      );

      // -------------------------------------------------------------
      // 5. Totals for this booking
      // -------------------------------------------------------------
      const totalDebit = bookingAmount;
      const totalCredit = dto.lines.reduce(
        (sum, l) => sum + Number(l.credit || 0),
        0,
      );

      // Provisional remaining after this booking (before audit sum)
      const provisionalRemaining = expenseAmount - (alreadyPosted + bookingAmount);

      // Determine status after this booking
      let accountingStatus: AccountingStatus;
      if (provisionalRemaining <= 0.01) {
        accountingStatus = AccountingStatus.POSTED;
      } else if (alreadyPosted + bookingAmount > 0.01) {
        accountingStatus = AccountingStatus.PARTIAL;
      } else {
        accountingStatus = AccountingStatus.PENDING;
      }

      // -------------------------------------------------------------
      // 6. Insert audit row (source of truth for this booking)
      // -------------------------------------------------------------
      await this.expenseRepository.createAuditEntry(queryRunner.manager, {
        expenseId: lockedExpense.expenseId,
        expenseNo: lockedExpense.expenseNo,
        salesInvoiceId: lockedExpense.salesInvoiceId,
        salesInvoiceNo: lockedExpense.salesInvoiceNo,
        companyKey: lockedExpense.companyKey ?? 0,
        clientId: lockedExpense.clientId,
        clientName: lockedExpense.clientName,
        contactPersonId: lockedExpense.contactPersonId,
        contactPersonName: lockedExpense.contactPersonName,
        journalEntryId: journal.id,
        voucherNumber: journal.voucher_number,
        voucherDate: new Date(dto.voucher_date),
        fiscalPeriodId: dto.fiscal_period_id,
        bookedAmount: bookingAmount,
        remainingAmount: Math.max(provisionalRemaining, 0),
        totalDebit,
        totalCredit,
        narration: dto.narration,
        entryStatus: ExpenseEntryStatus.POSTED,
        accountingStatus,
        postedBy: currentUser.id,
        postedByName: currentUser.name,
        receivedByName: dto.received_by_name ?? null,   // ← new
        referenceType: EXPENSE_REFERENCE_TYPE,
        referenceId: expenseId,
        remarks: lockedExpense.remarks,
      });

      // -------------------------------------------------------------
      // 7. Recalculate totals from audit (source of truth)
      // -------------------------------------------------------------
      const totalPosted = await this.expenseRepository.getTotalPostedAmount(
        queryRunner.manager,
        expenseId,
      );

      const remaining = Math.max(expenseAmount - totalPosted, 0);

      if (totalPosted <= 0) {
        accountingStatus = AccountingStatus.PENDING;
      } else if (remaining <= 0.01) {
        accountingStatus = AccountingStatus.POSTED;
      } else {
        accountingStatus = AccountingStatus.PARTIAL;
      }

      // -------------------------------------------------------------
      // 8. Update header summary
      // -------------------------------------------------------------
      await this.expenseRepository.updateExpenseSummary(
        queryRunner.manager,
        expenseId,
        {
          journalEntryId: journal.id,
          voucherNumber: journal.voucher_number,
          postedAmount: totalPosted,
          remainingAmount: remaining,
          accountingStatus,
          postedBy: currentUser.id,
          postedByName: currentUser.name,
          postedAt: new Date(),
          accountingNarration: dto.narration,
        },
      );

      await queryRunner.commitTransaction();

      return new BookExpenseResponseDto(
        {
          expense_id: expenseId,
          journal_id: journal.id,
          voucher_number: journal.voucher_number,
          status: accountingStatus,
        },
        'Expense booked successfully.',
      );
    } catch (error) {
      await queryRunner.rollbackTransaction();

      if (error instanceof HttpException) {
        throw error;
      }

      this.logger.error(
        `bookExpense failed for expense ${expenseId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new InternalServerErrorException('Posting failed.');
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Payload-shape validation only (min lines / balance / positive amounts).
   * Account-level rules belong to VoucherService.
   */
  private validateLines(dto: BookExpenseDto): void {
    if (!dto.lines || dto.lines.length < 2) {
      throw new BadRequestException('Minimum 2 lines are required.');
    }

    let totalDebit = 0;
    let totalCredit = 0;

    for (const line of dto.lines) {
      const debit = Number(line.debit || 0);
      const credit = Number(line.credit || 0);

      if (debit > 0 && credit > 0) {
        throw new BadRequestException(
          'A line cannot have both debit and credit amounts.',
        );
      }
      if (debit + credit <= 0) {
        throw new BadRequestException(
          'Each line amount must be greater than zero.',
        );
      }

      totalDebit += debit;
      totalCredit += credit;
    }

    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Total debit must equal total credit.');
    }
  }
}
