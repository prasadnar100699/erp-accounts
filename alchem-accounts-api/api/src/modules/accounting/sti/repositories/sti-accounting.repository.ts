// src/modules/accounting/expense/repositories/expense-accounting.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { StiExpenseDetails } from '../../entities/sti_expense_details.entity';
import { StiExpenseEntriesAudit } from '../../entities/sti_expense_entries_audit.entity';
import { UpdateExpenseSummaryPayload } from '../interfaces/sti-accounting.interface';

@Injectable()
export class ExpenseAccountingRepository {
  private readonly logger = new Logger(ExpenseAccountingRepository.name);

  constructor(
    @InjectRepository(StiExpenseDetails)
    private readonly stiExpenseDetailsRepository: Repository<StiExpenseDetails>,
    @InjectDataSource('sales')
    private readonly salesDataSource: DataSource,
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
  /**
   * STI page merged list combines legacy STI groups with PAID groups created by Cashier.
   * Cashier groups are returned with negative IDs to avoid collisions with legacy IDs.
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
    const manager = this.stiExpenseDetailsRepository.manager;
    const cashierWhere: string[] = ["cg.status = 'PAID'"];
    const cashierParams: any[] = [];
    if (q.fromDate) { cashierWhere.push('DATE(cg.payment_date) >= ?'); cashierParams.push(q.fromDate); }
    if (q.toDate) { cashierWhere.push('DATE(cg.payment_date) <= ?'); cashierParams.push(q.toDate); }
    if (q.search?.trim()) {
      const s = `%${q.search.trim()}%`;
      cashierWhere.push(`(cg.group_no LIKE ? OR cg.client_name LIKE ? OR cg.contact_person_name LIKE ?
        OR EXISTS (SELECT 1 FROM sti_cashier_payment_group_items ci
                    WHERE ci.group_id = cg.id AND ci.sti_invoice_no LIKE ?))`);
      cashierParams.push(s, s, s, s);
    }
    const cashierRows = await manager.query(
      `SELECT cg.id, cg.group_no, cg.client_id, cg.client_name,
        NULL AS cash_transaction_id, cg.payment_date, cg.invoice_count AS expense_count,
        cg.total_payable_amount AS total_amount, 'BIF' AS currency_code,
        cg.contact_person_name AS receiver_name, cg.narration, cg.paid_by_name,
        'ACTIVE' AS status,
        (SELECT GROUP_CONCAT(ci.sti_invoice_no ORDER BY ci.id SEPARATOR ', ')
           FROM sti_cashier_payment_group_items ci WHERE ci.group_id = cg.id) AS expense_nos,
        cg.total_payable_amount AS computed_group_total,
        COALESCE((SELECT SUM(a.booked_amount) FROM sti_expense_entries_audit a WHERE a.reference_type = 'STI_CASHIER_GROUP' AND a.reference_id = cg.id AND a.entry_status = 'POSTED'), 0) AS computed_group_posted,
        GREATEST(cg.total_payable_amount - COALESCE((SELECT SUM(a.booked_amount) FROM sti_expense_entries_audit a WHERE a.reference_type = 'STI_CASHIER_GROUP' AND a.reference_id = cg.id AND a.entry_status = 'POSTED'), 0), 0) AS computed_remaining_amount,
        (SELECT COUNT(*) FROM sti_expense_entries_audit a WHERE a.reference_type = 'STI_CASHIER_GROUP' AND a.reference_id = cg.id AND a.entry_status = 'POSTED') AS posted_count, 'PAID' AS payment_status,
        cg.voucher_number AS payment_voucher_number,
        cg.voucher_journal_id AS voucher_journal_id,
        cg.voucher_posted_at AS voucher_posted_at,
        cg.voucher_posted_by_name AS voucher_posted_by_name,
        'CASHIER' AS source_type
       FROM sti_cashier_payment_groups cg
       WHERE ${cashierWhere.join(' AND ')}
       ORDER BY cg.payment_date DESC, cg.id DESC`,
      cashierParams,
    );

    const combined = cashierRows.map((row: any) => ({ ...row, id: -Number(row.id) }))
      .sort((a: any, b: any) =>
        new Date(b.payment_date ?? 0).getTime() - new Date(a.payment_date ?? 0).getTime()
        || Number(b.id) - Number(a.id),
      );
    const total = cashierRows.length;
    return { rows: combined.slice((page - 1) * limit, page * limit), total };
  }

  async findMergedStiGroupDetail(groupId: number) {
    const manager = this.stiExpenseDetailsRepository.manager;
    if (groupId < 0) {
      const cashierGroupId = Math.abs(groupId);
      const [cashierGroup] = await manager.query(
        `SELECT id, group_no, client_id, client_name, contact_person_id,
          contact_person_name, invoice_count, total_original_amount,
          total_payable_amount, payment_date, paid_by, paid_by_name,
          status, narration, created_at, voucher_journal_id, voucher_number,
          voucher_posted_at, voucher_posted_by, voucher_posted_by_name
         FROM sti_cashier_payment_groups WHERE id = ? AND status = 'PAID' LIMIT 1`,
        [cashierGroupId],
      );
      if (!cashierGroup) return null;
      const items = await manager.query(
        `SELECT id, sales_sti_invoice_id AS expenseId,
          sti_invoice_no AS expenseNo, sales_invoice_id AS salesInvoiceId,
          original_amount AS originalAmount, payable_amount AS amount
         FROM sti_cashier_payment_group_items
         WHERE group_id = ? ORDER BY id ASC`,
        [cashierGroupId],
      );
      const salesStiIds = items.map((item: any) => Number(item.expenseId)).filter((id: number) => Number.isFinite(id));
      const salesRemarks = salesStiIds.length
        ? await this.salesDataSource.query(
            `SELECT sti_invoice AS id, r1, r2 FROM sti_invoice WHERE sti_invoice IN (${salesStiIds.map(() => '?').join(',')})`,
            salesStiIds,
          )
        : [];
      const remarksByInvoiceId = new Map<number, { r1: string | null; r2: string | null }>();
      for (const row of salesRemarks) {
        remarksByInvoiceId.set(Number(row.id), { r1: row.r1 ?? null, r2: row.r2 ?? null });
      }
      const totalAmount = Number(cashierGroup.total_payable_amount ?? 0);
      const auditEntries = await manager.query(
        `SELECT id, journal_entry_id AS journalEntryId, voucher_number AS voucherNumber,
                voucher_date AS voucherDate, fiscal_period_id AS fiscalPeriodId,
                booked_amount AS bookedAmount, remaining_amount AS remainingAmount,
                total_debit AS totalDebit, total_credit AS totalCredit, narration,
                entry_status AS entryStatus, accounting_status AS accountingStatus,
                posted_by AS postedBy, posted_by_name AS postedByName, created_at AS createdAt
         FROM sti_expense_entries_audit
         WHERE reference_type = 'STI_CASHIER_GROUP' AND reference_id = ?
         ORDER BY created_at, id`, [cashierGroupId],
      );
      return {
        group: {
          ...cashierGroup,
          id: groupId,
          group_no: cashierGroup.group_no,
          client_id: cashierGroup.client_id,
          client_name: cashierGroup.client_name,
          cash_transaction_id: null,
          payment_date: cashierGroup.payment_date,
          expense_count: Number(cashierGroup.invoice_count ?? items.length),
          total_amount: totalAmount,
          currency_code: 'BIF',
          receiver_name: cashierGroup.contact_person_name ?? '',
          paid_by_name: cashierGroup.paid_by_name ?? '',
          status: 'ACTIVE',
          computed_group_total: totalAmount,
          computed_group_posted: auditEntries.reduce((sum: number, a: any) => sum + Number(a.bookedAmount || 0), 0),
          computed_remaining_amount: Math.max(totalAmount - auditEntries.reduce((sum: number, a: any) => sum + Number(a.bookedAmount || 0), 0), 0),
          source_type: 'CASHIER',
          payment_status: 'PAID',
          voucher_journal_id: cashierGroup.voucher_journal_id,
          payment_voucher_number: cashierGroup.voucher_number,
          voucher_posted_at: cashierGroup.voucher_posted_at,
          voucher_posted_by_name: cashierGroup.voucher_posted_by_name,
        },
        items: items.map((item: any) => ({
          id: Number(item.id),
          expenseId: Number(item.expenseId),
          expenseNo: item.expenseNo ?? '',
          salesInvoiceNo: '',
          contactPerson: cashierGroup.contact_person_name ?? '',
          expenseType: 'STI',
          amount: Number(item.amount ?? 0),
          originalAmount: Number(item.originalAmount ?? item.amount ?? 0),
          r1: remarksByInvoiceId.get(Number(item.expenseId))?.r1 ?? null,
          r2: remarksByInvoiceId.get(Number(item.expenseId))?.r2 ?? null,
          remarks: remarksByInvoiceId.get(Number(item.expenseId))?.r2 ?? null,
        })),
        auditEntries,
      };
    }
    const [group] = await manager.query(
      `SELECT g.*,
        ct.voucher_number AS cash_voucher_no,
        ct.status AS cash_tx_status,
        (SELECT COALESCE(SUM(i.amount), 0)
           FROM sti_payment_group_items i WHERE i.group_id = g.id) AS computed_group_total,
        (SELECT COALESCE(SUM(a.booked_amount), 0)
           FROM sti_payment_group_jv_audit a
          WHERE a.group_id = g.id AND a.entry_status = 'POSTED') AS computed_group_posted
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
        sed.payment_date AS paymentDate,
        sed.paid_at AS paidAt,
        sed.paid_by_name AS paidByName
       FROM sti_payment_group_items i
       LEFT JOIN sti_expense_details sed ON sed.id = i.sti_expense_details_id
       WHERE i.group_id = ?
       ORDER BY i.id ASC`,
      [groupId],
    );

    const auditEntries = await manager.query(
      `SELECT
         a.id,
         a.group_id AS groupId,
         a.journal_entry_id AS journalEntryId,
         a.voucher_number AS voucherNumber,
         a.voucher_date AS voucherDate,
         a.fiscal_period_id AS fiscalPeriodId,
         a.booked_amount AS bookedAmount,
         a.narration,
         a.entry_status AS entryStatus,
         a.posted_by AS postedBy,
         a.posted_by_name AS postedByName,
         a.created_at AS createdAt
       FROM sti_payment_group_jv_audit a
       WHERE a.group_id = ?
       ORDER BY a.created_at ASC, a.id ASC`,
      [groupId],
    );

    return { group, items, auditEntries };
  }
}
