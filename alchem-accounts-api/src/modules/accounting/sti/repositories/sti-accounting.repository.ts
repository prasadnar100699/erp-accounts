// src/modules/accounting/expense/repositories/expense-accounting.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import {
  AccountingStatus,
  StiExpenseDetails,
} from '../../entities/sti_expense_details.entity';
import { StiExpenseEntriesAudit } from '../../entities/sti_expense_entries_audit.entity';
import { UpdateExpenseSummaryPayload } from '../interfaces/sti-accounting.interface';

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

  async findGroupForBooking(manager: EntityManager, groupId: number) {
    const [group] = await manager.query(
      `SELECT * FROM sti_payment_groups WHERE id = ? FOR UPDATE`,
      [groupId],
    );
    if (!group) return null;

    const items = await manager
      .getRepository(StiExpenseDetails)
      .createQueryBuilder('sed')
      .innerJoin(
        'sti_payment_group_items',
        'i',
        'i.expense_id = sed.expense_id',
      )
      .where('i.group_id = :groupId', { groupId })
      .orderBy('i.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();

    return { group, items };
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

  /**
   * Single STI list: only PAID expenses that are NOT part of any merged payment group.
   */
  async findSinglePaidExpenses(query: {
    search?: string;
    clientId?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 100;

    const qb = this.stiExpenseDetailsRepository
      .createQueryBuilder('sed')
      .where('sed.paymentStatus = :paymentStatus', { paymentStatus: 'PAID' })
      .andWhere(
        `NOT EXISTS (
          SELECT 1
          FROM sti_payment_group_items spgi
          WHERE spgi.expense_id = sed.expense_id
        )`,
      );

    if (query.search?.trim()) {
      const s = `%${query.search.trim()}%`;
      qb.andWhere(
        `(sed.expense_no LIKE :s OR sed.sales_invoice_no LIKE :s OR sed.client_name LIKE :s OR sed.contact_person_name LIKE :s)`,
        { s },
      );
    }
    if (query.clientId) {
      qb.andWhere('sed.clientName = :clientName', { clientName: query.clientId });
    }
    if (query.fromDate) {
      qb.andWhere('sed.paymentDate >= :fromDate', { fromDate: query.fromDate });
    }
    if (query.toDate) {
      qb.andWhere('sed.paymentDate <= :toDate', { toDate: query.toDate });
    }

    const total = await qb.clone().getCount();
    const rows = await qb
      .select([
        'sed.expenseId AS id',
        'sed.expenseNo AS expenseNo',
        'sed.salesInvoiceNo AS salesInvoiceNo',
        'sed.clientId AS clientId',
        'sed.clientName AS clientName',
        'sed.contactPersonName AS contactPerson',
        'sed.expenseAmount AS expenseAmount',
        'sed.expenseType AS expenseType',
        'sed.accountingStatus AS status',
        'sed.accountingStatus AS accountingStatus',
        'sed.paymentStatus AS paymentStatus',
        'sed.postedAmount AS postedAmount',
        'sed.remainingAmount AS remainingAmount',
        'sed.voucherNumber AS voucherNumber',
        'sed.journalEntryId AS journalEntryId',
        'sed.postedAt AS postedAt',
        'sed.createdAt AS createdDate',
        'sed.paymentDate AS invoiceDate',
        'sed.paidByName AS paidByName',
        'sed.receiptNo AS receiptNo',
        'sed.remarks AS remarks',
        'sed.r1 AS r1',
        'sed.r2 AS r2',
      ])
      .orderBy('sed.createdAt', 'DESC')
      .offset((page - 1) * limit)
      .limit(limit)
      .getRawMany();

    return { rows, total };
  }

  /**
   * Merged STI list: only payments recorded in sti_payment_groups.
   */
  async findMergedStiGroups(q: {
    search?: string;
    fromDate?: string;
    toDate?: string;
    page?: number;
    limit?: number;
  }) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 100;
    const where: string[] = ['1=1'];
    const params: any[] = [];

    if (q.fromDate) {
      where.push('DATE(g.payment_date) >= ?');
      params.push(q.fromDate);
    }
    if (q.toDate) {
      where.push('DATE(g.payment_date) <= ?');
      params.push(q.toDate);
    }
    if (q.search?.trim()) {
      const s = `%${q.search.trim()}%`;
      where.push(`(g.group_no LIKE ? OR g.client_name LIKE ? OR g.receiver_name LIKE ?
        OR EXISTS (SELECT 1 FROM sti_payment_group_items i WHERE i.group_id = g.id AND i.expense_no LIKE ?))`);
      params.push(s, s, s, s);
    }

    const w = where.join(' AND ');
    const countRows = await this.stiExpenseDetailsRepository.manager.query(
      `SELECT COUNT(*) AS c FROM sti_payment_groups g WHERE ${w}`,
      params,
    );
    const total = Number(countRows?.[0]?.c ?? 0);

    const rows = await this.stiExpenseDetailsRepository.manager.query(
      `SELECT g.*,
        (SELECT GROUP_CONCAT(i.expense_no ORDER BY i.id SEPARATOR ', ')
           FROM sti_payment_group_items i WHERE i.group_id = g.id) AS expense_nos,
        (SELECT COALESCE(SUM(sed.expense_amount - COALESCE(sed.posted_amount, 0)), 0)
           FROM sti_payment_group_items i
           JOIN sti_expense_details sed ON sed.expense_id = i.expense_id
          WHERE i.group_id = g.id) AS remaining_amount,
        (SELECT COUNT(*) FROM sti_payment_group_items i
           JOIN sti_expense_details sed ON sed.expense_id = i.expense_id
          WHERE i.group_id = g.id AND sed.accounting_status = 'POSTED') AS posted_count
       FROM sti_payment_groups g
       WHERE ${w}
       ORDER BY g.payment_date DESC, g.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, (page - 1) * limit],
    );

    return { rows, total };
  }

  /**
   * Complete details for one Merged STI payment group:
   * header + all included STI lines + accounting summary + journal audit entries.
   */
  async findMergedStiGroupDetail(groupId: number) {
    const manager = this.stiExpenseDetailsRepository.manager;
    const [group] = await manager.query(
      `SELECT g.*,
        ct.voucher_number AS cash_voucher_no,
        ct.status AS cash_tx_status
       FROM sti_payment_groups g
       LEFT JOIN cash_transactions ct ON ct.id = g.cash_transaction_id
       WHERE g.id = ? LIMIT 1`,
      [groupId],
    );
    if (!group) return null;

    const items = await manager.query(
      `SELECT
        i.id,
        i.group_id AS groupId,
        i.expense_id AS expenseId,
        i.expense_no AS expenseNo,
        i.sales_invoice_no AS salesInvoiceNo,
        i.contact_person_name AS contactPerson,
        i.expense_type AS expenseType,
        i.amount,
        sed.r1,
        sed.r2,
        sed.remarks,
        sed.receipt_no AS receiptNo,
        sed.payment_status AS paymentStatus,
        sed.accounting_status AS accountingStatus,
        sed.posted_amount AS postedAmount,
        sed.remaining_amount AS remainingAmount,
        sed.voucher_number AS voucherNumber,
        sed.journal_entry_id AS journalEntryId,
        sed.posted_by_name AS postedByName,
        sed.posted_at AS postedAt
       FROM sti_payment_group_items i
       LEFT JOIN sti_expense_details sed ON sed.expense_id = i.expense_id
       WHERE i.group_id = ?
       ORDER BY i.id ASC`,
      [groupId],
    );

    const expenseIds = items.map((x: any) => Number(x.expenseId)).filter(Boolean);
    const auditEntries = expenseIds.length
      ? await manager.query(
          `SELECT
            sea.id,
            sea.expense_id AS expenseId,
            sea.expense_no AS expenseNo,
            sea.journal_entry_id AS journalEntryId,
            sea.voucher_number AS voucherNumber,
            sea.voucher_date AS voucherDate,
            sea.fiscal_period_id AS fiscalPeriodId,
            sea.booked_amount AS bookedAmount,
            sea.remaining_amount AS remainingAmount,
            sea.total_debit AS totalDebit,
            sea.total_credit AS totalCredit,
            sea.narration,
            sea.entry_status AS entryStatus,
            sea.accounting_status AS accountingStatus,
            sea.posted_by_name AS postedByName,
            sea.received_by_name AS receivedByName,
            sea.created_at AS createdAt
           FROM sti_expense_entries_audit sea
           WHERE sea.expense_id IN (${expenseIds.map(() => '?').join(',')})
           ORDER BY sea.created_at ASC, sea.id ASC`,
          expenseIds,
        )
      : [];

    return { group, items, auditEntries };
  }
}