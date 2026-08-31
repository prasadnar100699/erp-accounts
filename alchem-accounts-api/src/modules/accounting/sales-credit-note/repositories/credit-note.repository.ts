import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CreditNoteEntity } from '../../integration/entities/credit-note.entity';
import { CreditNoteDetailEntity } from '../../integration/entities/credit-note-detail.entity';
import { CreditNoteListQueryDto } from '../dto/credit-note-list-query.dto';

@Injectable()
export class CreditNoteRepository {
  private readonly logger = new Logger(CreditNoteRepository.name);

  constructor(
    @InjectRepository(CreditNoteEntity, 'sales')
    private readonly creditNoteRepo: Repository<CreditNoteEntity>,
    @InjectRepository(CreditNoteDetailEntity, 'sales')
    private readonly creditNoteDetailRepo: Repository<CreditNoteDetailEntity>,
  ) {}

  private baseQuery() {
    return this.creditNoteRepo
      .createQueryBuilder('cn')
      .leftJoin('sales_head', 'sh', 'sh.sales_inv_id = cn.sales_invoice_id')
      .leftJoin('client_master', 'cm', 'cm.client_id = cn.client_id')
      .select([
        'cn.creditNoteId AS credit_note_id',
        'cn.creditNoteNo AS credit_note_no',
        'cn.creditNoteDate AS credit_note_date',
        'cn.invoiceDate AS invoice_date',
        'cn.salesInvoiceId AS sales_invoice_id',
        'cn.clientId AS client_id',
        'cn.totalAmount AS total_amount',
        'cn.taxAmount AS tax_amount',
        'cn.discountAmount AS discount_amount',
        'cn.finalAmount AS final_amount',
        'cn.approvalStatus AS approval_status',
        'cn.reason AS reason',
        'cn.returnReason AS return_reason',
        'cn.note AS note',
        'cn.otherCustInfo AS other_cust_info',
        'cn.warehouseId AS warehouse_id',
        'cn.companyKey AS company_key',
        'cn.obrStatus AS obr_status',
        'cn.obrInvoiceNo AS obr_invoice_no',
        'sh.sales_inv_no AS sales_invoice_no',
        'cm.client_name AS client_name',

        // Only source-invoice flags (these columns exist on sales_head)
        'sh.accounting_posted AS source_invoice_posted',
        'sh.journal_entry_id AS source_journal_id',
      ]);
  }

  async findAll(filters: CreditNoteListQueryDto): Promise<any[]> {
    const qb = this.baseQuery()
      // Only approved credit notes
      .andWhere(`cn.approvalStatus = 'APPROVED'`)
      // Source invoice must already be posted to accounting
      .andWhere(`sh.accounting_posted = 1`)
      // Optional: skip zero-amount notes
      .andWhere(`COALESCE(cn.finalAmount, 0) > 0`)
      .orderBy('cn.creditNoteDate', 'DESC');

    if (filters.companyKey) {
      qb.andWhere('cn.companyKey = :companyKey', { companyKey: filters.companyKey });
    }
    if (filters.fromDate) {
      qb.andWhere('cn.creditNoteDate >= :fromDate', { fromDate: filters.fromDate });
    }
    if (filters.toDate) {
      qb.andWhere('cn.creditNoteDate <= :toDate', { toDate: filters.toDate });
    }
    if (filters.search) {
      qb.andWhere(
        '(cn.creditNoteNo LIKE :search OR sh.sales_inv_no LIKE :search OR cm.client_name LIKE :search)',
        { search: `%${filters.search}%` },
      );
    }

    return qb.getRawMany();
  }

  async findById(id: number): Promise<any | null> {
    return this.baseQuery().andWhere('cn.creditNoteId = :id', { id }).getRawOne();
  }

  async findLinesByCreditNoteId(creditNoteId: number): Promise<CreditNoteDetailEntity[]> {
    return this.creditNoteDetailRepo.find({
      where: { creditNoteId },
      order: { creditNoteDetailId: 'ASC' },
    });
  }

  // ==================== PENDING QUEUE (used by CreditNoteSyncService) ====================
  //
  // Uses raw SQL against the underlying `credit_note` / `sales_head` / `client_master`
  // tables rather than TypeORM QueryBuilder-on-entity-properties — same reason
  // SalesRepository.markPosted() does the same thing: it avoids drift between the
  // TypeORM entity's declared properties and what actually exists on the row, since
  // we don't want a guessed property name (e.g. accountingPosted vs accounting_posted)
  // to blow up at runtime. Column names below match the snake_case aliases already
  // used in baseQuery()'s select list, e.g. 'cn.approvalStatus AS approval_status'
  // confirms the underlying column is approval_status.

