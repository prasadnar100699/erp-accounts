import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PurchaseRepository } from '../repositories/purchase.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { SupplierLedgerService } from '../../posting/services/supplier-ledger.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';

import { PurchaseInvoiceQueueDto } from '../dto/purchase-invoice-queue.dto';

@Injectable()
export class PurchaseSyncService {
  private readonly logger = new Logger(PurchaseSyncService.name);

  constructor(
    private readonly purchaseRepository: PurchaseRepository,
    private readonly supplierLedgerService: SupplierLedgerService,
    private readonly eventPostingService: EventPostingService,
  ) {}

  /**
   * @method getPendingInvoices
   * @description Added back to fix FullSyncService compilation error.
   */
  public async getPendingInvoices(): Promise<PurchaseInvoiceQueueDto[]> {
    return this.purchaseRepository.getPendingInvoiceQueue();
  }

  /**
   * @method syncPendingInvoices
   * @description Fetches pending purchase invoices and syncs them iteratively.
   */
  public async syncPendingInvoices(): Promise<any> {
    this.logger.log('Executing pending purchase invoice synchronization sweep...');

    const queue = await this.purchaseRepository.getPendingInvoiceQueue();
    this.logger.log(`Found ${queue.length} pending purchase invoices to synchronize.`);

    const results: any[] = [];
    let successCount = 0;
    let failedCount = 0;

    for (const item of queue) {
      try {
        const syncResult = await this.syncInvoice(item.invoiceId);
        results.push(syncResult);
        successCount++;
      } catch (error) {
        this.logger.error(`Failed to sync invoice ID ${item.invoiceId}: ${error.message}`, error.stack);
        results.push({
          invoiceId: item.invoiceId,
          status: 'FAILED',
          error: error.message,
        });
        failedCount++;
      }
    }

    return {
      success: successCount,
      failed: failedCount,
      total: queue.length,
      results,
    };
  }

  /**
   * @method syncInvoice
   * @description Syncs a single purchase invoice, generates accounting entries, and marks it posted.
   * Always uses gross_amount as the posting amount per client requirement.
   */
  public async syncInvoice(invoiceId: number): Promise<any> {
    this.logger.log(`Processing core ledger execution for single purchase invoice ID: ${invoiceId}`);

    const invoice = await this.purchaseRepository.getInvoice(invoiceId);
    if (!invoice) {
      throw new NotFoundException(`Invoice with key ${invoiceId} could not be resolved.`);
    }

    const lines = await this.purchaseRepository.getInvoiceLines(invoiceId);

    // Always use gross_amount as the authoritative posting amount per client requirement.
    // total_amount is unreliable — invoices may have total_amount=0 with gross_amount populated.
    const grossAmount = Number(invoice.gross_amount ?? 0);
    const taxAmount   = Number(invoice.tax_amount   ?? 0);
    const totalAmount = grossAmount;              // gross_amount is the posting amount
    const netAmount   = grossAmount - taxAmount;  // net = gross minus tax

    if (totalAmount <= 0) {
      this.logger.warn(
        `Skipping invoice ${invoice.commercial_invoice_key} (${invoice.invoice_number}): gross_amount is 0 or negative.`,
      );
      return {
        invoiceId,
        invoiceNo: invoice.invoice_number,
        status: 'SKIPPED',
        reason: 'gross_amount is 0',
      };
    }

    await this.supplierLedgerService.ensureSupplierLedger(
      Number(invoice.supplier_key),
      Number(invoice.company_key),
    );

    const context: PostingContext = {
      reference_id:   invoice.commercial_invoice_key,
      reference_no:   invoice.invoice_number,
      invoice_number: invoice.invoice_number,
      invoice_date:   invoice.invoice_date ?? undefined,

      supplier_key:   invoice.supplier_key,
      supplier_id:    invoice.supplier_key,
      company_key: invoice.company_key != null ? String(invoice.company_key) : undefined,
      company_id:     Number(invoice.company_key),

      total_amount:   totalAmount,
      net_amount:     netAmount,
      tax_amount:     taxAmount,

      fiscal_period_id: undefined,
      description:    `Purchase Invoice - ${invoice.invoice_number}`,
    };

    this.logger.log(`Routing transaction state to posting engine for event: 'PURCHASE_INVOICE'`);
    const postingResult = await this.eventPostingService.postPurchaseInvoice(context);

    if (!postingResult || !postingResult.journalEntryId) {
      throw new Error(`Posting engine failed to return a valid journal entry ID for Invoice ID: ${invoiceId}`);
    }

    await this.purchaseRepository.markPosted(
      invoiceId,
      postingResult.journalEntryId,
    );

    return {
      invoiceId,
      invoiceNo: invoice.invoice_number,
      status: 'SUCCESS',
      journalEntryId: postingResult.journalEntryId,
    };
  }

  /**
   * @method getPendingCount
   * @description Returns the real-time count of pending items waiting in the queue.
   */
  public async getPendingCount(): Promise<number> {
    const queue = await this.purchaseRepository.getPendingInvoiceQueue();
    return queue.length;
  }
}