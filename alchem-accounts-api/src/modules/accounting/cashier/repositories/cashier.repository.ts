// src/modules/accounting/cashier/repositories/cashier.repository.ts
import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, Repository, SelectQueryBuilder } from 'typeorm';

import { StiInvoice } from '../../integration/entities/sti-invoice.entity';
import { SalesHead } from '../../integration/entities/sales-head.entity';
import { ClientMaster } from '../../integration/entities/client-master.entity';
import { ClientContactDetails } from '../../integration/entities/client-contact-details.entity';
import { StiExpenseDetails } from '../../entities/sti_expense_details.entity';
import { CashierQueryDto } from '../../cashier/dto/cashier-query.dto';
import {
  CreateStiExpenseDetailsPayload,
  ExpenseForConfirmationRaw,
  PaginatedRaw,
  SiExpenseDetailRaw,
  SiExpenseAuditRaw,
  SiExpenseRaw,
  VoucherPrintRaw,
} from '../interfaces/si-expense.interface';

@Injectable()
export class CashierRepository {
  private readonly logger = new Logger(CashierRepository.name);

  constructor(
    @InjectRepository(StiInvoice, 'sales')
    private readonly stiInvoiceRepository: Repository<StiInvoice>,
    @InjectRepository(StiExpenseDetails)
    private readonly stiExpenseDetailsRepository: Repository<StiExpenseDetails>,
    // Default (unnamed) connection == Accounts DB, matching where
    // StiExpenseDetails is registered in CashierModule.
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Fetches paginated SI Expenses for the Cashier module.
   *
   * Business rule (non-negotiable, always applied regardless of query
   * params): only approved invoices (sales_head.approval_status =
   * 'APPROVED') that are still unpaid (sti_invoice.invoice_status =
   * 'UNPAID' or NULL) are returned -- a cashier can only pay pending
   * expenses.
   */
  async findSiExpenses(query: CashierQueryDto): Promise<PaginatedRaw<SiExpenseRaw>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const baseQb = this.stiInvoiceRepository
      .createQueryBuilder('sti')
      .innerJoin(SalesHead, 'sh', 'sh.salesInvId = sti.salesInvId')
      .leftJoin(ClientMaster, 'cm', 'cm.clientId = sti.clientId')
      .leftJoin(ClientContactDetails, 'ccd', 'ccd.contactId = sti.contactPersonId')
      .where('sh.approvalStatus = :approvalStatus', { approvalStatus: 'APPROVED' })
      .andWhere(
        new Brackets((qbx) => {
          qbx
            .where('sti.invoiceStatus = :unpaidStatus', { unpaidStatus: 'UNPAID' })
            .orWhere('sti.invoiceStatus IS NULL');
        }),
      );

    this.applyFilters(baseQb, query);

    const confirmedIds = await this.getConfirmedExpenseIds();
    if (confirmedIds.length) {
      baseQb.andWhere('sti.id NOT IN (:...confirmedIds)', { confirmedIds });
    }

    try {
      const total = await baseQb.clone().getCount();

      const dataQb = baseQb
        .clone()
        .select([
          'sti.id AS id',
          'sti.stiInvNo AS expenseNo',
          'sh.salesInvNo AS salesInvoiceNo',
          'sti.clientId AS clientId',
          'cm.clientName AS clientName',
          'ccd.contactName AS contactPerson',
          'sti.commissionAmt AS expenseAmount',
          'sti.invoiceType AS expenseType',
          'sti.invoiceStatus AS status',
          'sti.createdDate AS createdDate',
          'sh.invoiceDate AS invoiceDate',
          'sti.r1 AS r1',
          'sti.r2 AS r2',
        ])
        .orderBy('sti.createdDate', 'DESC')
        .offset((page - 1) * limit)
        .limit(limit);

      const rows = await dataQb.getRawMany<SiExpenseRaw>();

      return { rows, total };
    } catch (error) {
      this.logger.error(
        `Failed to fetch SI expenses: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  /**
   * Fetches a single SI Expense from the SALES database (never Accounts DB)
   * for Confirm Payment validation. Returns null if no such expense exists.
   */
  async findExpenseById(expenseId: number): Promise<ExpenseForConfirmationRaw | null> {
    try {
      const raw = await this.stiInvoiceRepository
        .createQueryBuilder('sti')
        .innerJoin(SalesHead, 'sh', 'sh.salesInvId = sti.salesInvId')
        .leftJoin(ClientMaster, 'cm', 'cm.clientId = sti.clientId')
        .leftJoin(ClientContactDetails, 'ccd', 'ccd.contactId = sti.contactPersonId')
        .where('sti.id = :expenseId', { expenseId })
        .select([
          'sti.id AS id',
          'sti.stiInvNo AS expenseNo',
          'sh.salesInvId AS salesInvoiceId',
          'sh.salesInvNo AS salesInvoiceNo',
          'sti.companyKey AS companyKey',
          'sti.clientId AS clientId',
          'cm.clientName AS clientName',
          'sti.contactPersonId AS contactPersonId',
          'ccd.contactName AS contactPersonName',
          'sti.commissionAmt AS expenseAmount',
          'sti.invoiceType AS expenseType',
          'sti.invoiceStatus AS invoiceStatus',
          'sh.approvalStatus AS approvalStatus',
          'sti.r1 AS r1',
          'sti.r2 AS r2',
        ])
        .getRawOne<ExpenseForConfirmationRaw>();

      return raw ?? null;
    } catch (error) {
      this.logger.error(
        `Failed to fetch expense ${expenseId} for confirmation: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  /**
   * Checks the Accounts database for an existing sti_expense_details record
   * for this expense_id (which is UNIQUE). Used for the early 409 check.
   */
  async exists(expenseId: number): Promise<boolean> {
    try {
      const count = await this.stiExpenseDetailsRepository.count({
        where: { expenseId },
      });
      return count > 0;
    } catch (error) {
      this.logger.error(
        `Failed to check existing payment for expense ${expenseId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  /**
   * Inserts the payment snapshot into sti_expense_details inside a
   * transaction (begin -> insert -> commit, rollback on error). Re-checks
   * uniqueness inside the transaction as a race-condition guard, so a
   * concurrent confirm on the same expense still surfaces as 409 instead
   * of a raw unique-constraint DB error.
   */
  async createPayment(
    payload: CreateStiExpenseDetailsPayload,
    afterInsert?: (manager: EntityManager, saved: StiExpenseDetails) => Promise<void>,
  ): Promise<StiExpenseDetails> {
    return this.dataSource.transaction<StiExpenseDetails>(async (manager) => {
      const repo = manager.getRepository(StiExpenseDetails);

      if ((await repo.count({ where: { expenseId: payload.expenseId } })) > 0) {
        throw new ConflictException('Expense already confirmed.');
      }

      // Object.assign avoids repo.create()'s DeepPartial overload resolution,
      // which mis-resolves to the array overload when payload fields are
      // typed as `T | null` rather than `T | undefined`.
      const entity = Object.assign(new StiExpenseDetails(), payload);

      let saved: StiExpenseDetails;
      try {
        saved = await repo.save(entity);
      } catch (error) {
        this.logger.error(
          `Failed to insert sti_expense_details for expense ${payload.expenseId}: ${(error as Error).message}`,
          (error as Error).stack,
        );
        throw error;
      }

      if (afterInsert) await afterInsert(manager, saved);
      return saved;
    });
  }

  /**
   * Returns the set of expense_ids that already have a PAID snapshot in
   * sti_expense_details (Accounts DB). Sales DB's invoice_status is never
   * updated by Confirm Payment (Phase 1), so this is the only source of
   * truth for "already confirmed" from this module's perspective -- used
   * to keep confirmed expenses out of the pending SI Expenses list.
   */
  private async getConfirmedExpenseIds(): Promise<number[]> {
    try {
      const rows = await this.stiExpenseDetailsRepository
        .createQueryBuilder('sed')
        .select('sed.expenseId', 'expenseId')
        .where('sed.paymentStatus = :status', { status: 'PAID' })
        .getRawMany<{ expenseId: number }>();

      return rows.map((r) => Number(r.expenseId));
    } catch (error) {
      this.logger.error(
        `Failed to fetch confirmed expense ids: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  private applyFilters(qb: SelectQueryBuilder<StiInvoice>, query: CashierQueryDto): void {
    if (query.search) {
      qb.andWhere(
        new Brackets((qbx) => {
          qbx
            .where('sti.stiInvNo LIKE :search', { search: `%${query.search}%` })
            .orWhere('sh.salesInvNo LIKE :search', { search: `%${query.search}%` })
            .orWhere('cm.clientName LIKE :search', { search: `%${query.search}%` })
            .orWhere('ccd.contactName LIKE :search', { search: `%${query.search}%` });
        }),
      );
    }

    if (query.clientId) {
      qb.andWhere('sti.clientId = :clientId', { clientId: query.clientId });
    }

    if (query.fromDate) {
      qb.andWhere('DATE(sti.createdDate) >= :fromDate', { fromDate: query.fromDate });
    }

    if (query.toDate) {
      qb.andWhere('DATE(sti.createdDate) <= :toDate', { toDate: query.toDate });
    }
  }

  /**
   * Count-only version of the pending-expenses query used by
   * findSiExpenses -- same business rules (approved, unpaid, not already
   * confirmed) but skips the row fetch/joins-for-display, for the KPI card.
   */
  async countPendingExpenses(): Promise<number> {
    const qb = this.stiInvoiceRepository
      .createQueryBuilder('sti')
      .innerJoin(SalesHead, 'sh', 'sh.salesInvId = sti.salesInvId')
      .where('sh.approvalStatus = :approvalStatus', { approvalStatus: 'APPROVED' })
      .andWhere(
        new Brackets((qbx) => {
          qbx
            .where('sti.invoiceStatus = :unpaidStatus', { unpaidStatus: 'UNPAID' })
            .orWhere('sti.invoiceStatus IS NULL');
        }),
      );

    const confirmedIds = await this.getConfirmedExpenseIds();
    if (confirmedIds.length) {
      qb.andWhere('sti.id NOT IN (:...confirmedIds)', { confirmedIds });
    }

    try {
      return await qb.getCount();
    } catch (error) {
      this.logger.error(
        `Failed to count pending expenses: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  /**
   * Reads today's confirmed-payment stats straight from sti_expense_details
   * (Accounts DB) -- the only place Confirm Payment ever writes to. "Today"
   * is keyed off created_at (when the payment was actually confirmed), not
   * payment_date (which the cashier can pick freely and may be backdated).
   */
  async getTodaysPaymentsSummary(): Promise<{ count: number; amount: number }> {
    try {
      const raw = await this.stiExpenseDetailsRepository
        .createQueryBuilder('sed')
        .select('COUNT(*)', 'count')
        .addSelect('COALESCE(SUM(sed.expenseAmount), 0)', 'amount')
        .where('sed.paymentStatus = :status', { status: 'PAID' })
        .andWhere('DATE(sed.createdAt) = CURDATE()')
        .getRawOne<{ count: string; amount: string }>();

      return {
        count: Number(raw?.count ?? 0),
        amount: Number(raw?.amount ?? 0),
      };
    } catch (error) {
      this.logger.error(
        `Failed to fetch today's payments summary: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }


  /**
   * Lists paid SI Expenses (from sti_expense_details – Accounts DB).
   * This is the source of truth for confirmed payments: "paid" here means
   * the cashier has confirmed/handed over the cash (payment_status = PAID),
   * independent of whether accounting has booked it yet. Accounting status
   * (PENDING/PARTIAL/POSTED) is returned per row so the Expenses screen can
   * filter/badge on it client-side, but it no longer excludes rows from
   * this list.
   */
  async findPaidSiExpenses(query: CashierQueryDto): Promise<PaginatedRaw<SiExpenseRaw>> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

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

    // Optional filters
    if (query.search) {
      qb.andWhere(
        new Brackets((qbx) => {
          qbx
            .where('sed.expenseNo LIKE :search', { search: `%${query.search}%` })
            .orWhere('sed.salesInvoiceNo LIKE :search', { search: `%${query.search}%` })
            .orWhere('sed.clientName LIKE :search', { search: `%${query.search}%` })
            .orWhere('sed.contactPersonName LIKE :search', { search: `%${query.search}%` });
        }),
      );
    }

    if (query.clientId) {
      qb.andWhere('sed.clientId = :clientId', { clientId: query.clientId });
    }

    if (query.fromDate) {
      qb.andWhere('DATE(sed.paymentDate) >= :fromDate', { fromDate: query.fromDate });
    }

    if (query.toDate) {
      qb.andWhere('DATE(sed.paymentDate) <= :toDate', { toDate: query.toDate });
    }

    try {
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
          'sed.paymentDate AS invoiceDate', // used as paymentDate
          'sed.paidByName AS paidByName',
          'sed.receiptNo AS receiptNo',
          'sed.remarks AS remarks',
          'sed.r1 AS r1',
          'sed.r2 AS r2',
        ])
        .orderBy('sed.createdAt', 'DESC')
        .offset((page - 1) * limit)
        .limit(limit)
        .getRawMany<SiExpenseRaw>();

      return { rows, total };
    } catch (error) {
      this.logger.error(
        `Failed to fetch paid SI expenses: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }
  async findExpenseDetailById(expenseId: number): Promise<SiExpenseDetailRaw | null> {
    try {
      const raw = await this.stiExpenseDetailsRepository
        .createQueryBuilder('sed')
        .where('sed.expenseId = :expenseId', { expenseId })
        .select([
          'sed.id AS id',
          'sed.expenseId AS expenseId',
          'sed.expenseNo AS expenseNo',
          'sed.salesInvoiceId AS salesInvoiceId',
          'sed.salesInvoiceNo AS salesInvoiceNo',
          'sed.companyKey AS companyKey',
          'sed.clientId AS clientId',
          'sed.clientName AS clientName',
          'sed.contactPersonId AS contactPersonId',
          'sed.contactPersonName AS contactPersonName',
          'sed.expenseAmount AS expenseAmount',
          'sed.postedAmount AS postedAmount',
          'sed.remainingAmount AS remainingAmount',
          'sed.expenseType AS expenseType',
          'sed.expenseStatus AS expenseStatus',
          'sed.paymentDate AS paymentDate',
          'sed.remarks AS remarks',
          'sed.r1 AS r1',
          'sed.r2 AS r2',
          'sed.journalEntryId AS journalEntryId',
          'sed.voucherNumber AS voucherNumber',
          'sed.accountingStatus AS accountingStatus',
          'sed.postedBy AS postedBy',
          'sed.postedByName AS postedByName',
          'sed.postedAt AS postedAt',
          'sed.accountingNarration AS accountingNarration',
          'sed.receiptNo AS receiptNo',
          'sed.paidBy AS paidBy',
          'sed.paidByName AS paidByName',
          'sed.paymentStatus AS paymentStatus',
          'sed.sourceSystem AS sourceSystem',
          'sed.sourceExpenseId AS sourceExpenseId',
          'sed.createdAt AS createdAt',
          'sed.updatedAt AS updatedAt',
        ])
        .getRawOne<SiExpenseDetailRaw>();

      return raw ?? null;
    } catch (error) {
      this.logger.error(
        `Failed to fetch expense detail ${expenseId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  async findAuditEntriesByExpenseId(expenseId: number): Promise<SiExpenseAuditRaw[]> {
    try {
      const rows = await this.dataSource
        .createQueryBuilder()
        .select([
          'sea.id AS id',
          'sea.expense_id AS expenseId',
          'sea.journal_entry_id AS journalEntryId',
          'sea.voucher_number AS voucherNumber',
          'sea.voucher_date AS voucherDate',
          'sea.fiscal_period_id AS fiscalPeriodId',
          'sea.booked_amount AS bookedAmount',
          'sea.remaining_amount AS remainingAmount',
          'sea.total_debit AS totalDebit',
          'sea.total_credit AS totalCredit',
          'sea.narration AS narration',
          'sea.entry_status AS entryStatus',
          'sea.accounting_status AS accountingStatus',
          'sea.posted_by AS postedBy',
          'sea.posted_by_name AS postedByName',
          'sea.received_by_name AS receivedByName',
          'sea.reference_type AS referenceType',
          'sea.reference_id AS referenceId',
          'sea.remarks AS remarks',
          'sea.created_at AS createdAt',
          // Prefer debited non-cash account; if the only debit is cash/bank,
          // fall back to the credited non-cash account (covers inverted lines).
          `(
            SELECT coa.name
            FROM journal_lines jl
            JOIN chart_of_accounts coa ON coa.id = jl.account_id
            WHERE jl.journal_id = sea.journal_entry_id
              AND jl.debit > 0
              AND (coa.account_type IS NULL OR UPPER(coa.account_type) NOT IN ('CASH', 'BANK', 'CASH_AND_BANK'))
            ORDER BY jl.id ASC
            LIMIT 1
          )`,
          // fallback when every debit line is cash/bank
          `COALESCE(
            (
              SELECT coa.name
              FROM journal_lines jl
              JOIN chart_of_accounts coa ON coa.id = jl.account_id
              WHERE jl.journal_id = sea.journal_entry_id
                AND jl.debit > 0
                AND (coa.account_type IS NULL OR UPPER(coa.account_type) NOT IN ('CASH', 'BANK', 'CASH_AND_BANK'))
              ORDER BY jl.id ASC
              LIMIT 1
            ),
            (
              SELECT coa.name
              FROM journal_lines jl
              JOIN chart_of_accounts coa ON coa.id = jl.account_id
              WHERE jl.journal_id = sea.journal_entry_id
                AND jl.credit > 0
                AND (coa.account_type IS NULL OR UPPER(coa.account_type) NOT IN ('CASH', 'BANK', 'CASH_AND_BANK'))
              ORDER BY jl.id ASC
              LIMIT 1
            ),
            (
              SELECT coa.name
              FROM journal_lines jl
              JOIN chart_of_accounts coa ON coa.id = jl.account_id
              WHERE jl.journal_id = sea.journal_entry_id
                AND jl.debit > 0
              ORDER BY jl.id ASC
              LIMIT 1
            )
          ) AS ledgerName`,
        ])
        .from('sti_expense_entries_audit', 'sea')
        .where('sea.expense_id = :expenseId', { expenseId })
        .orderBy('sea.created_at', 'ASC')
        .getRawMany<SiExpenseAuditRaw>();

      return rows;
    } catch (error) {
      this.logger.error(
        `Failed to fetch audit entries for expense ${expenseId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  /**
   * Print payload for one booking (audit row).
   * Ledger name = credited account (other ledger / nature of expense
   * when cash was debited on the journal).
   */
  async findVoucherPrintData(
    expenseId: number,
    auditId: number,
  ): Promise<VoucherPrintRaw | null> {
    try {
      const raw = await this.dataSource
        .createQueryBuilder()
        .select([
          'sea.id AS auditId',
          'sea.expense_id AS expenseId',
          'sea.journal_entry_id AS journalEntryId',
          'sea.voucher_number AS voucherNumber',
          'sea.voucher_date AS voucherDate',
          'sea.booked_amount AS bookedAmount',
          'sea.narration AS narration',
          'sea.received_by_name AS receivedByName',
          'sea.posted_by_name AS postedByName',
          // Credit side = other ledger (expense / payee account)
          `(
            SELECT coa.name
            FROM journal_lines jl
            JOIN chart_of_accounts coa ON coa.id = jl.account_id
            WHERE jl.journal_id = sea.journal_entry_id
              AND jl.credit > 0
            ORDER BY jl.id ASC
            LIMIT 1
          ) AS ledgerName`,
        ])
        .from('sti_expense_entries_audit', 'sea')
        .where('sea.expense_id = :expenseId', { expenseId })
        .andWhere('sea.id = :auditId', { auditId })
        .getRawOne<VoucherPrintRaw>();

      return raw ?? null;
    } catch (error) {
      this.logger.error(
        `Failed to fetch voucher print data expense=${expenseId} audit=${auditId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }

  /** Same projection as findExpenseById, for many ids (Sales DB). */
  async findExpensesByIds(ids: number[]): Promise<ExpenseForConfirmationRaw[]> {
    if (!ids.length) return [];
    return this.stiInvoiceRepository
      .createQueryBuilder('sti')
      .innerJoin(SalesHead, 'sh', 'sh.salesInvId = sti.salesInvId')
      .leftJoin(ClientMaster, 'cm', 'cm.clientId = sti.clientId')
      .leftJoin(ClientContactDetails, 'ccd', 'ccd.contactId = sti.contactPersonId')
      .where('sti.id IN (:...ids)', { ids })
      .select([
        'sti.id AS id',
        'sti.stiInvNo AS expenseNo',
        'sh.salesInvId AS salesInvoiceId',
        'sh.salesInvNo AS salesInvoiceNo',
        'sti.companyKey AS companyKey',
        'sti.clientId AS clientId',
        'cm.clientName AS clientName',
        'sti.contactPersonId AS contactPersonId',
        'ccd.contactName AS contactPersonName',
        'sti.commissionAmt AS expenseAmount',
        'sti.invoiceType AS expenseType',
        'sti.invoiceStatus AS invoiceStatus',
        'sh.approvalStatus AS approvalStatus',
        'sti.r1 AS r1',
        'sti.r2 AS r2',
      ])
      .getRawMany<ExpenseForConfirmationRaw>();
  }

async createMergedPayments(
  payloads: CreateStiExpenseDetailsPayload[],
  header: {
    companyKey: number | null; clientId: number | null; clientName: string;
    paymentDate: string; total: number; currency: string;
    receiverName: string; narration: string; paidBy: number; paidByName: string;
  },
  insertCash: (manager: EntityManager) => Promise<number>,
): Promise<{ cashTransactionId: number; groupId: number; groupNo: string; saved: StiExpenseDetails[] }> {
  return this.dataSource.transaction(async (manager) => {
    const repo = manager.getRepository(StiExpenseDetails);

    const dupes = await repo
      .createQueryBuilder('sed')
      .where('sed.expenseId IN (:...ids)', { ids: payloads.map((p) => p.expenseId) })
      .getCount();
    if (dupes > 0) {
      throw new ConflictException(
        'One or more of the selected expenses were already confirmed. Refresh and try again.',
      );
    }

    const cashTransactionId = await insertCash(manager);

    const saved: StiExpenseDetails[] = [];
    for (const p of payloads) {
      const entity = Object.assign(new StiExpenseDetails(), p, {
        receiptNo: `CT-${cashTransactionId}`,
      });
      saved.push(await repo.save(entity));
    }

    // history header
    const ins = await manager.query(
      `INSERT INTO sti_payment_groups
       (company_key, client_id, client_name, cash_transaction_id, payment_date,
        expense_count, total_amount, currency_code, receiver_name, narration,
        paid_by, paid_by_name, status)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?, 'PAID')`,
      [
        header.companyKey, header.clientId, header.clientName, cashTransactionId,
        header.paymentDate, payloads.length, header.total, header.currency,
        header.receiverName, header.narration, header.paidBy, header.paidByName,
      ],
    );
    const groupId = Number(ins.insertId);
    const groupNo = `STIP-${String(groupId).padStart(6, '0')}-${new Date().getFullYear()}`;
    await manager.query(`UPDATE sti_payment_groups SET group_no = ? WHERE id = ?`, [groupNo, groupId]);

    // history lines
    for (const s of saved) {
      await manager.query(
        `INSERT INTO sti_payment_group_items
         (group_id, expense_id, sti_expense_details_id, expense_no, sales_invoice_no,
          contact_person_name, expense_type, amount)
         VALUES (?,?,?,?,?,?,?,?)`,
        [groupId, s.expenseId, s.id, s.expenseNo, s.salesInvoiceNo,
         s.contactPersonName, s.expenseType, s.expenseAmount],
      );
    }

    return { cashTransactionId, groupId, groupNo, saved };
  });
}

  async findStiCashEligibleInvoices(q: {
    search?: string;
    status?: string;
    fromDate?: string;
    toDate?: string;
    page: number;
    limit: number;
  }) {
    const where: string[] = [
      `g.status = 'ACTIVE'`,
      `EXISTS (
        SELECT 1
          FROM sti_payment_group_jv_audit a
         WHERE a.group_id = g.id
           AND a.entry_status = 'POSTED'
      )`,
    ];
    const params: any[] = [];

    if (q.status) {
      where.push(`COALESCE(sed.payment_status, 'PENDING') = ?`);
      params.push(q.status);
    }
    if (q.fromDate) {
      where.push('DATE(g.payment_date) >= ?');
      params.push(q.fromDate);
    }
    if (q.toDate) {
      where.push('DATE(g.payment_date) <= ?');
      params.push(q.toDate);
    }
    if (q.search?.trim()) {
      const search = `%${q.search.trim()}%`;
      where.push(`(
        i.expense_no LIKE ? OR i.sales_invoice_no LIKE ?
        OR g.client_name LIKE ? OR g.group_no LIKE ?
      )`);
      params.push(search, search, search, search);
    }

    const predicate = where.join(' AND ');
    const from = `FROM sti_payment_group_items i
      JOIN sti_payment_groups g ON g.id = i.group_id
      JOIN sti_expense_details sed ON sed.id = i.sti_expense_details_id`;
    const countRows = await this.dataSource.query(
      `SELECT COUNT(*) AS total ${from} WHERE ${predicate}`,
      params,
    );
    const total = Number(countRows?.[0]?.total ?? 0);
    const rows = await this.dataSource.query(
      `SELECT
         i.expense_id AS expenseId,
         i.expense_no AS expenseNo,
         i.sales_invoice_no AS salesInvoiceNo,
         g.client_id AS clientId,
         g.client_name AS clientName,
         i.contact_person_name AS contactPersonName,
         i.amount AS groupAmount,
         COALESCE((
           SELECT SUM(a.booked_amount)
             FROM sti_payment_group_jv_audit a
            WHERE a.group_id = g.id
              AND a.entry_status = 'POSTED'
         ), 0) AS allocatedAmount,
         (
           SELECT COUNT(*)
             FROM sti_payment_group_jv_audit a
            WHERE a.group_id = g.id
              AND a.entry_status = 'POSTED'
         ) AS jvCount,
         COALESCE(sed.payment_status, 'PENDING') AS paymentStatus,
         sed.payment_date AS paymentDate,
         sed.paid_at AS paidAt,
         sed.paid_by_name AS paidByName,
         i.expense_type AS expenseType
       ${from}
       WHERE ${predicate}
       ORDER BY g.payment_date DESC, i.id ASC
       LIMIT ? OFFSET ?`,
      [...params, q.limit, (q.page - 1) * q.limit],
    );

    return { rows, total };
  }

  async markStiCashInvoicePaid(
    expenseId: number,
    payload: { paymentDate: string; paidBy: number; paidByName: string },
  ) {
    return this.dataSource.transaction(async (manager) => {
      const [row] = await manager.query(
        `SELECT sed.id, sed.payment_status AS paymentStatus
           FROM sti_expense_details sed
           JOIN sti_payment_group_items i ON i.sti_expense_details_id = sed.id
           JOIN sti_payment_groups g ON g.id = i.group_id
          WHERE sed.expense_id = ?
            AND g.status = 'ACTIVE'
            AND EXISTS (
              SELECT 1
                FROM sti_payment_group_jv_audit a
               WHERE a.group_id = g.id
                 AND a.entry_status = 'POSTED'
            )
          LIMIT 1
          FOR UPDATE`,
        [expenseId],
      );
      if (!row) {
        throw new NotFoundException('Eligible STI invoice not found.');
      }
      if (row.paymentStatus === 'PAID') {
        throw new ConflictException('STI invoice is already paid.');
      }
      if (row.paymentStatus === 'CANCELLED') {
        throw new ConflictException('Cancelled STI invoice cannot be marked paid.');
      }

      await manager.query(
        `UPDATE sti_expense_details
            SET payment_status = 'PAID',
                payment_date = ?,
                paid_by = ?,
                paid_by_name = ?,
                paid_at = NOW()
          WHERE id = ?`,
        [payload.paymentDate, payload.paidBy, payload.paidByName, row.id],
      );
      return {
        expenseId,
        paymentStatus: 'PAID',
        paymentDate: payload.paymentDate,
        paidBy: payload.paidBy,
        paidByName: payload.paidByName,
      };
    });
  }

  /** History list (one row per merged payment) */
  async findStiPaymentGroups(q: {
    search?: string; fromDate?: string; toDate?: string; clientId?: number;
    page: number; limit: number;
  }) {
    const where: string[] = [`1=1`];
    const params: any[] = [];
    if (q.clientId) { where.push(`g.client_id = ?`); params.push(q.clientId); }
    if (q.fromDate) { where.push(`DATE(g.payment_date) >= ?`); params.push(q.fromDate); }
    if (q.toDate)   { where.push(`DATE(g.payment_date) <= ?`); params.push(q.toDate); }
    if (q.search?.trim()) {
      where.push(`(g.group_no LIKE ? OR g.client_name LIKE ? OR g.receiver_name LIKE ?
        OR EXISTS (SELECT 1 FROM sti_payment_group_items i
                  WHERE i.group_id = g.id AND i.expense_no LIKE ?))`);
      const s = `%${q.search.trim()}%`;
      params.push(s, s, s, s);
    }
    const w = where.join(' AND ');
    const total = Number(
      (await this.dataSource.query(`SELECT COUNT(*) c FROM sti_payment_groups g WHERE ${w}`, params))[0]?.c ?? 0,
    );
    const rows = await this.dataSource.query(
      `SELECT g.*,
        (SELECT GROUP_CONCAT(i.expense_no ORDER BY i.id SEPARATOR ', ')
            FROM sti_payment_group_items i WHERE i.group_id = g.id) AS expense_nos,
        (SELECT COALESCE(SUM(i.amount), 0)
            FROM sti_payment_group_items i WHERE i.group_id = g.id) AS computed_group_total,
        (SELECT COALESCE(SUM(a.booked_amount), 0)
            FROM sti_payment_group_jv_audit a
           WHERE a.group_id = g.id AND a.entry_status = 'POSTED') AS computed_group_posted,
        GREATEST(
          (SELECT COALESCE(SUM(i.amount), 0)
             FROM sti_payment_group_items i WHERE i.group_id = g.id)
          - (SELECT COALESCE(SUM(a.booked_amount), 0)
               FROM sti_payment_group_jv_audit a
              WHERE a.group_id = g.id AND a.entry_status = 'POSTED'),
          0
        ) AS computed_remaining_amount,
        (SELECT COUNT(*) FROM sti_payment_group_jv_audit a
          WHERE a.group_id = g.id AND a.entry_status = 'POSTED') AS posted_count
      FROM sti_payment_groups g WHERE ${w}
      ORDER BY g.payment_date DESC, g.id DESC LIMIT ? OFFSET ?`,
      [...params, q.limit, (q.page - 1) * q.limit],
    );
    return { rows, total };
  }

  async findStiPaymentGroupItems(groupId: number) {
    return this.dataSource.query(
      `SELECT * FROM sti_payment_group_items WHERE group_id = ? ORDER BY id`,
      [groupId],
    );
  }


  async markSalesStiInvoicesPaid(
    expenseIds: number[],
    payload: {
      paidBy: number;
      paymentDate: string;
    },
  ): Promise<void> {
    if (!expenseIds.length) return;
    const paymentDate = String(payload.paymentDate).slice(0, 10);

    try {
      await this.stiInvoiceRepository
        .createQueryBuilder()
        .update(StiInvoice)
        .set({
          invoiceStatus: 'PAID',
          stiInvoicePaymentStatus: 'PAID',
          stiInvoicePaymentDate: paymentDate,
          paymentDate,
          paidBy: payload.paidBy,
        })
        .where('id IN (:...ids)', { ids: expenseIds })
        .execute();
    } catch (error) {
      this.logger.error(
        `Failed to update sti_invoice payment fields in Sales DB for ids [${expenseIds.join(', ')}]: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw error;
    }
  }
}