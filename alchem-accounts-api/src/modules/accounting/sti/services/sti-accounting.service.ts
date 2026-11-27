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

import { ExpenseAccountingRepository } from '../repositories/sti-accounting.repository';
import { BookExpenseDto } from '../dto/book-sti.dto';
import { BookExpenseResponseDto } from '../dto/book-sti-response.dto';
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

    const [inGroup] = await this.dataSource.query(
      `SELECT g.group_no FROM sti_payment_group_items i
       JOIN sti_payment_groups g ON g.id = i.group_id
       WHERE i.expense_id = ? LIMIT 1`,
      [expenseId],
    );
    if (inGroup) {
      throw new ConflictException(
        `This expense is part of merged payment ${inGroup.group_no}. Book it from the Merged Cash Payments tab.`,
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

  async getSinglePaidExpenses(query: {
    search?: string;
    clientId?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    const { rows, total } = await this.expenseRepository.findSinglePaidExpenses(query);
    const page = query.page ?? 1;
    const limit = query.limit ?? 100;

    return {
      success: true,
      message: 'Single paid STI expenses fetched successfully',
      data: rows.map((r: any) => {
        const expenseAmount = Number(r.expenseAmount ?? 0);
        const postedAmount = Number(r.postedAmount ?? 0);
        const remainingAmount = Math.max(expenseAmount - postedAmount, 0);

        return {
          id: Number(r.id),
          expenseNo: r.expenseNo ?? '',
          salesInvoiceNo: r.salesInvoiceNo ?? '',
          clientId: r.clientId != null ? Number(r.clientId) : null,
          clientName: r.clientName ?? '',
          contactPerson: r.contactPerson ?? '',
          expenseAmount,
          expenseType: r.expenseType ?? '',
          status: r.status ?? 'PENDING',
          accountingStatus: r.accountingStatus ?? 'PENDING',
          paymentStatus: r.paymentStatus ?? 'PAID',
          paymentDate: r.invoiceDate ? new Date(r.invoiceDate).toISOString().slice(0, 10) : '',
          createdAt: r.createdDate ? new Date(r.createdDate).toISOString().slice(0, 10) : '',
          paidByName: r.paidByName ?? 'Unknown',
          receiptNo: r.receiptNo ?? null,
          remarks: r.remarks ?? null,
          postedAmount,
          remainingAmount,
          voucherNumber: r.voucherNumber ?? null,
          journalEntryId: r.journalEntryId != null ? Number(r.journalEntryId) : null,
          r1: r.r1 ?? null,
          r2: r.r2 ?? null,
        };
      }),
      pagination: {
        page,
        limit,
        total,
        pages: limit > 0 ? Math.ceil(total / limit) : 0,
      },
    };
  }

  async getMergedStiGroups(query: {
    search?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    const { rows, total } = await this.expenseRepository.findMergedStiGroups(query);
    const page = query.page ?? 1;
    const limit = query.limit ?? 100;

    return {
      success: true,
      data: rows.map((r: any) => {
        const remaining = Number(r.remaining_amount ?? 0);
        const totalAmt = Number(r.total_amount ?? 0);
        const postedAmt = Math.max(totalAmt - remaining, 0);
        const postedCount = Number(r.posted_count ?? 0);
        return {
          id: Number(r.id),
          groupNo: r.group_no,
          clientId: r.client_id != null ? Number(r.client_id) : null,
          clientName: r.client_name ?? '',
          cashTransactionId: Number(r.cash_transaction_id),
          paymentDate: r.payment_date,
          count: Number(r.expense_count ?? 0),
          totalAmount: totalAmt,
          postedAmount: postedAmt,
          remainingAmount: remaining,
          currency: r.currency_code ?? 'BIF',
          receiverName: r.receiver_name ?? '',
          narration: r.narration ?? '',
          paidByName: r.paid_by_name ?? '',
          status: r.status ?? 'PAID',
          expenseNos: r.expense_nos ?? '',
          accountingStatus:
            remaining <= 0.01
              ? 'POSTED'
              : postedCount > 0 || remaining < totalAmt
                ? 'PARTIAL'
                : 'PENDING',
        };
      }),
      pagination: {
        page,
        limit,
        total,
        pages: limit > 0 ? Math.ceil(total / limit) : 0,
      },
    };
  }

  async getMergedStiGroupDetail(groupId: number) {
    const found = await this.expenseRepository.findMergedStiGroupDetail(groupId);
    if (!found) {
      throw new NotFoundException('Merged STI payment not found.');
    }

    const { group, items, auditEntries } = found;
    const totalAmount = Number(group.total_amount ?? 0);
    const postedAmount = items.reduce((s: number, x: any) => s + Number(x.postedAmount ?? 0), 0);
    const remainingAmount = Math.max(totalAmount - postedAmount, 0);
    const accountingStatus =
      remainingAmount <= 0.01 ? 'POSTED' : postedAmount > 0.01 ? 'PARTIAL' : 'PENDING';

    // Deduplicate journal entries across the group's items for the booking history table
    const voucherMap = new Map<number, any>();
    for (const a of auditEntries) {
      const jId = Number(a.journalEntryId);
      if (!voucherMap.has(jId)) {
        voucherMap.set(jId, {
          id: Number(a.id),
          journalEntryId: jId,
          voucherNumber: a.voucherNumber,
          voucherDate: a.voucherDate,
          fiscalPeriodId: Number(a.fiscalPeriodId),
          bookedAmount: Number(a.bookedAmount ?? 0),
          remainingAmount: Number(a.remainingAmount ?? 0),
          narration: a.narration ?? null,
          entryStatus: a.entryStatus ?? 'POSTED',
          accountingStatus: a.accountingStatus ?? 'POSTED',
          postedByName: a.postedByName ?? null,
          receivedByName: a.receivedByName ?? null,
          createdAt: a.createdAt,
        });
      } else {
        const existing = voucherMap.get(jId);
        existing.bookedAmount += Number(a.bookedAmount ?? 0);
        existing.remainingAmount += Number(a.remainingAmount ?? 0);
      }
    }

    const latestVoucher = [...voucherMap.values()].at(-1) ?? null;

    return {
      success: true,
      data: {
        id: Number(group.id),
        groupNo: group.group_no,
        clientId: group.client_id != null ? Number(group.client_id) : null,
        clientName: group.client_name ?? '',
        cashTransactionId: Number(group.cash_transaction_id),
        receiptNo: group.cash_voucher_no || `CT-${group.cash_transaction_id}`,
        paymentDate: group.payment_date,
        count: Number(group.expense_count ?? items.length),
        totalAmount,
        postedAmount,
        remainingAmount,
        currency: group.currency_code ?? 'BIF',
        receiverName: group.receiver_name ?? '',
        narration: group.narration ?? '',
        paidBy: group.paid_by != null ? Number(group.paid_by) : null,
        paidByName: group.paid_by_name ?? '',
        paymentStatus: group.status ?? 'PAID',
        accountingStatus,
        voucherNumber: latestVoucher?.voucherNumber ?? null,
        postedByName: latestVoucher?.postedByName ?? null,
        postedAt: latestVoucher?.createdAt ?? null,
        createdAt: group.created_at ?? null,
        items: items.map((x: any) => ({
          id: Number(x.id),
          expenseId: Number(x.expenseId),
          expenseNo: x.expenseNo ?? '',
          salesInvoiceNo: x.salesInvoiceNo ?? '',
          contactPerson: x.contactPerson ?? '',
          expenseType: x.expenseType ?? '',
          amount: Number(x.amount ?? 0),
          postedAmount: Number(x.postedAmount ?? 0),
          remainingAmount: Number(x.remainingAmount ?? 0),
          accountingStatus: x.accountingStatus ?? 'PENDING',
          voucherNumber: x.voucherNumber ?? null,
          r1: x.r1 ?? null,
          r2: x.r2 ?? null,
          remarks: x.remarks ?? null,
        })),
        auditEntries: [...voucherMap.values()],
      },
    };
  }

  async bookGroup(
    groupId: number,
    dto: BookExpenseDto,
    currentUser: CurrentUser,
  ) {
    this.validateLines(dto);

    const bookingAmount = dto.lines.reduce(
      (sum, line) => sum + Number(line.debit || 0),
      0,
    );
    if (bookingAmount <= 0) {
      throw new BadRequestException('Booking amount must be greater than zero.');
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const found = await this.expenseRepository.findGroupForBooking(
        queryRunner.manager,
        groupId,
      );
      if (!found) {
        throw new NotFoundException('Merged payment not found.');
      }

      const { group, items } = found;
      if (group.status !== 'PAID') {
        throw new BadRequestException('Merged payment is not active.');
      }
      if (items.some((item) => item.paymentStatus !== 'PAID')) {
        throw new BadRequestException('All STIs in the group must be PAID.');
      }

      const groupTotal = Number(group.total_amount ?? 0);
      const alreadyPosted = items.reduce(
        (sum, item) => sum + Number(item.postedAmount ?? 0),
        0,
      );
      const available = Math.max(groupTotal - alreadyPosted, 0);

      if (available <= 0.01) {
        throw new ConflictException(
          'Merged payment has already been fully booked to accounting.',
        );
      }
      if (bookingAmount - available > 0.01) {
        throw new BadRequestException(
          `Booking amount (${bookingAmount}) exceeds remaining merged amount (${available}).`,
        );
      }

      const journal = await this.voucherService.createManualJournal({
        date: dto.voucher_date,
        fiscal_period_id: dto.fiscal_period_id,
        narration: dto.narration,
        reference: group.group_no,
        voucher_type: 'CASH_PAYMENT',
        lines: dto.lines,
      } as CreateJournalVoucherDto);

      await this.postingService.postJournal(
        journal.id,
        currentUser.id,
        currentUser.name,
      );

      // Allocate bookingAmount across items with remaining balance until satisfied
      let unallocated = bookingAmount;
      for (const item of items) {
        if (unallocated <= 0.001) break;

        const itemTotal = Number(item.expenseAmount ?? 0);
        const itemPostedBefore = Number(item.postedAmount ?? 0);
        const itemRemainingBefore = Math.max(itemTotal - itemPostedBefore, 0);
        if (itemRemainingBefore <= 0.001) continue;

        const alloc = Math.min(unallocated, itemRemainingBefore);
        unallocated = Number((unallocated - alloc).toFixed(2));

        await this.expenseRepository.createAuditEntry(queryRunner.manager, {
          expenseId: item.expenseId,
          expenseNo: item.expenseNo,
          salesInvoiceId: item.salesInvoiceId,
          salesInvoiceNo: item.salesInvoiceNo,
          companyKey: item.companyKey ?? 0,
          clientId: item.clientId,
          clientName: item.clientName,
          contactPersonId: item.contactPersonId,
          contactPersonName: item.contactPersonName,
          journalEntryId: journal.id,
          voucherNumber: journal.voucher_number,
          voucherDate: new Date(dto.voucher_date),
          fiscalPeriodId: dto.fiscal_period_id,
          bookedAmount: alloc,
          remainingAmount: Math.max(itemRemainingBefore - alloc, 0),
          totalDebit: alloc,
          totalCredit: alloc,
          narration: dto.narration,
          entryStatus: ExpenseEntryStatus.POSTED,
          accountingStatus:
            itemRemainingBefore - alloc <= 0.01
              ? AccountingStatus.POSTED
              : AccountingStatus.PARTIAL,
          postedBy: currentUser.id,
          postedByName: currentUser.name,
          receivedByName: dto.received_by_name ?? null,
          referenceType: EXPENSE_REFERENCE_TYPE,
          referenceId: item.expenseId,
          remarks: item.remarks,
        });

        const totalItemPosted = await this.expenseRepository.getTotalPostedAmount(
          queryRunner.manager,
          item.expenseId,
        );
        const itemRemaining = Math.max(itemTotal - totalItemPosted, 0);
        const itemStatus =
          totalItemPosted <= 0
            ? AccountingStatus.PENDING
            : itemRemaining <= 0.01
              ? AccountingStatus.POSTED
              : AccountingStatus.PARTIAL;

        await this.expenseRepository.updateExpenseSummary(
          queryRunner.manager,
          item.expenseId,
          {
            journalEntryId: journal.id,
            voucherNumber: journal.voucher_number,
            postedAmount: totalItemPosted,
            remainingAmount: itemRemaining,
            accountingStatus: itemStatus,
            postedBy: currentUser.id,
            postedByName: currentUser.name,
            postedAt: new Date(),
            accountingNarration: dto.narration,
          },
        );
      }

      const newGroupPosted = Number((alreadyPosted + bookingAmount).toFixed(2));
      const newGroupRemaining = Math.max(
        Number((groupTotal - newGroupPosted).toFixed(2)),
        0,
      );
      const groupAccountingStatus =
        newGroupRemaining <= 0.01
          ? AccountingStatus.POSTED
          : newGroupPosted > 0.01
            ? AccountingStatus.PARTIAL
            : AccountingStatus.PENDING;

      await queryRunner.manager.query(
        `UPDATE sti_payment_groups
         SET posted_amount = ?,
             remaining_amount = ?,
             accounting_status = ?,
             journal_entry_id = ?,
             voucher_number = ?,
             posted_by = ?,
             posted_by_name = ?,
             posted_at = NOW(),
             accounting_narration = ?
         WHERE id = ?`,
        [
          newGroupPosted,
          newGroupRemaining,
          groupAccountingStatus,
          journal.id,
          journal.voucher_number,
          currentUser.id,
          currentUser.name,
          dto.narration,
          groupId,
        ],
      );

      await queryRunner.commitTransaction();

      return {
        success: true,
        message:
          groupAccountingStatus === AccountingStatus.POSTED
            ? 'Merged STI payment fully booked to accounting.'
            : `Partial amount (${bookingAmount}) booked. Remaining: ${newGroupRemaining}.`,
        data: {
          group_id: groupId,
          journal_id: journal.id,
          voucher_number: journal.voucher_number,
          posted_amount: newGroupPosted,
          remaining_amount: newGroupRemaining,
          status: groupAccountingStatus,
        },
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `bookGroup failed ${groupId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new InternalServerErrorException('Posting failed.');
    } finally {
      await queryRunner.release();
    }
  }
}