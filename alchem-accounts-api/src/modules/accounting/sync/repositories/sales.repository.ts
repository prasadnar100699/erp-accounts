
import {
  Injectable,
  Logger,
  NotFoundException,
  InternalServerErrorException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

// Explicit Schema Mapping Model Definitions
import { ClientMaster } from '../../integration/entities/client-master.entity';
import { SalesHead as SalesInvoice } from '../../integration/entities/sales-head.entity';
// Note: If you have an explicit sales detail entity file, import it here. 
// Standardized fallback placeholder mapping structure used below.
import { ObjectLiteral } from 'typeorm';

/**
 * @class SalesRepository
 * @description Dedicated data-access bridge layer responsible for querying and manipulating 
 * the 'sales' database cluster. Operates completely isolated from the default accounts database.
 * No ledger, posting orchestration, or domain workflow calculation rules reside here.
 */
@Injectable()
export class SalesRepository {
  private readonly logger = new Logger(SalesRepository.name);

  constructor(
    @InjectDataSource('sales')
    private readonly dataSource: DataSource,
  ) {}

  /**
   * @method getInvoice
   * @description Fetches a single Sales Invoice header record by its structural identity, joining customer master details.
   * @param invoiceId Primary operational tracking identifier of the target sales head row
   * @returns Promise<SalesInvoice> Complete domain matching invoice structure instance
   * @throws NotFoundException when no document row context points to the provided index parameter
   */
  public async getInvoice(invoiceId: number): Promise<SalesInvoice> {
    this.logger.debug(`Executing query path lookup for Sales Invoice Record ID: ${invoiceId}`);

    const invoice = await this.dataSource
      .createQueryBuilder(SalesInvoice, 'invoice')
      .leftJoinAndSelect(ClientMaster, 'client', 'client.clientId = invoice.clientId')
      .where('invoice.salesInvId = :invoiceId', { invoiceId })
      .getOne();

    if (!invoice) {
      throw new NotFoundException(`Sales Infrastructure Failure: Invoice instance context with ID ${invoiceId} was not found.`);
    }

    return invoice;
  }

  /**
   * @method getInvoiceByNumber
   * @description Queries for a sales invoice record using its unique string invoice alphanumeric ledger reference code.
   * @param invoiceNumber Normalized tracking reference identifier string
   * @returns Promise<SalesInvoice | null> Target invoice entity mapping instance, or null if unresolved
   */
  public async getInvoiceByNumber(invoiceNumber: string): Promise<SalesInvoice | null> {
    this.logger.debug(`Executing alphanumeric verification for invoice token line: ${invoiceNumber}`);

    return this.dataSource
      .createQueryBuilder(SalesInvoice, 'invoice')
      .where('invoice.salesInvNo = :invoiceNumber', { invoiceNumber })
      .getOne();
  }

  /**
   * @method getInvoiceLines
   * @description Resolves detailed item transaction rows assigned to a parents invoice scope context.
   * @param invoiceId Parent identity structural identifier link
   * @returns Promise<ObjectLiteral[]> Dynamic structural collection array tracking system elements
   */
  public async getInvoiceLines(invoiceId: number): Promise<ObjectLiteral[]> {
    this.logger.debug(`Extracting underlying ledger item line sequences linked to Parent Document: ${invoiceId}`);

    // Since sales_detail schema isn't fully locked down yet, querying dynamic rows safely via runtime parameters
    return this.dataSource
      .createQueryBuilder()
      .select('detail')
      .from('sales_detail', 'detail') // Adjust table name here if it differs in production
      .where('detail.sales_inv_id = :invoiceId', { invoiceId })
      .getMany();
  }

  /**
   * @method getCustomer
   * @description Queries corporate identity directories to pull active customer profiling definitions.
   * @param clientId Primary identity tracking sequence index parameter
   * @returns Promise<ClientMaster> Corporate matching client record configuration instance
   * @throws NotFoundException when the customer record profile is absent or invalid
   */
  public async getCustomer(clientId: number): Promise<ClientMaster> {
    this.logger.debug(`Retrieving master business registration index segment for Customer reference key: ${clientId}`);

    const client = await this.dataSource
      .createQueryBuilder(ClientMaster, 'client')
      .where('client.clientId = :clientId', { clientId })
      .getOne();

    if (!client) {
      throw new NotFoundException(`Sales Profile Error: Client Master registration record mapping to ID ${clientId} does not exist.`);
    }

    return client;
  }

  /**
   * @method getPendingInvoices
   * @description Returns all confirmed sales invoices that haven't been synchronized with the accounting module.
   * @returns Promise<SalesInvoice[]> A collection array mapping unprocessed document states
   */
  public async getPendingInvoices(): Promise<SalesInvoice[]> {
    this.logger.debug('Scanning remote sales registries for un-synchronized financial transaction records...');

    return this.dataSource
      .createQueryBuilder(SalesInvoice, 'invoice')
      .where('invoice.accountingPosted = :postedFlag', { postedFlag: 0 })
      .andWhere('invoice.approvalStatus = :approvedStatus', { approvedStatus: 'APPROVED' }) // Adapts to string or status enum values cleanly
      .orderBy('invoice.invoiceDate', 'ASC')
      .getMany();
  }

  /**
   * @method markPosted
   * @description Synchronizes sales ledger records by applying successful state markers.
   * @param invoiceId Root reference location parameters identifier
   * @param journalEntryId Associated tracking link reference key registered inside the primary accounting engine
   */
  public async markPosted(invoiceId: number, journalEntryId: number): Promise<void> {
    this.logger.log(`Applying transactional synchronization update flag on Sales Invoice ID: ${invoiceId}. Linked Journal Ref: ${journalEntryId}`);

    const result = await this.dataSource
      .createQueryBuilder()
      .update(SalesInvoice)
      .set({
        accountingPosted: 1,
        // Since custom tracking schema properties may vary, we apply direct mapping conversions safely
        ...({
          accounting_posted_at: new Date(),
          journal_entry_id: journalEntryId,
        } as any),
      })
      .where('salesInvId = :invoiceId', { invoiceId })
      .execute();

    if (result.affected === 0) {
      throw new InternalServerErrorException(`State Synchronization Mutation Failure: No records updated for Target Invoice ID: ${invoiceId}`);
    }
  }

  /**
   * @method markFailed
   * @description Flags target transaction headers with an explicit failure signature tracking verification string.
   * @param invoiceId System target row lookup location parameter
   * @param error Descriptive message detail segment tracking processing faults
   */
  public async markFailed(invoiceId: number, error: string): Promise<void> {
    this.logger.warn(`Logging synchronization processing constraint exception details on Sales Document: ${invoiceId}`);

    // TODO: Verify if explicit error columns exist on 'sales_head'. 
    // Adjust assignment variables safely if specialized logging tables are deployed.
    await this.dataSource
      .createQueryBuilder()
      .update(SalesInvoice)
      .set({
        ...({
          accounting_error: error,
          accounting_sync_attempted_at: new Date(),
        } as any),
      })
      .where('salesInvId = :invoiceId', { invoiceId })
      .execute();
  }

  /**
   * @method getPendingCount
   * @description Low-overhead scalar calculation method that returns the total count of unposted sales documents.
   * @returns Promise<number> Total matching count scalar number mapping rows
   */
  public async getPendingCount(): Promise<number> {
    return this.dataSource
      .createQueryBuilder(SalesInvoice, 'invoice')
      .where('invoice.accountingPosted = :postedFlag', { postedFlag: 0 })
      .andWhere('invoice.approvalStatus = :approvedStatus', { approvedStatus: 'APPROVED' })
      .getCount();
  }

  /**
   * @method exists
   * @description Utility query checking for the presence of a record match parameter without returning field records.
   * @param invoiceId Reference identification index lookups
   * @returns Promise<boolean> Evaluates true if a matching table row signature exists
   */
  public async exists(invoiceId: number): Promise<boolean> {
    const count = await this.dataSource
      .createQueryBuilder(SalesInvoice, 'invoice')
      .where('invoice.salesInvId = :invoiceId', { invoiceId })
      .getCount();

    return count > 0;
  }
}