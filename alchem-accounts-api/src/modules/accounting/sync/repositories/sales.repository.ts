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

@Injectable()
export class SalesRepository {
  private readonly logger = new Logger(SalesRepository.name);

  constructor(
    @InjectDataSource('sales')
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Fetch a single sales invoice by ID using findOne (not QueryBuilder) to guarantee
   * correct TypeORM entity hydration and camelCase property mapping.
   * The previous leftJoinAndSelect on ClientMaster was causing the entity to come back
   * with raw/undefined mapped properties (salesInvId, finalTotal, etc. all undefined).
   */
  public async getInvoice(invoiceId: number): Promise<SalesInvoice> {
    this.logger.debug(`Fetching Sales Invoice ID: ${invoiceId}`);

    const invoice = await this.dataSource
      .getRepository(SalesInvoice)
      .findOne({
        where: { salesInvId: invoiceId } as any,
      });

    if (!invoice) {
      throw new NotFoundException(
        `Sales Infrastructure Failure: Invoice instance context with ID ${invoiceId} was not found.`,
      );
    }

    // Debug log so we can verify the mapped property values are correct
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

    return this.dataSource
      .getRepository(SalesInvoice)
      .findOne({
        where: { salesInvNo: invoiceNumber } as any,
      });
  }

  /**
   * Returns invoice lines. Currently returns empty array since the sales detail
   * table name has not been confirmed. Update the entity/table name once confirmed.
   */
  public async getInvoiceLines(invoiceId: number): Promise<any[]> {
    this.logger.debug(`Fetching lines for Invoice ID: ${invoiceId}`);
    this.logger.warn(`⚠️  sales_detail table not confirmed. Returning empty lines for Invoice ${invoiceId}.`);
    return [];
  }

  public async getCustomer(clientId: number): Promise<ClientMaster> {
    this.logger.debug(`Fetching ClientMaster for client ID: ${clientId}`);

    const client = await this.dataSource
      .getRepository(ClientMaster)
      .findOne({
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
   * Used by syncPendingInvoices — returns all approved, un-posted invoices with final_total > 0.
   */
  public async getPendingInvoices(params: any = {}): Promise<SalesInvoice[]> {
    this.logger.debug('Fetching pending (approved, un-posted) sales invoices...');

    return this.dataSource
      .getRepository(SalesInvoice)
      .createQueryBuilder('invoice')
      .where('invoice.accountingPosted = :postedFlag', { postedFlag: 0 })
      .andWhere('invoice.approvalStatus = :approvedStatus', { approvedStatus: 'APPROVED' })
      .andWhere('COALESCE(invoice.finalTotal, 0) > 0')
      .orderBy('invoice.invoiceDate', 'ASC')
      .getMany();
  }

  /**
   * Alias used by syncPendingInvoices in SalesSyncService.
   */
  public async getAllPendingInvoices(): Promise<SalesInvoice[]> {
    return this.getPendingInvoices();
  }

  public async markPosted(invoiceId: number, journalEntryId: number): Promise<void> {
    this.logger.log(`Marking Sales Invoice ${invoiceId} as posted (journal_entry_id: ${journalEntryId})`);

    const result = await this.dataSource
      .createQueryBuilder()
      .update(SalesInvoice)
      .set({ accountingPosted: 1 } as any)
      .where('salesInvId = :invoiceId', { invoiceId })
      .execute();

    if (result.affected === 0) {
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
    return this.dataSource
      .getRepository(SalesInvoice)
      .createQueryBuilder('invoice')
      .where('invoice.accountingPosted = :postedFlag', { postedFlag: 0 })
      .andWhere('invoice.approvalStatus = :approvedStatus', { approvedStatus: 'APPROVED' })
      .andWhere('COALESCE(invoice.finalTotal, 0) > 0')
      .getCount();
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
}