import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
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
    // Default connection is Accounts DB; sales entities/query builder use the named 'sales' connection.
    @InjectDataSource()
    private readonly accountsDs: DataSource,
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
        'CAST(COALESCE(sh.accounting_posted, 0) AS UNSIGNED) AS source_invoice_posted',
        'sh.journal_entry_id AS source_journal_id',
        "DATE_FORMAT(sh.invoice_date, '%Y-%m-%d') AS si_date",
        'sh.final_amount AS si_amount',
        'sh.received_amount AS si_received',
        'sh.payment_status AS si_payment_status',
      ]);
  }

  async findAll(filters: CreditNoteListQueryDto): Promise<any[]> {
    const qb = this.baseQuery()
      .andWhere(`cn.approvalStatus = 'APPROVED'`)
      // Keep credit notes with unposted source invoices in the result. The UI
      // separates them and blocks every row action until the invoice is posted.
      // Accounts manages only outstanding credit notes. Direct Payment notes
      // are handled through Cashier and must not appear in this Accounts list.
      // Keep NULL/blank categories visible as Manage Outstanding for legacy
      // credit notes, matching CreditNoteSyncService.resolveCategory().
      .andWhere(
        `REPLACE(REPLACE(REPLACE(UPPER(TRIM(COALESCE(cn.paymentModeCategory, 'MANAGE OUTSTANDING'))), ' ', ''), '_', ''), '-', '') = 'MANAGEOUTSTANDING'`,
      )
      .andWhere(`COALESCE(cn.finalAmount, 0) > 0`)
      .andWhere(`UPPER(COALESCE(cn.approvalStatus, '')) <> 'COMPLETE'`)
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

    const rows = await qb.getRawMany();
    const enriched = await this.attachAccountingAndPvDetails(rows);
    // Completed credit notes and credit notes whose refund PV is already paid are hidden.
    return enriched.filter((row: any) =>
      String(row.approval_status ?? '').toUpperCase() !== 'COMPLETE' &&
      String(row.pv_status ?? '').toUpperCase() !== 'PAID',
    );
  }

  async findById(id: number): Promise<any | null> {
    const row = await this.baseQuery().andWhere('cn.creditNoteId = :id', { id }).getRawOne();
    if (!row) return null;

    // Read the SQL DATE directly from the Sales connection as a formatted
    // calendar date. This avoids losing the date through raw-query aliases or
    // driver DATE-to-JavaScript Date conversion before journal creation.
    const dateRows = await this.creditNoteRepo.manager.query(
      `SELECT DATE_FORMAT(credit_note_date, '%Y-%m-%d') AS credit_note_date
         FROM credit_note
        WHERE credit_note_id = ?
        LIMIT 1`,
      [id],
    );
    const sourceDate = dateRows?.[0]?.credit_note_date;
    const normalizedDate = sourceDate
      ? String(sourceDate).slice(0, 10)
      : row.credit_note_date
        ? String(row.credit_note_date).slice(0, 10)
        : null;

    const [enriched] = await this.attachAccountingAndPvDetails([
      { ...row, credit_note_date: normalizedDate },
    ]);
    return enriched ?? { ...row, credit_note_date: normalizedDate };
  }

  /**
   * Credit notes/invoices belong to the Sales DB, while journal entries and
   * sales_credit_note_refunds belong to the Accounts DB. Never join these
   * tables through the Sales connection (which causes ER_NO_SUCH_TABLE).
   */
  private async attachAccountingAndPvDetails(rows: any[]): Promise<any[]> {
    if (!rows.length) return rows;
    const creditNoteIds = [...new Set(rows.map((r) => Number(r.credit_note_id)).filter(Number.isFinite))];
    const journalIds = [...new Set(rows.flatMap((r) => [r.journal_entry_id, r.source_journal_id])
      .filter((v) => v != null).map(Number).filter(Number.isFinite))];
    const marks = (values: number[]) => values.map(() => '?').join(',');

    const [refunds, journals] = await Promise.all([
      this.accountsDs.query(
        `SELECT credit_note_id, status AS pv_status, payment_voucher_number,
                payment_journal_entry_id, paid_at AS pv_paid_at
           FROM sales_credit_note_refunds
          WHERE credit_note_id IN (${marks(creditNoteIds)})`,
        creditNoteIds,
      ),
      journalIds.length
        ? this.accountsDs.query(
            `SELECT id, voucher_number, DATE_FORMAT(date, '%Y-%m-%d') AS voucher_date FROM journal_entries WHERE id IN (${marks(journalIds)})`,
            journalIds,
          )
        : Promise.resolve([]),
    ]);

    const refundByCreditNote = new Map<number, any>(refunds.map((r: any) => [Number(r.credit_note_id), r]));
    const voucherByJournal = new Map<number, string>(journals.map((j: any) => [Number(j.id), j.voucher_number]));
    const dateByJournal = new Map<number, string>(journals.map((j: any) => [Number(j.id), j.voucher_date]));
    return rows.map((row) => {
      const refund = refundByCreditNote.get(Number(row.credit_note_id));
      return {
        ...row,
        source_voucher_date: dateByJournal.get(Number(row.source_journal_id)) ?? null,
        source_voucher_number: row.source_journal_id != null
          ? voucherByJournal.get(Number(row.source_journal_id)) ?? null : null,
        accounting_voucher_number: row.journal_entry_id != null
          ? voucherByJournal.get(Number(row.journal_entry_id)) ?? null : null,
        pv_status: refund?.pv_status ?? null,
        payment_voucher_number: refund?.payment_voucher_number ?? null,
        payment_journal_entry_id: refund?.payment_journal_entry_id ?? null,
        pv_paid_at: refund?.pv_paid_at ?? null,
      };
    });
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