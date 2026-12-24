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

  /**
   * ALL STI tab source: fetch directly from Sales DB's salesdb.sti_invoice.
   * Eligibility is determined only by the STI row's own approval_status and verified fields.
   * No Accounts DB expense, payment-group, or JV tables are consulted.
   */
  async findStiCashEligibleInvoices(q: {
    search?: string;
    fromDate?: string;
    toDate?: string;
    page: number;
    limit: number;
  }) {
    // Read the grouped STI invoice IDs from Accounts DB first. Every invoice
    // already attached to a cashier merge group (DRAFT or PAID) must disappear
    // from ALL STI; the group item row is the durable "already merged" marker.
    const groupedRows: Array<{ invoiceId: number | string }> = await this.dataSource.query(
      `SELECT DISTINCT sales_sti_invoice_id AS invoiceId
         FROM sti_cashier_payment_group_items
        WHERE sales_sti_invoice_id IS NOT NULL`,
    );
    const groupedInvoiceIds = groupedRows
      .map((row) => Number(row.invoiceId))
      .filter((id) => Number.isSafeInteger(id) && id > 0);

    const qb = this.stiInvoiceRepository
      .createQueryBuilder('sti')
      .leftJoin(SalesHead, 'sh', 'sh.salesInvId = sti.salesInvId')
      .leftJoin(ClientMaster, 'cm', 'cm.clientId = sti.clientId')
      .leftJoin(ClientContactDetails, 'ccd', 'ccd.contactId = sti.contactPersonId')
      .where('UPPER(sti.approvalStatus) = :approved', { approved: 'APPROVED' })
      // MySQL BIT(1) comparison; this is intentionally checked on sti_invoice.verified.
      .andWhere("sti.verified = b'1'");

    // Apply before count/pagination: merged invoices never appear in ALL STI
    // and do not consume a page slot. Draft groups count as merged immediately.
    if (groupedInvoiceIds.length > 0) {
      qb.andWhere('sti.id NOT IN (:...groupedInvoiceIds)', { groupedInvoiceIds });
    }

    if (q.fromDate) {
      qb.andWhere('DATE(sti.createdDate) >= :fromDate', { fromDate: q.fromDate });
    }
    if (q.toDate) {
      qb.andWhere('DATE(sti.createdDate) <= :toDate', { toDate: q.toDate });
    }
    if (q.search?.trim()) {
      const search = `%${q.search.trim()}%`;
      qb.andWhere(
        new Brackets((where) => {
          where
            .where('sti.stiInvNo LIKE :search', { search })
            .orWhere('sh.salesInvNo LIKE :search', { search })
            .orWhere('cm.clientName LIKE :search', { search })
            .orWhere('ccd.contactName LIKE :search', { search });
        }),
      );
    }

    const total = await qb.clone().getCount();
    const rows = await qb
      .clone()
      .select([
        'sti.id AS id',
        'sti.stiInvNo AS stiInvoiceNo',
        'sti.salesInvId AS salesInvoiceId',
        'sh.salesInvNo AS salesInvoiceNo',
        'sti.clientId AS clientId',
        'cm.clientName AS clientName',
        'sti.contactPersonId AS contactPersonId',
        'ccd.contactName AS contactPersonName',
        'sti.companyKey AS companyKey',
        'sti.commissionAmt AS commissionAmount',
        'sti.invoiceCommissionValue AS invoiceCommissionValue',
        'sti.invoiceType AS invoiceType',
        'sti.approvalStatus AS approvalStatus',
        'sti.invoiceStatus AS invoiceStatus',
        'sti.stiInvoicePaymentStatus AS stiInvoicePaymentStatus',
        'sti.stiInvoicePaymentDate AS stiInvoicePaymentDate',
        'sti.paymentDate AS paymentDate',
        'sti.createdDate AS createdDate',
        'sti.approveDate AS approveDate',
        'sti.r1 AS r1',
        'sti.r2 AS r2',
      ])
      .orderBy('sti.createdDate', 'DESC')
      .addOrderBy('sti.id', 'DESC')
      .offset((q.page - 1) * q.limit)
      .limit(q.limit)
      .getRawMany();

    // Credit notes linked to each sales invoice are stored in Accounts DB.
    // Return the summed amount without changing the source Sales DB invoice rows.
    const invoiceIds = [...new Set(rows.map((row: any) => Number(row.salesInvoiceId)).filter((id: number) => Number.isSafeInteger(id) && id > 0))];
    const creditNoteTotals = new Map<number, number>();
    if (invoiceIds.length) {
      const creditRows = await this.dataSource.query(
        `SELECT sales_invoice_id AS salesInvoiceId, COALESCE(SUM(amount), 0) AS creditNoteAmount
           FROM sales_credit_note_refunds
          WHERE sales_invoice_id IN (${invoiceIds.map(() => '?').join(',')})
          GROUP BY sales_invoice_id`,
        invoiceIds,
      );
      for (const creditRow of creditRows) creditNoteTotals.set(Number(creditRow.salesInvoiceId), Number(creditRow.creditNoteAmount || 0));
    }
    const enrichedRows = rows.map((row: any) => ({
      ...row,
      creditNoteAmount: creditNoteTotals.get(Number(row.salesInvoiceId)) ?? 0,
    }));
    return { rows: enrichedRows, total };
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
  /** Creates a draft cashier group using approved + verified source invoices only. */
  async createStiCashierGroup(items: Array<{ invoiceId: number; payableAmount: number }>, narration: string | undefined) {
    const ids = [...new Set(items.map((x) => Number(x.invoiceId)))];
    if (ids.length < 1) throw new ConflictException('Select at least one STI invoice to create an expense payment.');
    if (ids.length !== items.length) throw new ConflictException('Duplicate STI invoices are not allowed in one group.');
    const sourceRows = await this.stiInvoiceRepository.createQueryBuilder('sti')
      .leftJoin(ClientMaster, 'cm', 'cm.clientId = sti.clientId')
      .leftJoin(ClientContactDetails, 'ccd', 'ccd.contactId = sti.contactPersonId')
      .where('sti.id IN (:...ids)', { ids })
      .andWhere('UPPER(sti.approvalStatus) = :approved', { approved: 'APPROVED' })
      .andWhere("sti.verified = b'1'")
      .andWhere("(sti.stiInvoicePaymentStatus IS NULL OR UPPER(sti.stiInvoicePaymentStatus) <> 'PAID')")
      .andWhere("(sti.invoiceStatus IS NULL OR UPPER(sti.invoiceStatus) NOT IN ('PAID','CANCELLED','CANCELED'))")
      .select(['sti.id AS id','sti.stiInvNo AS stiInvoiceNo','sti.salesInvId AS salesInvoiceId','sti.companyKey AS companyKey','sti.clientId AS clientId','sti.contactPersonId AS contactPersonId','sti.commissionAmt AS commissionAmount','cm.clientName AS clientName','ccd.contactName AS contactPersonName'])
      .getRawMany();
    if (sourceRows.length !== ids.length) throw new ConflictException('One or more selected STI invoices are no longer eligible. Refresh and select again.');
    const first = sourceRows[0];
    if (!first.companyKey || !first.clientId || !first.contactPersonId) throw new ConflictException('Company, client and contact person are required for grouping.');
    if (sourceRows.some((r: any) => Number(r.companyKey) !== Number(first.companyKey) || Number(r.clientId) !== Number(first.clientId) || Number(r.contactPersonId) !== Number(first.contactPersonId))) {
      throw new ConflictException('A group can contain invoices for only the same company, client and contact person.');
    }
    const byId = new Map(items.map((x) => [Number(x.invoiceId), Number(x.payableAmount)]));
    const totalOriginal = sourceRows.reduce((sum: number, r: any) => sum + Number(r.commissionAmount || 0), 0);
    const totalPayable = sourceRows.reduce((sum: number, r: any) => sum + Number(byId.get(Number(r.id)) || 0), 0);
    if (sourceRows.some((r: any) => !Number.isFinite(byId.get(Number(r.id))) || Number(byId.get(Number(r.id))) <= 0)) throw new ConflictException('Every STI invoice must have a valid payable amount.');
    const alreadyGrouped = await this.dataSource.query(
      `SELECT sales_sti_invoice_id FROM sti_cashier_payment_group_items WHERE sales_sti_invoice_id IN (${ids.map(() => '?').join(',')}) LIMIT 1`,
      ids,
    );
    if (alreadyGrouped.length) throw new ConflictException('One or more STI invoices already belong to a cashier payment group.');
    return this.dataSource.transaction(async (manager) => {
      const groupInsert = await manager.query(
        `INSERT INTO sti_cashier_payment_groups (group_no, company_key, client_id, client_name, contact_person_id, contact_person_name, invoice_count, total_original_amount, total_payable_amount, status, narration, created_at, updated_at) VALUES (CONCAT('TMP-', UUID()),?,?,?,?,?,?,?,?, 'DRAFT',?,NOW(),NOW())`,
        [first.companyKey, first.clientId, first.clientName || null, first.contactPersonId, first.contactPersonName || null, sourceRows.length, totalOriginal.toFixed(2), totalPayable.toFixed(2), narration || null],
      );
      const groupId = Number(groupInsert.insertId);
      const groupNo = `STIC-${String(groupId).padStart(6, '0')}-${new Date().getFullYear()}`;
      await manager.query('UPDATE sti_cashier_payment_groups SET group_no = ? WHERE id = ?', [groupNo, groupId]);
      for (const row of sourceRows) {
        const payableAmount = byId.get(Number(row.id));
        if (payableAmount === undefined) {
          throw new ConflictException('Every STI invoice must have a valid payable amount.');
        }
        await manager.query(
          `INSERT INTO sti_cashier_payment_group_items (group_id, sales_sti_invoice_id, sti_invoice_no, sales_invoice_id, original_amount, payable_amount, created_at) VALUES (?,?,?,?,?,?,NOW())`,
          [groupId, row.id, row.stiInvoiceNo, row.salesInvoiceId, Number(row.commissionAmount || 0).toFixed(2), payableAmount.toFixed(2)],
        );
      }
      const savedItems = await manager.query('SELECT id AS itemId, sales_sti_invoice_id AS invoiceId, sti_invoice_no AS stiInvoiceNo, original_amount AS originalAmount, payable_amount AS payableAmount FROM sti_cashier_payment_group_items WHERE group_id = ? ORDER BY id', [groupId]);
      return { id: groupId, groupNo, companyKey: Number(first.companyKey), clientId: Number(first.clientId), clientName: first.clientName || '', contactPersonId: Number(first.contactPersonId), contactPersonName: first.contactPersonName || '', invoiceCount: sourceRows.length, totalOriginalAmount: totalOriginal, totalPayableAmount: totalPayable, status: 'DRAFT', items: savedItems.map((r: any) => ({ itemId: Number(r.itemId), invoiceId: Number(r.invoiceId), stiInvoiceNo: r.stiInvoiceNo, originalAmount: Number(r.originalAmount), payableAmount: Number(r.payableAmount) })) };
    });
  }

  async updateStiCashierGroupItem(groupId: number, itemId: number, payableAmount: number) {
    return this.dataSource.transaction(async (manager) => {
      const groups = await manager.query('SELECT id, status FROM sti_cashier_payment_groups WHERE id = ? FOR UPDATE', [groupId]);
      if (!groups.length) throw new NotFoundException('STI payment group not found.');
      if (groups[0].status !== 'DRAFT') throw new ConflictException('Only draft STI groups can be edited.');
      const result = await manager.query('UPDATE sti_cashier_payment_group_items SET payable_amount = ? WHERE id = ? AND group_id = ?', [payableAmount.toFixed(2), itemId, groupId]);
      if (!result.affectedRows) throw new NotFoundException('STI group item not found.');
      const totals = await manager.query('SELECT COUNT(*) AS invoiceCount, SUM(original_amount) AS totalOriginal, SUM(payable_amount) AS totalPayable FROM sti_cashier_payment_group_items WHERE group_id = ?', [groupId]);
      await manager.query('UPDATE sti_cashier_payment_groups SET invoice_count = ?, total_original_amount = ?, total_payable_amount = ?, updated_at = NOW() WHERE id = ?', [totals[0].invoiceCount, totals[0].totalOriginal || 0, totals[0].totalPayable || 0, groupId]);
      return { groupId, invoiceCount: Number(totals[0].invoiceCount), totalOriginalAmount: Number(totals[0].totalOriginal || 0), totalPayableAmount: Number(totals[0].totalPayable || 0) };
    });
  }

  /** Confirms cash payment, updates Sales STI status, and records one cash-out transaction for Daily Cash Reports. */
  async markStiCashierGroupPaid(groupId: number, actor: { id: number; name: string }) {
    return this.dataSource.transaction(async (manager) => {
      const groupRows = await manager.query(
        'SELECT * FROM sti_cashier_payment_groups WHERE id = ? FOR UPDATE', [groupId],
      );
      const group = groupRows[0];
      if (!group) throw new NotFoundException('STI payment group not found.');
      if (group.status === 'PAID') throw new ConflictException('This STI expense is already marked as paid.');
      if (group.status !== 'DRAFT') throw new ConflictException('Only draft STI expenses can be marked as paid.');
      const items = await manager.query('SELECT * FROM sti_cashier_payment_group_items WHERE group_id = ? ORDER BY id', [groupId]);
      if (!items.length) throw new ConflictException('This STI expense has no invoices.');
      const ids = items.map((x: any) => Number(x.sales_sti_invoice_id));
      const eligible = await this.stiInvoiceRepository.createQueryBuilder('sti')
        .where('sti.id IN (:...ids)', { ids })
        .andWhere('UPPER(sti.approvalStatus) = :approved', { approved: 'APPROVED' })
        .andWhere("sti.verified = b'1'")
        .andWhere("(sti.stiInvoicePaymentStatus IS NULL OR UPPER(sti.stiInvoicePaymentStatus) <> 'PAID')")
        .andWhere("(sti.invoiceStatus IS NULL OR UPPER(sti.invoiceStatus) NOT IN ('PAID','CANCELLED','CANCELED'))")
        .getCount();
      if (eligible !== ids.length) throw new ConflictException('Some invoices are no longer eligible. Expense was not marked paid.');

      const paymentDate = new Date();
      const [remarks] = await this.stiInvoiceRepository.createQueryBuilder('sti')
        .select("GROUP_CONCAT(NULLIF(sti.r2, '') SEPARATOR '; ')", 'r2')
        .where('sti.id IN (:...ids)', { ids }).getRawMany();
      const total = Number(group.total_payable_amount || 0);
      const narration = `STI Expense ${group.group_no}${remarks?.r2 ? ` - ${remarks.r2}` : ''}${group.narration ? ` - ${group.narration}` : ''}`;
      await manager.query(
        `INSERT INTO cash_transactions
          (source_type, direction, source_id, source_ref, company_key, amount, currency_code,
           local_currency, exchange_rate, local_amount, payment_date, narration, receiver_name,
           paid_by, status, created_at, updated_at)
         VALUES ('STI_EXPENSE', 'OUT', ?, ?, ?, ?, 'BIF', 'BIF', 1, ?, ?, ?, ?, ?, 'CASH_PAID', NOW(), NOW())`,
        [groupId, `${group.group_no} / ${items.map((item: any) => item.sti_invoice_no).join(', ')}`.slice(0, 100), group.company_key, total, total, paymentDate, narration,
         group.contact_person_name || group.client_name || null, actor.id],
      );
      const update = await this.stiInvoiceRepository.createQueryBuilder().update(StiInvoice)
        .set({ invoiceStatus: 'PAID', stiInvoicePaymentStatus: 'PAID', stiInvoicePaymentDate: paymentDate, paymentDate, paidBy: actor.id })
        .where('id IN (:...ids)', { ids })
        .andWhere("(sti_invoice_payment_status IS NULL OR UPPER(sti_invoice_payment_status) <> 'PAID')")
        .execute();
      if ((update.affected ?? 0) !== ids.length) throw new ConflictException('Could not mark every STI invoice paid. Refresh and verify invoice statuses.');

      await manager.query(
        `UPDATE sti_cashier_payment_groups SET status = 'PAID', payment_date = ?, paid_by = ?, paid_by_name = ?, narration = ?, updated_at = NOW() WHERE id = ? AND status = 'DRAFT'`,
        [paymentDate, actor.id, actor.name, narration, groupId],
      );
      return { groupId, groupNo: group.group_no, status: 'PAID', paymentDate, paidBy: actor.id,
        paidByName: actor.name, invoiceCount: items.length, totalPayableAmount: total,
        cashTransactionCreated: true, dailyCashDescription: 'STI Expense' };
    });
  }

  async listStiCashierGroups() {
    const groups = await this.dataSource.query(`SELECT id, group_no AS groupNo, company_key AS companyKey, client_id AS clientId, client_name AS clientName, contact_person_id AS contactPersonId, contact_person_name AS contactPersonName, invoice_count AS invoiceCount, total_original_amount AS totalOriginalAmount, total_payable_amount AS totalPayableAmount, payment_date AS paymentDate, paid_by AS paidBy, paid_by_name AS paidByName, status, narration, created_at AS createdAt FROM sti_cashier_payment_groups ORDER BY created_at DESC LIMIT 200`);
    for (const group of groups) {
      group.items = await this.dataSource.query(`SELECT id AS itemId, sales_sti_invoice_id AS invoiceId, sti_invoice_no AS stiInvoiceNo, sales_invoice_id AS salesInvoiceId, original_amount AS originalAmount, payable_amount AS payableAmount FROM sti_cashier_payment_group_items WHERE group_id = ? ORDER BY id`, [group.id]);
      const sourceIds = group.items.map((item: any) => Number(item.invoiceId)).filter((id: number) => Number.isSafeInteger(id) && id > 0);
      const salesInvoiceNos = sourceIds.length
        ? await this.stiInvoiceRepository.createQueryBuilder('sti')
            .leftJoin(SalesHead, 'sh', 'sh.salesInvId = sti.salesInvId')
            .select('sti.id', 'invoiceId')
            .addSelect('sh.salesInvNo', 'salesInvoiceNo')
            .where('sti.id IN (:...sourceIds)', { sourceIds })
            .getRawMany()
        : [];
      const salesNoById = new Map(salesInvoiceNos.map((row: any) => [Number(row.invoiceId), row.salesInvoiceNo || null]));
      const salesIds = [...new Set(group.items.map((item: any) => Number(item.salesInvoiceId)).filter((id: number) => Number.isSafeInteger(id) && id > 0))];
      const creditRows = salesIds.length
        ? await this.dataSource.query(
            `SELECT sales_invoice_id AS salesInvoiceId, COALESCE(SUM(amount), 0) AS creditNoteAmount
               FROM sales_credit_note_refunds WHERE sales_invoice_id IN (${salesIds.map(() => '?').join(',')})
              GROUP BY sales_invoice_id`, salesIds,
          )
        : [];
      const creditBySalesId = new Map(creditRows.map((row: any) => [Number(row.salesInvoiceId), Number(row.creditNoteAmount || 0)]));
      group.items = group.items.map((item: any) => ({ ...item, itemId: Number(item.itemId), invoiceId: Number(item.invoiceId), salesInvoiceId: item.salesInvoiceId == null ? null : Number(item.salesInvoiceId), salesInvoiceNo: salesNoById.get(Number(item.invoiceId)) ?? null, creditNoteAmount: creditBySalesId.get(Number(item.salesInvoiceId)) ?? 0, originalAmount: Number(item.originalAmount), payableAmount: Number(item.payableAmount) }));
      group.id = Number(group.id);
      group.invoiceCount = Number(group.invoiceCount);
      group.totalOriginalAmount = Number(group.totalOriginalAmount);
      group.totalPayableAmount = Number(group.totalPayableAmount);
      group.companyKey = Number(group.companyKey);
      group.clientId = Number(group.clientId);
      group.contactPersonId = Number(group.contactPersonId);
    }
    return groups;
  }

}