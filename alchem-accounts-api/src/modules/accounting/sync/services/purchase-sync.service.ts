import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PurchaseRepository } from '../repositories/purchase.repository';
import { ApSyncRepository } from '../repositories/ap-sync.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { SupplierLedgerService } from '../../posting/services/supplier-ledger.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';

import { PurchaseInvoiceQueueDto } from '../dto/purchase-invoice-queue.dto';

@Injectable()
export class PurchaseSyncService {
  private readonly logger = new Logger(PurchaseSyncService.name);

  constructor(
    private readonly purchaseRepository: PurchaseRepository,
    private readonly apSyncRepository: ApSyncRepository,
    private readonly supplierLedgerService: SupplierLedgerService,
    private readonly eventPostingService: EventPostingService,
  ) {}

  public async getPendingInvoices(): Promise<PurchaseInvoiceQueueDto[]> {
    return this.purchaseRepository.getPendingInvoiceQueue();
  }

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
   * @description Syncs a single purchase invoice: posts accounting entries AND
   * performs the full downstream AP synchronization (sync log, AP invoice state,
   * AP ledger, AP supplier account) — matching Python's full_sync AP block.
   * All logic lives inside the sync module; ApSyncRepository only touches
   * AP-related tables directly, without depending on the ap/ or fx/ modules.
   */
  public async syncInvoice(invoiceId: number): Promise<any> {
    this.logger.log(`Processing core ledger execution for single purchase invoice ID: ${invoiceId}`);

    const invoice = await this.purchaseRepository.getInvoice(invoiceId);
    if (!invoice) {
      throw new NotFoundException(`Invoice with key ${invoiceId} could not be resolved.`);
    }

    const grossAmount = Number(invoice.gross_amount ?? 0);
    const taxAmount = Number(invoice.tax_amount ?? 0);
    const totalAmount = grossAmount;
    const netAmount = grossAmount - taxAmount;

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

    const supplierKey = Number(invoice.supplier_key);
    const companyKeyStr = invoice.company_key != null ? String(invoice.company_key) : '1';
    const companyId = Number(invoice.company_key) || 1;
    const invoiceDate =
      invoice.invoice_date instanceof Date
        ? invoice.invoice_date
        : invoice.invoice_date
          ? new Date(invoice.invoice_date)
          : new Date();
    const invoiceNo = invoice.invoice_number ?? `INV-${invoice.commercial_invoice_key}`;

    await this.supplierLedgerService.ensureSupplierLedger(supplierKey,);

    // --- Currency + FX lookup (mirrors Python currency JOIN + fx_daily_rates) ---
    const currencyCode = await this.purchaseRepository.getInvoiceCurrency(invoiceId);
    const invoiceFxRate = await this.apSyncRepository.getInvoiceFxRate(currencyCode, invoiceDate);
    const baseAmount = invoiceFxRate ? totalAmount * invoiceFxRate : totalAmount;

    // --- AccountingSyncLog: PROCESSING ---
    const syncLog = await this.apSyncRepository.createSyncLogProcessing({
      sourceModule: 'COMMERCIAL_INVOICE',
      sourceId: String(invoiceId),
      eventCode: 'PURCHASE_INVOICE',
      referenceNo: invoiceNo,
      payloadJson: {
        supplier_id: supplierKey,
        total_amount: String(totalAmount),
        tax_amount: String(taxAmount),
        invoice_number: invoiceNo,
      },
    });

    const context: PostingContext = {
      reference_id: invoice.commercial_invoice_key,
      reference_no: invoiceNo,
      invoice_number: invoiceNo,
      invoice_date: invoiceDate,

      supplier_key: supplierKey,
      supplier_id: supplierKey,
      company_key: companyKeyStr,
      company_id: companyId,

      total_amount: totalAmount,
      net_amount: netAmount,
      tax_amount: taxAmount,
      cogs_amount: netAmount > 0 ? netAmount : 0,

      fiscal_period_id: undefined,
      description: `Purchase Invoice - ${invoiceNo}`,
    };

    let postingResult;
    try {
      this.logger.log(`Routing transaction state to posting engine for event: 'PURCHASE_INVOICE'`);
      postingResult = await this.eventPostingService.postPurchaseInvoice(context);
    } catch (error) {
      await this.apSyncRepository.markSyncLogStatus(syncLog.id, 'FAILED', {
        errorMessage: error.message,
      });
      throw error;
    }

    if (!postingResult || !postingResult.journalEntryId) {
      await this.apSyncRepository.markSyncLogStatus(syncLog.id, 'FAILED', {
        errorMessage: 'Posting engine failed to return a valid journal entry ID.',
      });
      throw new Error(`Posting engine failed to return a valid journal entry ID for Invoice ID: ${invoiceId}`);
    }

    if (postingResult.status === 'duplicate') {
      await this.apSyncRepository.markSyncLogStatus(syncLog.id, 'DUPLICATE');
      return {
        invoiceId,
        invoiceNo,
        status: 'DUPLICATE',
      };
    }

    // --- SUCCESS: mark posted + sync log ---
    await this.purchaseRepository.markPosted(invoiceId, postingResult.journalEntryId);

    await this.apSyncRepository.markSyncLogStatus(syncLog.id, 'POSTED', {
      journalEntryId: String(postingResult.journalEntryId),
      responseJson: postingResult as any,
    });

    // --- AP Invoice State (idempotent create) ---
    await this.apSyncRepository.createInvoiceStateIfNotExists({
      source_invoice_id: invoiceId,
      supplier_key: supplierKey,
      invoice_number: invoiceNo,
      invoice_date: invoiceDate,
      currency_code: currencyCode,
      total_amount: totalAmount,
      outstanding_amount: totalAmount,
      exchange_rate: invoiceFxRate,
      invoice_fx_rate: invoiceFxRate,
      payment_fx_rate: null,
      payment_date: null,
      base_outstanding: baseAmount,
      status: 'OPEN',
      is_closed: 'N',
      company_key: companyId,
    });

    // --- AP Ledger (idempotent create) ---
    await this.apSyncRepository.createLedgerEntryIfNotExists({
      supplierKey,
      companyKey: companyKeyStr,
      invoiceDate,
      invoiceNumber: invoiceNo,
      invoiceAmount: totalAmount,
      sourceId: invoiceId,
    });

    // --- Supplier Account outstanding balance ---
    await this.apSyncRepository.upsertSupplierOutstanding(supplierKey, companyKeyStr, totalAmount);

    return {
      invoiceId,
      invoiceNo,
      status: 'SUCCESS',
      journalEntryId: postingResult.journalEntryId,
    };
  }

