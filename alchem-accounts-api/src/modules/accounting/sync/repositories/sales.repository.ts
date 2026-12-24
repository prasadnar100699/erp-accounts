// src/modules/accounting/sync/repositories/sales.repository.ts
import {
  Injectable,
  Logger,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { ClientMaster } from '../../integration/entities/client-master.entity';
import { SalesHead as SalesInvoice } from '../../integration/entities/sales-head.entity';


/**
 * Invoices paid in cash (sales_head.client_payment_mode = 'Cash') are not
 * part of the Posting Center queue. NULL / empty mode is NOT treated as cash.
 */
const NOT_CASH_PAYMENT_MODE_SQL =
  `UPPER(TRIM(COALESCE(sh.client_payment_mode, ''))) <> 'CASH'`;

@Injectable()
export class SalesRepository {
  private readonly logger = new Logger(SalesRepository.name);

  constructor(
    @InjectDataSource('sales')
    private readonly dataSource: DataSource,
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
  ) {}

  /**
   * Fetch a single sales invoice by ID using findOne (not QueryBuilder) to guarantee
   * correct TypeORM entity hydration and camelCase property mapping.
   * The previous leftJoinAndSelect on ClientMaster was causing the entity to come back
   * with raw/undefined mapped properties (salesInvId, finalTotal, etc. all undefined).
   */
  public async getInvoice(invoiceId: number): Promise<SalesInvoice> {
    this.logger.debug(`Fetching Sales Invoice ID: ${invoiceId}`);

    const invoice = await this.dataSource.getRepository(SalesInvoice).findOne({
      where: { salesInvId: invoiceId } as any,
    });

    if (!invoice) {
      throw new NotFoundException(
        `Sales Infrastructure Failure: Invoice instance context with ID ${invoiceId} was not found.`,
      );
    }

    this.logger.debug(
      `Invoice ${invoiceId} loaded — ` +
        `salesInvId=${invoice.salesInvId} | ` +
        `salesInvNo=${invoice.salesInvNo} | ` +
        `finalTotal=${invoice.finalTotal} | ` +
        `finalAmount=${invoice.finalAmount} | ` +
        `taxAmount=${invoice.taxAmount} | ` +
        `approvalStatus=${invoice.approvalStatus} | ` +
        `accountingPosted=${invoice.accountingPosted}`,
    );

    return invoice;
  }

  public async getInvoiceByNumber(invoiceNumber: string): Promise<SalesInvoice | null> {
    this.logger.debug(`Fetching Sales Invoice by number: ${invoiceNumber}`);

    return this.dataSource.getRepository(SalesInvoice).findOne({
      where: { salesInvNo: invoiceNumber } as any,
    });
  }

  public async getCustomer(clientId: number): Promise<ClientMaster> {
    this.logger.debug(`Fetching ClientMaster for client ID: ${clientId}`);

    const client = await this.dataSource.getRepository(ClientMaster).findOne({
      where: { clientId } as any,
    });

    if (!client) {
      throw new NotFoundException(
        `Sales Profile Error: Client Master registration record mapping to ID ${clientId} does not exist.`,
      );
    }

    return client;
  }

  /**
   * Used by frontend listing — returns formatted data with proper customer name and amounts.
   * currency is left null here; SalesSyncService should fill it from company profile
   * (ApSyncRepository.getCompanyLocalCurrency / CompanyService.getDefaultCurrency).
   */
  public async getPendingInvoices(params: any = {}): Promise<{ data: any[]; total: number }> {
    const {
      skip = 0,
      limit = 20,
      search_invoice,
      search_customer,
      date_from,
      date_to,
      ledger_status,
    } = params;

    this.logger.debug('Fetching pending sales invoices for listing...');

    const qb = this.dataSource
      .createQueryBuilder()
      .select([
        'sh.sales_inv_id AS invoice_id',
        'sh.sales_inv_no AS invoice_no',
        'sh.inv_type AS invoice_type',
        'COALESCE(sh.invoice_date, sh.entry_date) AS invoice_date',
        'cm.client_name AS customer_name',
        `COALESCE((
          SELECT SUM(
            (spd.product_qty * spd.product_rate) * spd.discount / 100
          )
          FROM sales_product_details spd
          WHERE spd.product_price_category = 'WHOLESALE'
            AND spd.sales_inv_details = sh.sales_inv_id
        ), 0) AS discount_amount`,
        'COALESCE(sh.final_total, 0) AS invoice_amount',
        'COALESCE(sh.final_amount, 0) AS final_amount',
        'COALESCE(sh.tax_amount, 0) AS tax_amount',
        'sh.accounting_posted',
        'sh.client_id',
        'sh.company_key',
      ])
      .from('sales_head', 'sh')
      .leftJoin('client_master', 'cm', 'cm.client_id = sh.client_id')
      .where('sh.approval_status = :approvedStatus', { approvedStatus: 'APPROVED' })
      .andWhere('COALESCE(sh.accounting_posted, 0) = 0')
      .andWhere('COALESCE(sh.final_total, 0) > 0')
      .andWhere(NOT_CASH_PAYMENT_MODE_SQL);

    if (search_invoice) {
      qb.andWhere('sh.sales_inv_no LIKE :invNo', { invNo: `%${search_invoice}%` });
    }
    if (search_customer) {
      qb.andWhere('cm.client_name LIKE :custName', { custName: `%${search_customer}%` });
    }
    if (date_from) {
      qb.andWhere('COALESCE(sh.invoice_date, sh.entry_date) >= :from', { from: date_from });
    }
    if (date_to) {
      qb.andWhere('COALESCE(sh.invoice_date, sh.entry_date) <= :to', { to: date_to });
    }

    const data = await qb
      .orderBy('COALESCE(sh.invoice_date, sh.entry_date)', 'DESC')
      .getRawMany();

    const mappingByParty = await this.getCustomerLedgerMappings(data);
    let filteredData = data.map((row: any) => {
      const mapping = mappingByParty.get(
        `${String(row.company_key)}:${Number(row.client_id)}`,
      );
      return {
        ...row,
        party_ledger_mapping_id: mapping?.id ?? null,
        ledger_name: mapping?.ledgerName ?? null,
      };
    });

    const ledgerStatus = String(ledger_status || '').toUpperCase();
    if (ledgerStatus === 'MISSING') {
      filteredData = filteredData.filter((row) => row.party_ledger_mapping_id == null);
    } else if (ledgerStatus === 'CREATED') {
      filteredData = filteredData.filter((row) => row.party_ledger_mapping_id != null);
    }

    const total = filteredData.length;
    const pageData = filteredData.slice(
      Number(skip),
      Number(skip) + Number(limit),
    );

    const formattedData = pageData.map((row: any) => ({
      invoice_id: row.invoice_id,
      invoice_no: row.invoice_no,
      invoice_date: row.invoice_date,
      customer_name: row.customer_name || 'Unknown Customer',
      // Do not hardcode BIF — service fills from company profile
      currency: null as string | null,
      invoice_type: row.invoice_type,
      invoice_amount: Number(row.invoice_amount || 0),
      discount_amount: Number(row.discount_amount || 0),
      final_amount: Number(row.final_amount || 0),
      tax_amount: Number(row.tax_amount || 0),
      posting_status: row.accounting_posted === 1 ? 'POSTED' : 'PENDING',
      voucher_number: null,
      posted_at: null,
      client_id: row.client_id,
      company_key: row.company_key,
      ledger_name: row.ledger_name || null,
      ledger_created: row.party_ledger_mapping_id != null,
    }));

    return { data: formattedData, total };
  }

  private async getCustomerLedgerMappings(
    rows: any[],
  ): Promise<Map<string, { id: number; ledgerName: string | null }>> {
    const companyKeys = Array.from(
      new Set(rows.map((row) => String(row.company_key)).filter(Boolean)),
    );
    const partyIds = Array.from(
      new Set(
        rows
          .map((row) => Number(row.client_id))
          .filter((partyId) => Number.isFinite(partyId)),
      ),
    );
    const mappings = new Map<string, { id: number; ledgerName: string | null }>();

    if (!companyKeys.length || !partyIds.length) return mappings;

    const companyPlaceholders = companyKeys.map(() => '?').join(', ');
    const partyPlaceholders = partyIds.map(() => '?').join(', ');
    const mappingRows = await this.accountsDataSource.query(
      `SELECT m.id, m.company_key, m.party_id, c.name AS ledger_name
         FROM party_coa_mapping m
         LEFT JOIN chart_of_accounts c ON c.id = m.coa_account_id
        WHERE m.party_type = 'CUSTOMER'
          AND m.is_active = 1
          AND m.company_key IN (${companyPlaceholders})
          AND m.party_id IN (${partyPlaceholders})`,
      [...companyKeys, ...partyIds],
    );

    for (const row of mappingRows) {
      mappings.set(
        `${String(row.company_key)}:${Number(row.party_id)}`,
        {
          id: Number(row.id),
          ledgerName: row.ledger_name ?? null,
        },
      );
    }

    const legacyRows = await this.accountsDataSource.query(
      `SELECT d.id, d.company_key, d.client_id AS party_id, c.name AS ledger_name
         FROM ar_debtor_account d
         LEFT JOIN chart_of_accounts c ON c.id = d.ledger_account_id
        WHERE d.ledger_account_id IS NOT NULL
          AND d.company_key IN (${companyPlaceholders})
          AND d.client_id IN (${partyPlaceholders})
          AND NOT EXISTS (
            SELECT 1
              FROM party_coa_mapping m
             WHERE m.company_key = d.company_key
               AND m.party_type = 'CUSTOMER'
               AND m.party_id = d.client_id
               AND m.is_active = 1
          )`,
      [...companyKeys, ...partyIds],
    );

    for (const row of legacyRows) {
      mappings.set(
        `${String(row.company_key)}:${Number(row.party_id)}`,
        {
          id: Number(row.id),
          ledgerName: row.ledger_name ?? null,
        },
      );
    }

    return mappings;
  }

  /**
   * Used by batch sync (syncPendingInvoices) - returns plain array
   */
  public async getAllPendingInvoices(): Promise<any[]> {
    this.logger.debug('Fetching ALL pending sales invoices for batch posting...');

    const data = await this.dataSource
      .createQueryBuilder()
      .select([
        'sh.sales_inv_id AS salesInvId',
        'sh.sales_inv_no AS salesInvNo',
        'sh.inv_type AS invType',
        'sh.final_total AS finalTotal',
        'sh.final_amount AS finalAmount',
        'sh.tax_amount AS taxAmount',
        'sh.client_id AS clientId',
        'sh.company_key AS companyKey',
        'sh.accounting_posted AS accountingPosted',
        'sh.approval_status AS approvalStatus',
        'sh.invoice_date AS invoiceDate',
        'sh.entry_date AS entryDate',
      ])
      .from('sales_head', 'sh')
      .leftJoin('client_master', 'cm', 'cm.client_id = sh.client_id')
      .where('sh.approval_status = :approvedStatus', { approvedStatus: 'APPROVED' })
      .andWhere('COALESCE(sh.accounting_posted, 0) = 0')
      .andWhere('COALESCE(sh.final_total, 0) > 0')
      .andWhere(NOT_CASH_PAYMENT_MODE_SQL)
      .orderBy('COALESCE(sh.invoice_date, sh.entry_date)', 'ASC')
      .getRawMany();

    return data;
  }

  public async markPosted(invoiceId: number, journalEntryId: number): Promise<void> {
    this.logger.log(
      `Marking Sales Invoice ${invoiceId} as posted (journal_entry_id: ${journalEntryId})`,
    );

    const now = new Date();

    const result = await this.dataSource.query(
      `
      UPDATE sales_head
      SET
        accounting_posted    = 1,
        accounting_posted_at = ?,
        journal_entry_id     = ?
      WHERE sales_inv_id = ?
      `,
      [now, journalEntryId, invoiceId],
    );

    const affected =
      result?.affectedRows ??
      result?.affected ??
      (Array.isArray(result) ? result[0]?.affectedRows : 0);

    if (!affected || Number(affected) === 0) {
      throw new InternalServerErrorException(
        `State Synchronization Mutation Failure: No records updated for Target Invoice ID: ${invoiceId}`,
      );
    }
  }

  public async markFailed(invoiceId: number, error: string): Promise<void> {
    this.logger.warn(`Recording sync failure for Sales Invoice ${invoiceId}: ${error}`);

    await this.dataSource
      .createQueryBuilder()
      .update(SalesInvoice)
      .set({ accountingPosted: 0 } as any)
      .where('salesInvId = :invoiceId', { invoiceId })
      .execute();
  }

  public async getPendingCount(): Promise<number> {
    const result = await this.dataSource.query(`
      SELECT COUNT(*) as total
      FROM sales_head sh
      WHERE sh.approval_status = 'APPROVED'
        AND COALESCE(sh.accounting_posted, 0) = 0
        AND COALESCE(sh.final_total, 0) > 0
        AND ${NOT_CASH_PAYMENT_MODE_SQL}
    `);
    return Number(result[0].total);
  }

  public async exists(invoiceId: number): Promise<boolean> {
    const count = await this.dataSource
      .getRepository(SalesInvoice)
      .createQueryBuilder('invoice')
      .where('invoice.salesInvId = :invoiceId', { invoiceId })
      .getCount();
    return count > 0;
  }

  /**
   * Used by FullSyncService.getSalesInvoiceDetails — returns a raw row with named aliases
   * so the details endpoint can show a preview without depending on entity hydration.
   */
  public async getInvoiceDetails(invoiceId: number): Promise<any> {
    this.logger.debug(`Fetching invoice details for preview: ${invoiceId}`);

    const row = await this.dataSource
      .createQueryBuilder()
      .select([
        'sh.sales_inv_id    AS invoice_id',
        'sh.sales_inv_no    AS invoice_no',
        'sh.inv_type        AS invoice_type',
        'sh.invoice_date    AS invoice_date',
        'sh.final_total     AS total_amount',
        'sh.final_amount    AS net_amount',
        'sh.tax_amount      AS tax_amount',
        'sh.client_id       AS client_id',
        'sh.company_key     AS company_key',
        'sh.accounting_posted AS accounting_posted',
        'cm.client_name     AS customer_name',
      ])
      .from('sales_head', 'sh')
      .leftJoin('client_master', 'cm', 'cm.client_id = sh.client_id')
      .where('sh.sales_inv_id = :invoiceId', { invoiceId })
      .getRawOne();

    return row || null;
  }

  /**
   * Updates sales_head payment fields after a customer payment / AR allocation.
   * Uses raw parameterized queries to avoid SalesHead entity metadata drift
   * (received_amount, payment_status, etc. exist in DB but not on the entity).
   */
  async updatePaymentStatus(
    salesInvId: number,
    paidAmount: number,
    options?: {
      receiptNo?: string;
      receiptDate?: Date;
      journalEntryId?: number;
    },
  ): Promise<void> {
    const rows = await this.dataSource.query(
      `SELECT received_amount, final_total, final_amount
       FROM sales_head WHERE sales_inv_id = ? LIMIT 1`,
      [salesInvId],
    );
    if (!rows.length) return;

    const currentReceived = Number(rows[0].received_amount || 0);
    const finalAmount = Number(rows[0].final_total ?? rows[0].final_amount ?? 0);
    const newReceived = currentReceived + Number(paidAmount);
    const isFullyPaid = newReceived >= finalAmount - 0.01;

    const paymentStatus = isFullyPaid
      ? 'PAID'
      : newReceived > 0
        ? 'PARTIAL'
        : 'UNPAID';
    const now = new Date();

    await this.dataSource.query(
      `
      UPDATE sales_head
      SET
        received_amount         = ?,
        payment_status          = ?,
        payment_date            = COALESCE(payment_date, ?),
        payment_completed_date  = CASE WHEN ? THEN ? ELSE payment_completed_date END,
        receipt_date            = COALESCE(receipt_date, ?),
        receipt_no              = COALESCE(?, receipt_no),
        accounting_posted       = 1,
        accounting_posted_at    = COALESCE(accounting_posted_at, ?),
      WHERE sales_inv_id = ?
      `,
      [
        newReceived,
        paymentStatus,
        now,
        isFullyPaid,
        now,
        options?.receiptDate ?? now,
        options?.receiptNo ?? null,
        now,
        salesInvId,
      ],
    );
  }

  /**
   * Sum of line-level discounts for an invoice (product_qty * product_rate * discount%).
   */
  public async getInvoiceDiscount(invoiceId: number): Promise<number> {
    const rows = await this.dataSource.query(
      `
      SELECT COALESCE(discount_amount, 0) AS discountedAmt
      FROM sales_head
      WHERE sales_inv_id = ?
      LIMIT 1
      `,
      [invoiceId],
    );
    const headerDiscount = Number(rows?.[0]?.discountedAmt ?? 0);
    if (headerDiscount > 0) return headerDiscount;

    try {
      const lineRows = await this.dataSource.query(
        `
        SELECT COALESCE(SUM((spd.product_qty * spd.product_rate) * spd.discount / 100), 0) AS discountedAmt
        FROM sales_product_details spd
        WHERE spd.product_price_category = 'WHOLESALE'
          AND spd.sales_inv_details = ?
        `,
        [invoiceId],
      );
      return Number(lineRows?.[0]?.discountedAmt ?? 0);
    } catch {
      return 0;
    }
  }

  /**
   * No product-line cost data available. Always return empty.
   * COGS will be 0 and mapping lines 40/45 will be skipped.
   */
  public async getInvoiceLines(_invoiceId: number): Promise<any[]> {
    return [];
  }

  /**
   * COGS not stored on sales_head. Always 0 for now.
   */
  public async getInvoiceCogs(invoiceId: number): Promise<number> {
    const rows = await this.dataSource.query(
      `SELECT COALESCE(final_total, 0) AS cogs FROM sales_head WHERE sales_inv_id = ? LIMIT 1`,
      [invoiceId],
    );
    return Number(rows?.[0]?.cogs ?? 0);
  }

  async applyCreditedAmount(salesInvId: number, creditAmount: number): Promise<void> {
    await this.dataSource.query(
      `UPDATE sales_head
       SET credited_amount = COALESCE(credited_amount, 0) + ?
       WHERE sales_inv_id = ?`,
      [creditAmount, salesInvId],
    );
  }

  /** True when the invoice is Cash payment mode. Such invoices are posted only by the Cashier module. */
  public async isCashPaymentMode(invoiceId: number): Promise<boolean> {
    const rows = await this.dataSource.query(
      `SELECT client_payment_mode FROM sales_head WHERE sales_inv_id = ? LIMIT 1`,
      [invoiceId],
    );
    return String(rows?.[0]?.client_payment_mode ?? '').trim().toUpperCase() === 'CASH';
  }
}