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
import { CreateCashierStiVoucherDto } from '../dto/create-cashier-sti-voucher.dto';
import { BookExpenseResponseDto } from '../dto/book-sti-response.dto';
import {
  AccountingStatus,
} from '../../entities/sti_expense_details.entity';
import {
  ExpenseEntryStatus,
  StiAuditReferenceType,
} from '../../entities/sti_expense_entries_audit.entity';

export interface CurrentUser {
  id: number;
  name: string;
}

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
        voucherDate: dto.voucher_date,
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
        referenceType: StiAuditReferenceType.SI_EXPENSE,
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


  /**
   * Creates and posts a partial or full Payment Voucher for a cashier-paid STI
   * expense. Audit rows track cumulative postings; the group row lock prevents
   * concurrent vouchers from exceeding the remaining balance.
   */
  async createCashierGroupVoucher(
    groupId: number,
    dto: CreateCashierStiVoucherDto,
    currentUser: CurrentUser,
  ) {
    if (groupId >= 0) {
      throw new BadRequestException('Cash Payment Vouchers are available only for Cashier-paid STI groups.');
    }
    const cashierGroupId = Math.abs(groupId);
    const debitLines = (dto.lines || []).filter((line) => Number(line.debit) > 0);
    const creditLines = (dto.lines || []).filter((line) => Number(line.credit) > 0);
    if (debitLines.length < 1 || creditLines.length !== 1) {
      throw new BadRequestException('Add one or more expense debit lines and exactly one Cash/Bank credit line.');
    }
    if (dto.lines.some((line) => Number(line.debit) < 0 || Number(line.credit) < 0 ||
      (Number(line.debit) > 0 && Number(line.credit) > 0) ||
      (Number(line.debit) <= 0 && Number(line.credit) <= 0))) {
      throw new BadRequestException('Each voucher line must contain either a positive debit or a positive credit.');
    }
    const totalDebit = debitLines.reduce((sum, line) => sum + Number(line.debit), 0);
    const totalCredit = creditLines.reduce((sum, line) => sum + Number(line.credit), 0);
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Total debit must equal total credit.');
    }

    const runner = this.dataSource.createQueryRunner();
    await runner.connect();
    await runner.startTransaction();
    try {
      const rows = await runner.manager.query(
        `SELECT id, group_no, status, total_payable_amount, voucher_journal_id, voucher_number
         FROM sti_cashier_payment_groups WHERE id = ? FOR UPDATE`,
        [cashierGroupId],
      );
      const group = rows?.[0];
      if (!group) throw new NotFoundException('Cashier STI payment group not found.');
      if (group.status !== 'PAID') throw new BadRequestException('Only PAID Cashier groups can be accounted.');
      
      const [itemTotals] = await runner.manager.query(
        `SELECT COALESCE(SUM(payable_amount), 0) AS payable_total,
                COUNT(*) AS item_count
         FROM sti_cashier_payment_group_items WHERE group_id = ?`,
        [cashierGroupId],
      );
      const expectedTotal = Number(itemTotals?.payable_total ?? 0);
      if (Number(itemTotals?.item_count ?? 0) < 1 ||
          Math.abs(expectedTotal - Number(group.total_payable_amount || 0)) > 0.01) {
        throw new ConflictException('Cashier group header total does not match its invoice payable amounts. Reconcile the group before posting.');
      }
      const [postedRow] = await runner.manager.query(
        `SELECT COALESCE(SUM(booked_amount), 0) AS posted_amount
         FROM sti_expense_entries_audit
         WHERE reference_type = 'STI_CASHIER_GROUP' AND reference_id = ? AND entry_status = 'POSTED'`,
        [cashierGroupId],
      );
      const alreadyPosted = Number(postedRow?.posted_amount ?? 0);
      const remainingAmount = Math.max(expectedTotal - alreadyPosted, 0);
      if (expectedTotal <= 0 || totalDebit <= 0 || totalDebit - remainingAmount > 0.01) {
        throw new BadRequestException(`Expense debit lines must be greater than zero and cannot exceed the remaining amount (${remainingAmount.toFixed(2)}).`);
      }

      // A single credit line must be the configured Cash in Hand posting ledger.
      const creditAccount = await runner.manager.query(
        `SELECT id, name, account_type, is_group, allow_posting
         FROM chart_of_accounts WHERE id = ? LIMIT 1`,
        [creditLines[0].account_id],
      );
      const cashBank = creditAccount?.[0];
      if (!cashBank || Number(cashBank.is_group) || !Number(cashBank.allow_posting) ||
          String(cashBank.account_type || '').toUpperCase() !== 'ASSET' ||
          String(cashBank.name || '').toLowerCase().replace(/[^a-z]/g, '').indexOf('cashinhand') === -1) {
        throw new BadRequestException('Cash in Hand must be the only credit ledger for an STI Expense Payment Voucher.');
      }

      const journal = await this.voucherService.createManualJournal({
        date: dto.voucher_date,
        fiscal_period_id: dto.fiscal_period_id,
        narration: dto.narration,
        reference: group.group_no,
        voucher_type: 'CASH_PAYMENT',
        lines: dto.lines,
      } as CreateJournalVoucherDto, runner);

      await this.postingService.postJournalWithManager(
        journal.id, runner.manager, currentUser.id, currentUser.name,
      );
      const newPosted = alreadyPosted + totalDebit;
      const newRemaining = Math.max(expectedTotal - newPosted, 0);
      const accountingStatus = newRemaining <= 0.01 ? 'POSTED' : 'PARTIAL';
      const itemRows = await runner.manager.query(
        `SELECT cg.company_key, cg.client_id, cg.client_name, cg.contact_person_id,
                cg.contact_person_name, cg.group_no,
                GROUP_CONCAT(ci.sti_invoice_no ORDER BY ci.id SEPARATOR ', ') AS invoice_nos
         FROM sti_cashier_payment_groups cg
         JOIN sti_cashier_payment_group_items ci ON ci.group_id = cg.id
         WHERE cg.id = ? GROUP BY cg.id`, [cashierGroupId],
      );
      const meta = itemRows[0];
      await runner.manager.query(
        `INSERT INTO sti_expense_entries_audit
          (expense_id, expense_no, sales_invoice_id, sales_invoice_no, company_key,
           client_id, client_name, contact_person_id, contact_person_name,
           journal_entry_id, voucher_number, voucher_date, fiscal_period_id,
           booked_amount, remaining_amount, total_debit, total_credit, narration,
           entry_status, accounting_status, posted_by, posted_by_name,
           reference_type, reference_id, remarks, received_by_name, created_at, updated_at)
         VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?, ?, ?,
                 'STI_CASHIER_GROUP', ?, ?, ?, NOW(), NOW())`,
        [cashierGroupId, meta.group_no, meta.invoice_nos, meta.company_key,
         meta.client_id, meta.client_name, meta.contact_person_id, meta.contact_person_name,
         journal.id, journal.voucher_number, dto.voucher_date, dto.fiscal_period_id,
         totalDebit, newRemaining, totalDebit, totalCredit, dto.narration,
         accountingStatus, currentUser.id || null, currentUser.name, cashierGroupId,
         dto.narration, null],
      );
      await runner.manager.query(
        `UPDATE sti_cashier_payment_groups
         SET voucher_journal_id = ?, voucher_number = ?, voucher_posted_at = NOW(),
             voucher_posted_by = ?, voucher_posted_by_name = ?
         WHERE id = ? AND status = 'PAID'`,
        [journal.id, journal.voucher_number, currentUser.id || null, currentUser.name, cashierGroupId],
      );
      await runner.commitTransaction();
      return {
        success: true,
        message: 'Cash Payment Voucher created and posted successfully.',
        data: {
          groupId, groupNo: group.group_no, journalId: journal.id,
          voucherNumber: journal.voucher_number, amount: totalDebit, postedAmount: newPosted, remainingAmount: newRemaining,
          accountingStatus, status: accountingStatus,
        },
      };
    } catch (error) {
      await runner.rollbackTransaction();
      if (error instanceof HttpException) throw error;
      this.logger.error(`Cashier STI voucher failed for group ${cashierGroupId}: ${(error as Error).message}`, (error as Error).stack);
      throw new InternalServerErrorException('Could not create Cash Payment Voucher for this STI group.');
    } finally {
      await runner.release();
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
        const totalAmt = Number(r.computed_group_total ?? r.total_amount ?? 0);
        const postedAmt = Number(
          r.computed_group_posted ?? r.posted_amount ?? 0,
        );
        const remaining = Number(
          r.computed_remaining_amount ?? Math.max(totalAmt - postedAmt, 0),
        );
        const postedCount = Number(r.posted_count ?? 0);
        return {
          id: Number(r.id),
          groupNo: r.group_no,
          clientId: r.client_id != null ? Number(r.client_id) : null,
          clientName: r.client_name ?? '',
          cashTransactionId:
            r.cash_transaction_id != null ? Number(r.cash_transaction_id) : null,
          paymentPosted: r.source_type === 'CASHIER' ? !!r.voucher_journal_id : r.cash_transaction_id != null,
          paymentStatus: r.payment_status ?? null,
          paymentVoucherNumber: r.payment_voucher_number ?? null,
          voucherJournalId: r.voucher_journal_id != null ? Number(r.voucher_journal_id) : null,
          voucherPostedAt: r.voucher_posted_at ?? null,
          voucherPostedByName: r.voucher_posted_by_name ?? null,
          sourceType: r.source_type ?? 'LEGACY',
          paymentDate: r.payment_date,
          count: Number(r.expense_count ?? 0),
          totalAmount: totalAmt,
          postedAmount: postedAmt,
          remainingAmount: remaining,
          currency: r.currency_code ?? 'BIF',
          receiverName: r.receiver_name ?? '',
          narration: r.narration ?? '',
          paidByName: r.paid_by_name ?? '',
          status: r.status ?? 'ACTIVE',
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
    const totalAmount = Number(group.computed_group_total ?? group.total_amount ?? 0);
    const postedAmount = Number(group.computed_group_posted ?? group.posted_amount ?? 0);
    const remainingAmount = Math.max(totalAmount - postedAmount, 0);
    const accountingStatus =
      remainingAmount <= 0.01 ? 'POSTED' : postedAmount > 0.01 ? 'PARTIAL' : 'PENDING';
    const latestVoucher = auditEntries[auditEntries.length - 1] ?? null;

    return {
      success: true,
      data: {
        id: Number(group.id),
        groupNo: group.group_no,
        clientId: group.client_id != null ? Number(group.client_id) : null,
        clientName: group.client_name ?? '',
        cashTransactionId:
          group.cash_transaction_id != null
            ? Number(group.cash_transaction_id)
            : null,
        paymentPosted: group.source_type === 'CASHIER' ? !!group.voucher_journal_id : group.cash_transaction_id != null,
        paymentStatus: group.cash_tx_status ?? null,
        paymentVoucherNumber: group.payment_voucher_number ?? group.cash_voucher_no ?? null,
        voucherJournalId: group.voucher_journal_id != null ? Number(group.voucher_journal_id) : null,
        voucherPostedAt: group.voucher_posted_at ?? null,
        voucherPostedByName: group.voucher_posted_by_name ?? null,
        receiptNo: group.cash_voucher_no ?? '',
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
        status: group.status ?? 'ACTIVE',
        sourceType: group.source_type ?? 'LEGACY',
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
          originalAmount: x.originalAmount != null ? Number(x.originalAmount) : null,
          r1: x.r1 ?? null,
          r2: x.r2 ?? null,
          remarks: x.remarks ?? null,
        })),
        auditEntries: auditEntries.map((a: any) => ({
          id: Number(a.id),
          groupId: Number(a.groupId),
          journalEntryId: Number(a.journalEntryId),
          voucherNumber: a.voucherNumber ?? '',
          voucherDate: a.voucherDate,
          fiscalPeriodId: Number(a.fiscalPeriodId),
          bookedAmount: Number(a.bookedAmount ?? 0),
          narration: a.narration ?? null,
          entryStatus: a.entryStatus ?? 'POSTED',
          postedBy: a.postedBy != null ? Number(a.postedBy) : null,
          postedByName: a.postedByName ?? null,
          createdAt: a.createdAt,
        })),
      },
    };
  }

}