  public async getPendingCount(): Promise<number> {
    const queue = await this.purchaseRepository.getPendingInvoiceQueue();
    return queue.length;
  }

  public async getInvoiceDetails(invoiceId: number) {
    const invoice = await this.purchaseRepository.getInvoice(invoiceId);
    if (!invoice) {
      throw new NotFoundException(`Invoice ${invoiceId} not found`);
    }

    const supplier = invoice.supplier_key
      ? await this.purchaseRepository.getSupplier(Number(invoice.supplier_key))
      : null;

    const grossAmount = Number(invoice.gross_amount ?? 0);
    const taxAmount = Number(invoice.tax_amount ?? 0);
    const netAmount = grossAmount - taxAmount;
    const cogsAmount = netAmount > 0 ? netAmount : 0;

    const supplierName =
      (supplier as any)?.supplier_name ??
      (supplier as any)?.supplierName ??
      '—';

    // Match PURCHASE_INVOICE mapping lines (seq 10 / 20 / 30)
    const accountingPreview = [
      {
        entry_type: 'DEBIT',
        account: 'Stock-in-Hand',
        amount: netAmount,
        description: 'Debit Stock In Hand',
      },
      {
        entry_type: 'DEBIT',
        account: 'Input TVA',
        amount: taxAmount,
        description: 'Debit Input TVA',
      },
      {
        entry_type: 'CREDIT',
        account: 'Supplier / Accounts Payable',
        amount: grossAmount,
        description: `Credit Supplier Ledger — ${supplierName}`,
      },
    ].filter((row) => Number(row.amount) > 0);

    const totalDebit = netAmount + taxAmount;
    const totalCredit = grossAmount;

    return {
      invoice: {
        invoice_id: invoice.commercial_invoice_key,
        invoice_no: invoice.invoice_number,
        invoice_date: invoice.invoice_date,
        supplier_name: supplierName,
        supplier_key: invoice.supplier_key,
        company_key: invoice.company_key,
        total_amount: grossAmount,
        net_amount: netAmount,
        tax_amount: taxAmount,
        discount_amount: 0,
        cogs_amount: cogsAmount,
        posting_status: invoice.accounting_posted ? 'POSTED' : 'PENDING',
      },
      accountingPreview,
      totals: {
        totalDebit,
        totalCredit,
        isBalanced: Math.abs(totalDebit - totalCredit) < 0.01,
      },
    };
  }
}