import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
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
    const queue = await this.purchaseRepository.getPendingInvoiceQueue();

    const enriched = await Promise.all(
      queue.map(async (item) => {
        let localCurrency: string | null = null;
        try {
          localCurrency = await this.apSyncRepository.getCompanyLocalCurrency(
            item.companyKey || undefined,
          );
        } catch {
          // default_currency not set — list still works; posting will block
          localCurrency = null;
        }

        const currencyCode = (item.currencyCode || localCurrency || '')
          .toString()
          .trim()
          .toUpperCase() || null;

        let invoiceFxRate: number | null = null;
        let fxRateMissing = false;

        if (currencyCode && localCurrency) {
          if (currencyCode === localCurrency) {
            invoiceFxRate = 1;
            fxRateMissing = false;
          } else {
            invoiceFxRate = await this.apSyncRepository.getInvoiceFxRate(
              currencyCode,
              item.invoiceDate,
              item.companyKey,
            );
            fxRateMissing = invoiceFxRate == null;
          }
        } else if (currencyCode && !localCurrency) {
          // Cannot convert without company local currency
          fxRateMissing = true;
          invoiceFxRate = null;
        }

        return {
          ...item,
          currencyCode,
          localCurrency,
          invoiceFxRate,
          fxRateMissing,
        };
      }),
    );

    return enriched;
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
   *
   * All amounts are converted from the invoice currency to the company local
   * currency using forex_rate_master. If the invoice is in a foreign currency
   * and no rate exists for (or before) the invoice date, posting is refused
   * with a clear message to add the daily rate.
   */
  public async syncInvoice(invoiceId: number): Promise<any> {
    this.logger.log(
      `Processing core ledger execution for single purchase invoice ID: ${invoiceId}`,
    );

    const invoice = await this.purchaseRepository.getInvoice(invoiceId);
    if (!invoice) {
      throw new NotFoundException(
        `Invoice with key ${invoiceId} could not be resolved.`,
      );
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
    const companyKeyStr =
      invoice.company_key != null ? String(invoice.company_key) : '1';
    const companyId = Number(invoice.company_key) || 1;
    const invoiceDate =
      invoice.invoice_date instanceof Date
        ? invoice.invoice_date
        : invoice.invoice_date
          ? new Date(invoice.invoice_date)
          : new Date();
    const invoiceNo =
      invoice.invoice_number ?? `INV-${invoice.commercial_invoice_key}`;

    await this.supplierLedgerService.ensureSupplierLedger(supplierKey);

    // ── Currency + FX (company local currency from company_master — no hardcoding) ──
    const rawCurrency = await this.purchaseRepository.getInvoiceCurrency(invoiceId);
    const currencyCode = (rawCurrency || '').toString().trim().toUpperCase();

    const localCurrency =
      await this.apSyncRepository.getCompanyLocalCurrency(companyId);

    const effectiveCurrency = currencyCode || localCurrency;

    const invoiceFxRate = await this.apSyncRepository.getInvoiceFxRate(
      effectiveCurrency,
      invoiceDate,
      companyId,
    );

    if (invoiceFxRate == null) {
      const dateStr =
        invoiceDate instanceof Date
          ? invoiceDate.toISOString().slice(0, 10)
          : String(invoiceDate).substring(0, 10);

      throw new BadRequestException(
        `Exchange rate not found for ${effectiveCurrency} on ${dateStr}. ` +
          `Please add the conversion rate in Daily FX Rates (forex_rate_master) for this date before posting.`,
      );
    }

    const fx = Number(invoiceFxRate);

    // Convert all operational amounts to local currency
    const totalAmountLocal = totalAmount * fx;
    const taxAmountLocal = taxAmount * fx;
    const netAmountLocal = netAmount * fx;
    const baseAmount = totalAmountLocal;

    // ── AccountingSyncLog: PROCESSING ──
    const syncLog = await this.apSyncRepository.createSyncLogProcessing({
      sourceModule: 'COMMERCIAL_INVOICE',
      sourceId: String(invoiceId),
      eventCode: 'PURCHASE_INVOICE',
      referenceNo: invoiceNo,
      payloadJson: {
        supplier_id: supplierKey,
        total_amount: String(totalAmount),
        total_amount_local: String(totalAmountLocal),
        tax_amount: String(taxAmount),
        tax_amount_local: String(taxAmountLocal),
        currency_code: effectiveCurrency,
        local_currency: localCurrency,
        invoice_fx_rate: fx,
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

      // Journal is posted in LOCAL currency
      total_amount: totalAmountLocal,
      net_amount: netAmountLocal,
      tax_amount: taxAmountLocal,
      cogs_amount: netAmountLocal > 0 ? netAmountLocal : 0,

      currency: localCurrency,
      exchange_rate: fx,
      foreign_currency: effectiveCurrency !== localCurrency ? effectiveCurrency : undefined,
      foreign_amount: effectiveCurrency !== localCurrency ? totalAmount : undefined,

      fiscal_period_id: undefined,
      description: `Purchase Invoice - ${invoiceNo}`,
    };

    let postingResult;
    try {
      this.logger.log(
        `Routing transaction state to posting engine for event: 'PURCHASE_INVOICE'`,
      );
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
      throw new Error(
        `Posting engine failed to return a valid journal entry ID for Invoice ID: ${invoiceId}`,
      );
    }

    if (postingResult.status === 'duplicate') {
      await this.apSyncRepository.markSyncLogStatus(syncLog.id, 'DUPLICATE');
      return {
        invoiceId,
        invoiceNo,
        status: 'DUPLICATE',
      };
    }

    // ── SUCCESS: mark posted + sync log ──
    await this.purchaseRepository.markPosted(
      invoiceId,
      postingResult.journalEntryId,
    );

    await this.apSyncRepository.markSyncLogStatus(syncLog.id, 'POSTED', {
      journalEntryId: String(postingResult.journalEntryId),
      responseJson: postingResult as any,
    });

    // ── AP Invoice State (foreign amounts + base outstanding in local) ──
    await this.apSyncRepository.createInvoiceStateIfNotExists({
      source_invoice_id: invoiceId,
      supplier_key: supplierKey,
      invoice_number: invoiceNo,
      invoice_date: invoiceDate,
      currency_code: effectiveCurrency,
      total_amount: totalAmount,
      outstanding_amount: totalAmount,
      exchange_rate: fx,
      invoice_fx_rate: fx,
      payment_fx_rate: null,
      payment_date: null,
      base_outstanding: baseAmount,
      status: 'OPEN',
      is_closed: 'N',
      company_key: companyId,
    });

    // ── AP Ledger (local currency) ──
    await this.apSyncRepository.createLedgerEntryIfNotExists({
      supplierKey,
      companyKey: companyKeyStr,
      invoiceDate,
      invoiceNumber: invoiceNo,
      invoiceAmount: totalAmountLocal,
      sourceId: invoiceId,
    });

    // ── Supplier Account outstanding (local currency) ──
    await this.apSyncRepository.upsertSupplierOutstanding(
      supplierKey,
      companyKeyStr,
      totalAmountLocal,
    );

    return {
      invoiceId,
      invoiceNo,
      status: 'SUCCESS',
      journalEntryId: postingResult.journalEntryId,
      currency: effectiveCurrency,
      local_currency: localCurrency,
      invoice_fx_rate: fx,
      total_amount: totalAmount,
      total_amount_local: totalAmountLocal,
    };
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

    const supplierName =
      (supplier as any)?.supplier_name ??
      (supplier as any)?.supplierName ??
      '—';

    const companyId = Number(invoice.company_key) || 1;
    const invoiceDate =
      invoice.invoice_date instanceof Date
        ? invoice.invoice_date
        : invoice.invoice_date
          ? new Date(invoice.invoice_date)
          : new Date();

    const rawCurrency = await this.purchaseRepository.getInvoiceCurrency(invoiceId);
    const currencyCode = (rawCurrency || '').toString().trim().toUpperCase();
    const localCurrency =
      await this.apSyncRepository.getCompanyLocalCurrency(companyId);
    const effectiveCurrency = currencyCode || localCurrency;

    const invoiceFxRate = await this.apSyncRepository.getInvoiceFxRate(
      effectiveCurrency,
      invoiceDate,
      companyId,
    );

    const fx = invoiceFxRate != null ? Number(invoiceFxRate) : null;
    const fxRateMissing =
      fx == null && effectiveCurrency !== localCurrency;

    const grossLocal = fx != null ? grossAmount * fx : null;
    const taxLocal = fx != null ? taxAmount * fx : null;
    const netLocal = fx != null ? netAmount * fx : null;
    const cogsLocal = netLocal != null && netLocal > 0 ? netLocal : 0;

    // Preview in LOCAL currency when rate is available; otherwise empty + message
    const accountingPreview =
      fx != null
        ? [
            {
              entry_type: 'DEBIT',
              account: 'Stock-in-Hand',
              amount: netLocal,
              description: 'Debit Stock In Hand',
            },
            {
              entry_type: 'DEBIT',
              account: 'Input TVA',
              amount: taxLocal,
              description: 'Debit Input TVA',
            },
            {
              entry_type: 'CREDIT',
              account: 'Supplier / Accounts Payable',
              amount: grossLocal,
              description: `Credit Supplier Ledger — ${supplierName}`,
            },
          ].filter((row) => Number(row.amount) > 0)
        : [];

    const totalDebit = (netLocal ?? 0) + (taxLocal ?? 0);
    const totalCredit = grossLocal ?? 0;

    const dateStr =
      invoiceDate instanceof Date
        ? invoiceDate.toISOString().slice(0, 10)
        : String(invoiceDate).substring(0, 10);

    return {
      invoice: {
        invoice_id: invoice.commercial_invoice_key,
        invoice_no: invoice.invoice_number,
        invoice_date: invoice.invoice_date,
        supplier_name: supplierName,
        supplier_key: invoice.supplier_key,
        company_key: invoice.company_key,
        currency_code: effectiveCurrency,
        local_currency: localCurrency,
        invoice_fx_rate: fx,
        fx_rate_missing: fxRateMissing,
        total_amount: grossAmount,
        net_amount: netAmount,
        tax_amount: taxAmount,
        total_amount_local: grossLocal,
        net_amount_local: netLocal,
        tax_amount_local: taxLocal,
        discount_amount: 0,
        cogs_amount: cogsLocal,
        posting_status: invoice.accounting_posted ? 'POSTED' : 'PENDING',
      },
      accountingPreview,
      totals: {
        totalDebit,
        totalCredit,
        isBalanced:
          fx != null && Math.abs(totalDebit - totalCredit) < 0.01,
      },
      message: fxRateMissing
        ? `Exchange rate not found for ${effectiveCurrency} on ${dateStr}. Please add the conversion rate in Daily FX Rates before posting.`
        : undefined,
    };
  }

  public async getPendingCount(): Promise<number> {
    const queue = await this.purchaseRepository.getPendingInvoiceQueue();
    return queue.length;
  }
}