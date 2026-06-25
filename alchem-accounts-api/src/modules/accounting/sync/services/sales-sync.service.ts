import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { SalesRepository } from '../repositories/sales.repository';
import { CustomerLedgerService } from '../../posting/services/customer-ledger.service';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { SalesHead as SalesInvoice } from '../../integration/entities/sales-head.entity';
import { ObjectLiteral } from 'typeorm';

export interface SyncResult {
  invoiceId: number;
  invoiceNo: string | null;
  status: 'SUCCESS' | 'FAILED';
  journalEntryId?: number;
  error?: string;
}

export interface BulkSyncSummary {
  success: number;
  failed: number;
  total: number;
  results: SyncResult[];
}

@Injectable()
export class SalesSyncService {
  private readonly logger = new Logger(SalesSyncService.name);

  constructor(
    private readonly salesRepository: SalesRepository,
    private readonly customerLedgerService: CustomerLedgerService,
    private readonly eventPostingService: EventPostingService,
  ) {}

  /**
   * @method syncInvoice
   * @description Orchestrates the isolated lifecycle sync pipeline for a specific sales invoice.
   * @param invoiceId Primary technical transaction row record index lookups
   */
  public async syncInvoice(invoiceId: number): Promise<SyncResult> {
    this.logger.log(`Initiating accounting module ledger synchronization for Invoice ID: ${invoiceId}`);

    try {
      // 1. Data Aggregation Step Layers
      const invoice = await this.salesRepository.getInvoice(invoiceId);
      const lines = await this.salesRepository.getInvoiceLines(invoiceId);
      const customer = await this.salesRepository.getCustomer(Number(invoice.clientId));

      // 2. Structural Schema Invariant Assessment
      this.validateInvoice(invoice, lines);

      // 3. Subsidiary Ledger Target Isolation Gateway
      const customerLedgerAccountId = await this.customerLedgerService.ensureCustomerLedger(
        Number(invoice.clientId),
        String(invoice.companyKey),
      );

      // 4. Transform Payload Mapping Context
      const postingContext = this.buildPostingContext(invoice, lines, customerLedgerAccountId);

      // 5. Post to Core Ledger Processing Engine
      // 5. Post to Core Ledger Processing Engine
      const operationalPostingResult = await this.eventPostingService.postSalesInvoice(postingContext);

      if (!operationalPostingResult?.journalEntryId) {
      throw new Error(`Accounting Core Engine Error: No journal entry id returned for invoice ${invoiceId}`);
      }

      // 6. Update Source Sales Registers using a guaranteed number
      await this.salesRepository.markPosted(invoiceId, operationalPostingResult.journalEntryId);

      this.logger.log(`Successfully synchronized Invoice ID: ${invoiceId} to Ledger Account.`);
      return {
        invoiceId,
        invoiceNo: invoice.salesInvNo,
        status: 'SUCCESS',
        journalEntryId: operationalPostingResult.journalEntryId,
      };

    } catch (error) {
      const exceptionMessage = error.message || 'Unknown integration mapping pipeline error context';
      this.logger.error(`Failed to complete structural accounting synchronization for Invoice ID: ${invoiceId}. Error: ${exceptionMessage}`, error.stack);
      
      // Update data source with the tracking exceptions logs payload context
      await this.salesRepository.markFailed(invoiceId, exceptionMessage);

      return {
        invoiceId,
        invoiceNo: null,
        status: 'FAILED',
        error: exceptionMessage,
      };
    }
  }

  /**
   * @method syncPendingInvoices
   * @description Fetches all approved untransferred sales items, looping processes into transactional buffers.
   */
  public async syncPendingInvoices(): Promise<BulkSyncSummary> {
    this.logger.log('Starting execution sweep sequence tracking pending sales entries...');
    const pendingInvoices = await this.salesRepository.getPendingInvoices();
    const results: SyncResult[] = [];

    let successCount = 0;
    let failedCount = 0;

    for (const invoice of pendingInvoices) {
      const executionOutcome = await this.syncInvoice(invoice.salesInvId);
      results.push(executionOutcome);

      if (executionOutcome.status === 'SUCCESS') {
        successCount++;
      } else {
        failedCount++;
      }
    }

    return {
      success: successCount,
      failed: failedCount,
      total: pendingInvoices.length,
      results,
    };
  }

