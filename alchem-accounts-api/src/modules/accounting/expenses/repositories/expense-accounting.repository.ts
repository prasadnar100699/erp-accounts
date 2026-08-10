// src/modules/accounting/expense/repositories/expense-accounting.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import {
  AccountingStatus,
  StiExpenseDetails,
} from '../../entities/sti_expense_details.entity';
import { StiExpenseEntriesAudit } from '../../entities/sti_expense_entries_audit.entity';
import { UpdateExpenseSummaryPayload } from '../interfaces/expense-accounting.interface';

@Injectable()
export class ExpenseAccountingRepository {
  private readonly logger = new Logger(ExpenseAccountingRepository.name);

  constructor(
    @InjectRepository(StiExpenseDetails)
    private readonly stiExpenseDetailsRepository: Repository<StiExpenseDetails>,
  ) {}

  /**
   * Loads the sti_expense_details snapshot for the Book Expense flow.
   * Returns null if not found (-> controller/service maps this to 404).
   */
  async findByExpenseId(expenseId: number): Promise<StiExpenseDetails | null> {
    try {
      return await this.stiExpenseDetailsRepository.findOne({
        where: { expenseId },
      });
    } catch (error) {
      this.logger.error(
        `Failed to load sti_expense_details for expense ${expenseId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  /**
   * Same read, but re-checked inside the caller's transaction (pessimistic
   * guard against a second "Book Expense" click racing this one) using the
   * shared EntityManager/QueryRunner so it participates in the single
   * transaction the whole booking flow runs inside.
   */
  async findByExpenseIdWithManager(
    manager: EntityManager,
    expenseId: number,
  ): Promise<StiExpenseDetails | null> {
    return manager.getRepository(StiExpenseDetails).findOne({
      where: { expenseId },
      lock: { mode: 'pessimistic_write' },
    });
  }

  /**
   * Insert one audit row for this booking. The audit table is the source of
   * truth for every journal voucher raised against the expense.
   */
  async createAuditEntry(
    manager: EntityManager,
    audit: Partial<StiExpenseEntriesAudit>,
  ): Promise<StiExpenseEntriesAudit> {
    return manager.getRepository(StiExpenseEntriesAudit).save(audit);
  }

  /**
   * Sum of booked_amount across all non-reversed audit rows for this expense.
   * Used to recalculate header posted_amount / remaining_amount / status.
   */
  async getTotalPostedAmount(
    manager: EntityManager,
    expenseId: number,
  ): Promise<number> {
    const result = await manager
      .getRepository(StiExpenseEntriesAudit)
      .createQueryBuilder('a')
      .select('COALESCE(SUM(a.booked_amount), 0)', 'total')
      .where('a.expense_id = :expenseId', { expenseId })
      .andWhere("a.entry_status = 'POSTED'")
      .getRawOne<{ total: string }>();

    return Number(result?.total ?? 0);
  }

  /**
   * Refresh the sti_expense_details summary after a booking:
   * latest journal/voucher, running totals, and accounting status.
   */
  async updateExpenseSummary(
    manager: EntityManager,
    expenseId: number,
    payload: UpdateExpenseSummaryPayload,
  ): Promise<void> {
    await manager.getRepository(StiExpenseDetails).update(
      { expenseId },
      {
        journalEntryId: payload.journalEntryId,
        voucherNumber: payload.voucherNumber,
        postedAmount: payload.postedAmount,
        remainingAmount: payload.remainingAmount,
        accountingStatus: payload.accountingStatus,
        postedBy: payload.postedBy,
        postedByName: payload.postedByName,
        postedAt: payload.postedAt,
        accountingNarration: payload.accountingNarration,
      },
    );
  }
}
