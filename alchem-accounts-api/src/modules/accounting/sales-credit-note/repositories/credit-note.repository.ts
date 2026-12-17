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
        'cn.paymentModeCategory AS payment_mode_category',
        'cn.accountingPosted AS accounting_posted',
        'cn.journalEntryId AS journal_entry_id',

        // Only source-invoice flags (these columns exist on sales_head)
        'sh.accounting_posted AS source_invoice_posted',
        'sh.journal_entry_id AS source_journal_id',
      ]);
  }

  async findAll(filters: CreditNoteListQueryDto): Promise<any[]> {
    const qb = this.baseQuery()
      .andWhere(`cn.approvalStatus = 'APPROVED'`)
      .andWhere(`sh.accounting_posted = 1`)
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

  // ==================== ALL INVOICES (no posting-status filter) ====================
  //
  // Lists sales_head invoices — used by the credit-note screen. No accounting_posted
  // filter is applied; caller can filter client-side via the returned
  // accounting_posted/journal_entry_id fields if needed.

  async getPostedInvoices(params: any = {}): Promise<{ data: any[]; total: number }> {
    const { skip = 0, limit = 20, search, companyKey, fromDate, toDate } = params;

    const conditions: string[] = [];
    const values: any[] = [];

    if (companyKey) {
      conditions.push(`sh.company_key = ?`);
      values.push(companyKey);
    }
    if (fromDate) {
      conditions.push(`COALESCE(sh.invoice_date, sh.entry_date) >= ?`);
      values.push(fromDate);
    }
    if (toDate) {
      conditions.push(`COALESCE(sh.invoice_date, sh.entry_date) <= ?`);
      values.push(toDate);
    }
    if (search) {
      conditions.push(`(sh.sales_inv_no LIKE ? OR cm.client_name LIKE ?)`);
      values.push(`%${search}%`, `%${search}%`);
    }

    const whereClause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

    const fromAndJoins = `
      FROM sales_head sh
      LEFT JOIN client_master cm ON cm.client_id = sh.client_id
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
        sh.sales_inv_id       AS sales_invoice_id,
        sh.sales_inv_no       AS sales_invoice_no,
        sh.inv_type           AS invoice_type,
        COALESCE(sh.invoice_date, sh.entry_date) AS invoice_date,
        sh.client_id          AS client_id,
        cm.client_name        AS client_name,
        sh.final_total          AS invoice_amount,
        sh.final_amount         AS final_amount,
        sh.tax_amount            AS tax_amount,
        sh.company_key           AS company_key,
        sh.accounting_posted     AS accounting_posted,
        sh.accounting_posted_at  AS accounting_posted_at,
        sh.journal_entry_id      AS journal_entry_id
      ${fromAndJoins}
      ORDER BY COALESCE(sh.invoice_date, sh.entry_date) DESC
      LIMIT ? OFFSET ?
      `,
      [...values, Number(limit), Number(skip)],
    );

    return { data, total };
  }
}