  /**
   * @method syncInvoiceByNumber
   * @description Resolves an issue trace using natural semantic invoice identity tracking tokens.
   */
  public async syncInvoiceByNumber(invoiceNumber: string): Promise<SyncResult> {
    this.logger.log(`Resolving invoice synchronization query tracking code sequence: ${invoiceNumber}`);
    const invoice = await this.salesRepository.getInvoiceByNumber(invoiceNumber);

    if (!invoice) {
      throw new NotFoundException(`Sales Lookup Boundary Violation: Reference code [${invoiceNumber}] could not be found.`);
    }

    return this.syncInvoice(invoice.salesInvId);
  }

  /**
   * @method buildPostingContext
   * @description Maps heterogeneous sales entities structurally into unified canonical journal ledger templates.
   */
  private buildPostingContext(
    invoice: SalesInvoice,
    lines: ObjectLiteral[],
    customerLedgerAccountId: number,
  ): any {
    this.logger.debug(`Structuring analytical accounting map layout context for Invoice ID: ${invoice.salesInvId}`);

    return {
      reference_id: invoice.salesInvId,
      reference_no: invoice.salesInvNo,
      invoice_number: invoice.salesInvNo,
      invoice_date: invoice.invoiceDate,
      company_id: invoice.companyKey,
      branch_id: invoice.warehouseId, // Links local physical warehouse indices to regional analytical balancing components
      client_id: invoice.clientId,
      customer_ledger_account_id: customerLedgerAccountId,
      currency: 'USD', // Normalizes localized currencies safely to transaction system defaults
      exchange_rate: 1.0000,
      gross_amount: Number(invoice.finalAmount),
      tax_amount: Number(invoice.taxAmount),
      net_amount: Number(invoice.finalTotal),
      voucher_type: 'SALES_INVOICE',
      description: invoice.note || 'Automated remote ledger integration entry.',
      narration: `Sales execution row for invoice transaction tracking reference: ${invoice.salesInvNo}`,
      invoice_lines: lines.map((line) => ({
        line_id: line.id || line.sales_inv_detail_id,
        item_id: line.item_id || line.product_id,
        quantity: Number(line.qty || line.quantity || 0),
        unit_price: Number(line.rate || line.unit_price || 0),
        gross_amount: Number(line.amount || line.gross_amount || 0),
        tax_amount: Number(line.tax_amount || 0),
        net_amount: Number(line.net_amount || line.final_amount || 0),
        department_id: line.department_id || invoice.departmentId,
      })),
    };
  }

  /**
   * @method validateInvoice
   * @description Hard-stops the execution frame pipeline sequence if structurally non-compliant invoices are fed.
   */
  private validateInvoice(invoice: SalesInvoice, lines: ObjectLiteral[]): void {
    if (invoice.accountingPosted === 1) {
      throw new ConflictException(`Data State Guard Conflict: Invoice context matching ID ${invoice.salesInvId} is already marked synced.`);
    }

    if (!lines || lines.length === 0) {
      throw new BadRequestException(`Structural Integrity Exception: Invoice instance ${invoice.salesInvId} possesses 0 listed product detail sequences.`);
    }

    const calculatedGrossValue = Number(invoice.finalAmount || 0);
    if (calculatedGrossValue <= 0) {
      throw new BadRequestException(`Financial Valuation Domain Fault: Calculated invoice parameters values (${calculatedGrossValue}) must exceed absolute zero.`);
    }
  }

  /**
   * @method getPendingCount
   * @description Exposes aggregate transaction metrics balances transparently.
   */
  public async getPendingCount(): Promise<number> {
    return this.salesRepository.getPendingCount();
  }
}