  async getPendingCreditNotes(params: any = {}): Promise<{ data: any[]; total: number }> {
    const { skip = 0, limit = 20, search, companyKey, fromDate, toDate } = params;

    const conditions: string[] = [
      `cn.approval_status = 'APPROVED'`,
      `COALESCE(cn.accounting_posted, 0) = 0`,
      `COALESCE(cn.final_amount, 0) > 0`,
    ];
    const values: any[] = [];

    if (companyKey) {
      conditions.push(`cn.company_key = ?`);
      values.push(companyKey);
    }
    if (fromDate) {
      conditions.push(`cn.credit_note_date >= ?`);
      values.push(fromDate);
    }
    if (toDate) {
      conditions.push(`cn.credit_note_date <= ?`);
      values.push(toDate);
    }
    if (search) {
      conditions.push(`(cn.credit_note_no LIKE ? OR sh.sales_inv_no LIKE ? OR cm.client_name LIKE ?)`);
      values.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const fromAndJoins = `
      FROM credit_note cn
      LEFT JOIN sales_head sh ON sh.sales_inv_id = cn.sales_invoice_id
      LEFT JOIN client_master cm ON cm.client_id = cn.client_id
      ${whereClause}
    `;

    const countRows = await this.creditNoteRepo.manager.query(
      `SELECT COUNT(*) AS total ${fromAndJoins}`,
      values,
    );
    const total = Number(countRows?.[0]?.total ?? 0);

    const data = await this.creditNoteRepo.manager.query(
      `
      SELECT
        cn.credit_note_id   AS credit_note_id,
        cn.credit_note_no   AS credit_note_no,
        cn.credit_note_date AS credit_note_date,
        cn.sales_invoice_id AS sales_invoice_id,
        sh.sales_inv_no     AS sales_invoice_no,
        cn.client_id        AS client_id,
        cm.client_name      AS client_name,
        cn.total_amount     AS total_amount,
        cn.tax_amount       AS tax_amount,
        cn.discount_amount  AS discount_amount,
        cn.final_amount     AS final_amount,
        cn.approval_status  AS approval_status,
        cn.return_reason    AS return_reason,
        cn.company_key      AS company_key
      ${fromAndJoins}
      ORDER BY cn.credit_note_date DESC
      LIMIT ? OFFSET ?
      `,
      [...values, Number(limit), Number(skip)],
    );

    return { data, total };
  }

  async getPendingCount(): Promise<number> {
    const rows = await this.creditNoteRepo.manager.query(
      `
      SELECT COUNT(*) AS total
      FROM credit_note cn
      WHERE cn.approval_status = 'APPROVED'
        AND COALESCE(cn.accounting_posted, 0) = 0
        AND COALESCE(cn.final_amount, 0) > 0
      `,
    );
    return Number(rows?.[0]?.total ?? 0);
  }

  /**
   * Marks the credit note as posted and links the journal entry. Returns the
   * refreshed row (via findById, same shape as everywhere else in this
   * repository) so callers — e.g. CreditNoteSyncService.markCreditNotePostedBestEffort
   * — can read note.sales_invoice_id etc. off the result without a second query.
   */
  async markPosted(creditNoteId: number, journalEntryId: number): Promise<any | null> {
    const now = new Date();

    await this.creditNoteRepo.manager.query(
      `
      UPDATE credit_note
      SET
        accounting_posted    = 1,
        accounting_posted_at = ?,
        journal_entry_id     = ?
      WHERE credit_note_id = ?
      `,
      [now, journalEntryId, creditNoteId],
    );

    return this.findById(creditNoteId);
  }

  /**
   * Best-effort failure marker — mirrors SalesRepository.markFailed(): just
   * resets the posted flag so the credit note can be retried. Does not persist
   * the error string (no error-message column confirmed on credit_note); the
   * message is only logged here for diagnostics.
   */
  async markFailed(creditNoteId: number, errorMessage: string): Promise<void> {
    this.logger.warn(`Recording sync failure for Credit Note ${creditNoteId}: ${errorMessage}`);

    await this.creditNoteRepo.manager.query(
      `
      UPDATE credit_note
      SET accounting_posted = 0
      WHERE credit_note_id = ?
      `,
      [creditNoteId],
    );
  }
}