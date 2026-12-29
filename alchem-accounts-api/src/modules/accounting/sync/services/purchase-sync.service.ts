// src/modules/accounting/sync/services/purchase-sync.service.ts
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PurchaseRepository } from '../repositories/purchase.repository';
import { ApSyncRepository } from '../repositories/ap-sync.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { SupplierLedgerService } from '../../posting/services/supplier-ledger.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';

import { PurchaseInvoiceQueueDto } from '../dto/purchase-invoice-queue.dto';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ChartOfAccount } from '../../entities/coa.entity';

/**
 * Local 2-decimal rounding helper.
 * (Defined here instead of importing from reports/utils/balance.util so the
 * posting maths does not depend on a reporting module. Use 0 decimals if your
 * base currency has none, e.g. BIF.)
 */
const round2 = (n: number): number =>
  Math.round((n + Number.EPSILON) * 100) / 100;

interface ResolvedAmounts {
  /** Invoice currency */
  grossAmount: number;
  taxAmount: number;
  netAmount: number;
  /** Local currency (null when FX rate is unavailable) */
  grossLocal: number | null;
  taxLocal: number | null;
  netLocal: number | null;
  lines: {
    hasLines: boolean;
    linesAmount: number;
    linesTax: number;
    linesNet: number;
  };
}

@Injectable()
export class PurchaseSyncService {
  private readonly logger = new Logger(PurchaseSyncService.name);

  constructor(
    private readonly purchaseRepository: PurchaseRepository,
    private readonly apSyncRepository: ApSyncRepository,
    private readonly supplierLedgerService: SupplierLedgerService,
    private readonly eventPostingService: EventPostingService,
    @InjectDataSource() private readonly accountsDataSource: DataSource,
  ) {}

  // ==================== LISTING ====================

  public async getPendingInvoices(ledgerStatus: string = 'ALL'): Promise<PurchaseInvoiceQueueDto[]> {
    const queue = await this.purchaseRepository.getPendingInvoiceQueue(ledgerStatus);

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

        const currencyCode =
          (item.currencyCode || localCurrency || '')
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
            if (item.invoiceCreationDate) {
              invoiceFxRate = await this.apSyncRepository.getPurchaseInvoiceFxRate(
                currencyCode,
                item.invoiceCreationDate,
                item.companyKey,
              );
            }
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

  public async getPendingCount(): Promise<number> {
    const queue = await this.purchaseRepository.getPendingInvoiceQueue();
    return queue.length;
  }

  // ==================== BATCH SYNC ====================

  public async syncPendingInvoices(): Promise<any> {
    this.logger.log(
      'Executing pending purchase invoice synchronization sweep...',
    );

    const queue = await this.purchaseRepository.getPendingInvoiceQueue();
    this.logger.log(
      `Found ${queue.length} pending purchase invoices to synchronize.`,
    );

    const results: any[] = [];
    let successCount = 0;
    let failedCount = 0;
    let skippedCount = 0;
    let duplicateCount = 0;

    for (const item of queue) {
      try {
        const syncResult = await this.syncInvoice(item.invoiceId);
        results.push(syncResult);

        if (syncResult.status === 'SUCCESS') successCount++;
        else if (syncResult.status === 'SKIPPED') skippedCount++;
        else if (syncResult.status === 'DUPLICATE') duplicateCount++;
        else failedCount++;
      } catch (error: any) {
        this.logger.error(
          `Failed to sync invoice ID ${item.invoiceId}: ${error.message}`,
          error.stack,
        );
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
      skipped: skippedCount,
      duplicate: duplicateCount,
      total: queue.length,
      results,
    };
  }

  // ==================== SINGLE SYNC ====================

  /**
   * @method syncInvoice
   * @description Syncs a single purchase invoice: posts accounting entries AND
   * performs the full downstream AP synchronization (sync log, AP invoice state,
   * AP ledger, AP supplier account).
   *
   * Amounts:
   *  - Gross  = commercial_invoice.gross_amount (supplier liability)
   *  - Tax    = SUM(commercial_invoice_details.tax_amount) (header fallback if no lines)
   *  - Net    = Gross - Tax (Stock-in-Hand; keeps Dr = Cr)
   *
   * All amounts are converted to company local currency using forex_rate_master.
   */
  public async syncInvoice(invoiceId: number): Promise<any> {
    this.logger.log(
      `Processing core ledger execution for single purchase invoice ID: ${invoiceId}`,
    );

    const invoice = await this.purchaseRepository.getInvoice(invoiceId);
    const proformaReference =
      await this.purchaseRepository.getProformaInvoiceReference(invoiceId);
    if (!proformaReference.proformaInvoiceId) {
      throw new BadRequestException(
        `Commercial invoice ${invoiceId} is not linked to a supplier proforma invoice.`,
      );
    }

    // One supplier liability per sup_prof_inv. Commercial invoices are only
    // used as the GRN-DONE eligibility gate and as source detail rows.
    const spi = await this.purchaseRepository.getProformaInvoicePostingData(
      proformaReference.proformaInvoiceId,
    );
    (invoice as any).gross_amount = spi.grossAmount;
    (invoice as any).tax_amount = spi.taxAmount;

    const grossAmount = Number(spi.grossAmount ?? 0);

    if (grossAmount <= 0) {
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
    const invoiceDate = this.toDate(invoice.invoice_date);
    const invoiceCreationDate = await this.purchaseRepository.getInvoiceCreationDate(invoiceId);
    const fxRateDate = invoiceCreationDate;
    const proformaInvoiceNo =
      spi.proformaInvoiceNumber ?? `PFI-${spi.proformaInvoiceId}`;
    // Supplier-facing accounting reference is the SPI number, never an individual CI number.
    const invoiceNo = proformaInvoiceNo;
    const supplierName =
      (invoice as any).supplier?.supplier_name ??
      `Supplier ${supplierKey}`;
    const purchaseNarration =
      `Purchase Invoice for ${supplierName} against supplier proforma invoice ${proformaInvoiceNo}`;

    // Interactive Posting Center flow: do not silently provision a supplier
    // ledger. Return setup metadata so the user can create/link the COA and
    // enter debit/credit opening balances in the same modal used by Sales.
    const existingSupplierLedger = await this.supplierLedgerService.findExistingLedger(
      supplierKey,
      undefined,
      companyKeyStr,
    );
    if (!existingSupplierLedger) {
      const supplier = await this.purchaseRepository.getSupplier(supplierKey);
      const coaRepository = this.accountsDataSource.getRepository(ChartOfAccount);
      let parentGroup = await coaRepository.findOne({
        where: { name: 'Accounts Payable (Creditors)', is_group: true },
      });
      if (!parentGroup) {
        parentGroup = await coaRepository.findOne({
          where: { code: '2100', is_group: true },
        });
      }
      if (!parentGroup) {
        throw new BadRequestException(
          'Accounts Payable (Creditors) parent group was not found in Chart of Accounts.',
        );
      }
      const supplierName = String(
        (supplier as any)?.supplier_name ??
        (supplier as any)?.supplierName ??
        `Supplier ${supplierKey}`,
      );
      return {
        invoiceId,
        invoiceNo,
        status: 'MISSING_SUPPLIER_LEDGER',
        supplierLedgerSetup: {
          supplierKey,
          supplierName,
          companyKey: companyKeyStr,
          coaCode: this.supplierLedgerService.buildLedgerCode(supplierKey, companyKeyStr),
          parentId: Number(parentGroup.id),
        },
        message: 'Supplier COA ledger is not linked. Create or link the supplier ledger with opening balances before posting.',
      };
    }

    await this.supplierLedgerService.ensureSupplierLedger(
      supplierKey,
      undefined,
      companyKeyStr,
    );

    // ── Currency + FX (company local currency from company_master) ──
    const rawCurrency =
      await this.purchaseRepository.getInvoiceCurrency(invoiceId);
    const currencyCode = (rawCurrency || '').toString().trim().toUpperCase();

    const localCurrency =
      await this.apSyncRepository.getCompanyLocalCurrency(companyId);

    const effectiveCurrency = currencyCode || localCurrency;

    if (effectiveCurrency !== localCurrency && !fxRateDate) {
      throw new BadRequestException(
        `Invoice creation date was not found for purchase invoice ${invoiceId}; cannot resolve its invoice-date FX conversion rate.`,
      );
    }
    const invoiceFxRate = effectiveCurrency === localCurrency
      ? 1
      : await this.apSyncRepository.getPurchaseInvoiceFxRate(
          effectiveCurrency,
          fxRateDate as Date | string,
          companyId,
        );

    if (invoiceFxRate == null) {
      throw new BadRequestException(
        `Exchange rate not found for ${effectiveCurrency} on ${this.toDateStr(this.toDate(fxRateDate))}. ` +
          `Please add the conversion rate in Daily FX Rates (forex_rate_master) for this date before posting.`,
      );
    }

    const fx = Number(invoiceFxRate);

    // ── Amounts: single resolver shared with the preview ──
    const resolved = await this.resolveInvoiceAmounts(invoice, invoiceId, fx);

    const totalAmount = resolved.grossAmount;
    const taxAmount = resolved.taxAmount;
    const totalAmountLocal = resolved.grossLocal as number;
    const taxAmountLocal = resolved.taxLocal as number;
    const netAmountLocal = resolved.netLocal as number;
    const baseAmount = totalAmountLocal;

    // ── AccountingSyncLog: PROCESSING ──
    const syncLog = await this.apSyncRepository.createSyncLogProcessing({
      sourceModule: 'SUP_PROF_INV',
      sourceId: String(spi.proformaInvoiceId),
      eventCode: 'PURCHASE_INVOICE',
      referenceNo: invoiceNo,
      payloadJson: {
        supplier_id: supplierKey,
        total_amount: String(totalAmount),
        total_amount_local: String(totalAmountLocal),
        tax_amount: String(taxAmount),
        tax_amount_local: String(taxAmountLocal),
        lines_tax: String(resolved.lines.linesTax),
        lines_net: String(resolved.lines.linesNet),
        currency_code: effectiveCurrency,
        local_currency: localCurrency,
        invoice_fx_rate: fx,
        invoice_number: invoiceNo,
        proforma_invoice_number: proformaInvoiceNo,
        narration: purchaseNarration,
      },
    });

    const context: PostingContext = {
      reference_id: spi.proformaInvoiceId,
      reference_no: proformaInvoiceNo,
      invoice_number: proformaInvoiceNo,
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
      foreign_currency:
        effectiveCurrency !== localCurrency ? effectiveCurrency : undefined,
      foreign_amount:
        effectiveCurrency !== localCurrency ? totalAmount : undefined,

      fiscal_period_id: undefined,
      description: purchaseNarration,
    };

    let postingResult: any;
    try {
      this.logger.log(
        `Routing transaction state to posting engine for event: 'PURCHASE_INVOICE'`,
      );
      postingResult =
        await this.eventPostingService.postPurchaseInvoice(context);
    } catch (error: any) {
      await this.apSyncRepository.markSyncLogStatus(syncLog.id, 'FAILED', {
        errorMessage: error.message,
      });
      throw error;
    }

    // Check duplicate FIRST — a duplicate may not carry a journal entry id.
    if (postingResult?.status === 'duplicate') {
      // The posting engine confirms this SPI already has a journal. Close all
      // GRN-DONE CI rows so the same supplier liability is not queued again.
      await this.purchaseRepository.markProformaDuplicate(spi.proformaInvoiceId);
      await this.apSyncRepository.markSyncLogStatus(syncLog.id, 'DUPLICATE');
      return {
        invoiceId,
        proformaInvoiceId: spi.proformaInvoiceId,
        invoiceNo,
        status: 'DUPLICATE',
      };
    }

    if (!postingResult || !postingResult.journalEntryId) {
      await this.apSyncRepository.markSyncLogStatus(syncLog.id, 'FAILED', {
        errorMessage:
          'Posting engine failed to return a valid journal entry ID.',
      });
      throw new Error(
        `Posting engine failed to return a valid journal entry ID for Invoice ID: ${invoiceId}`,
      );
    }

    // ── SUCCESS: mark posted + sync log ──
    await this.purchaseRepository.markProformaPosted(
      spi.proformaInvoiceId,
      postingResult.journalEntryId,
    );

    await this.apSyncRepository.markSyncLogStatus(syncLog.id, 'POSTED', {
      journalEntryId: String(postingResult.journalEntryId),
      responseJson: postingResult as any,
    });

    // ── AP Invoice State (foreign amounts + base outstanding in local) ──
    await this.apSyncRepository.createInvoiceStateIfNotExists({
      source_invoice_id: spi.proformaInvoiceId,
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
      sourceId: spi.proformaInvoiceId,
    });

    // ── Supplier Account outstanding (local currency) ──
    await this.apSyncRepository.upsertSupplierOutstanding(
      supplierKey,
      companyKeyStr,
      totalAmountLocal,
    );

    return {
      invoiceId,
      proformaInvoiceId: spi.proformaInvoiceId,
      proformaInvoiceNo,
      invoiceNo: proformaInvoiceNo,
      narration: purchaseNarration,
      status: 'SUCCESS',
      journalEntryId: postingResult.journalEntryId,
      currency: effectiveCurrency,
      local_currency: localCurrency,
      invoice_fx_rate: fx,
      total_amount: totalAmount,
      total_amount_local: totalAmountLocal,
    };
  }

  // ==================== PREVIEW ====================

  public async getInvoiceDetails(invoiceId: number) {
    const invoice = await this.purchaseRepository.getInvoice(invoiceId);
    const proformaReference =
      await this.purchaseRepository.getProformaInvoiceReference(invoiceId);
    const spi = proformaReference.proformaInvoiceId
      ? await this.purchaseRepository.getProformaInvoicePostingData(proformaReference.proformaInvoiceId)
      : null;
    if (spi) {
      (invoice as any).gross_amount = spi.grossAmount;
      (invoice as any).tax_amount = spi.taxAmount;
    }

    const supplier = invoice.supplier_key
      ? await this.purchaseRepository.getSupplier(Number(invoice.supplier_key))
      : null;

    const supplierName =
      (supplier as any)?.supplier_name ??
      (supplier as any)?.supplierName ??
      '—';

    // Preview is read-only: resolve an existing supplier ledger when available,
    // otherwise predict the same identity ensureSupplierLedger() will provision.
    let supplierLedger: ChartOfAccount | null = null;
    if (invoice.supplier_key) {
      const ledgerId = await this.supplierLedgerService.findExistingLedger(Number(invoice.supplier_key));
      if (ledgerId) {
        supplierLedger = await this.accountsDataSource.getRepository(ChartOfAccount).findOne({ where: { id: Number(ledgerId) } });
      }
    }
    const predictedSupplierLedger = !supplierLedger && invoice.supplier_key
      ? { code: this.supplierLedgerService.buildLedgerCode(Number(invoice.supplier_key)), name: `Creditors - ${supplierName}` }
      : null;
    const supplierLedgerCode = supplierLedger?.code || predictedSupplierLedger?.code || null;
    const supplierLedgerName = supplierLedger?.name || predictedSupplierLedger?.name || null;
    const proformaInvoiceNo =
      spi?.proformaInvoiceNumber ??
      (proformaReference.proformaInvoiceId != null
        ? `PFI-${proformaReference.proformaInvoiceId}`
        : 'N/A');
    const narration =
      `Purchase Invoice for ${supplierName} against supplier proforma invoice ${proformaInvoiceNo}`;

    const companyId = Number(invoice.company_key) || 1;
    const invoiceDate = this.toDate(invoice.invoice_date);
    const invoiceCreationDate = await this.purchaseRepository.getInvoiceCreationDate(invoiceId);
    const fxRateDate = invoiceCreationDate;
    const dateStr = this.toDateStr(invoiceDate);

    const rawCurrency =
      await this.purchaseRepository.getInvoiceCurrency(invoiceId);
    const currencyCode = (rawCurrency || '').toString().trim().toUpperCase();

    // Company currency may be unconfigured — return a message instead of a 400.
    let localCurrency: string | null = null;
    try {
      localCurrency =
        await this.apSyncRepository.getCompanyLocalCurrency(companyId);
    } catch {
      localCurrency = null;
    }

    if (!localCurrency) {
      const headerGross = Number(invoice.gross_amount ?? 0);
      return {
        invoice: {
          invoice_id: invoice.commercial_invoice_key,
          invoice_no: proformaInvoiceNo,
          proforma_invoice_id: proformaReference.proformaInvoiceId,
          proforma_invoice_no: proformaInvoiceNo,
          invoice_date: invoice.invoice_date,
          supplier_name: supplierName,
          supplier_key: invoice.supplier_key,
          company_key: invoice.company_key,
          currency_code: currencyCode || null,
          local_currency: null,
          invoice_fx_rate: null,
          fx_rate_missing: true,
          total_amount: headerGross,
          net_amount: null,
          tax_amount: null,
          total_amount_local: null,
          net_amount_local: null,
          tax_amount_local: null,
          discount_amount: 0,
          cogs_amount: 0,
          posting_status: invoice.accounting_posted ? 'POSTED' : 'PENDING',
        },
        narration,
        accountingPreview: [],
        totals: { totalDebit: 0, totalCredit: 0, isBalanced: false },
        warnings: [],
        message:
          'Company local currency is not configured in company_master. Set default_currency before posting.',
      };
    }

    const effectiveCurrency = currencyCode || localCurrency;

    const invoiceFxRate = effectiveCurrency === localCurrency
      ? 1
      : fxRateDate
        ? await this.apSyncRepository.getPurchaseInvoiceFxRate(effectiveCurrency, fxRateDate, companyId)
        : null;

    const fx = invoiceFxRate != null ? Number(invoiceFxRate) : null;
    const fxRateMissing = fx == null && effectiveCurrency !== localCurrency;

    // ── Amounts: same resolver as syncInvoice ──
    const {
      grossAmount,
      taxAmount,
      netAmount,
      grossLocal,
      taxLocal,
      netLocal,
      lines,
    } = await this.resolveInvoiceAmounts(invoice, invoiceId, fx);

    const cogsLocal = netLocal != null && netLocal > 0 ? netLocal : 0;

    // ── Warnings ──
    const warnings: string[] = [];
    if (grossAmount <= 0) {
      warnings.push('Gross amount is 0 — this invoice will be skipped on posting.');
    }
    if (!lines.hasLines) {
      warnings.push('No invoice lines found; tax taken from invoice header.');
    } else {
      const lineGap = round2(grossAmount - lines.linesNet);
      if (Math.abs(lineGap) >= 0.01) {
        warnings.push(
          `Header gross differs from line total by ${lineGap} (other charges / round-off). This difference is booked to Stock-in-Hand.`,
        );
      }
    }

    // Preview in LOCAL currency when rate is available; otherwise empty + message
    const stockLedger = await this.accountsDataSource.getRepository(ChartOfAccount).findOne({ where: { name: 'Stock-in-Hand' } });
    const inputTaxLedger = await this.accountsDataSource.getRepository(ChartOfAccount).findOne({ where: { name: 'Input TVA' } });
    const accountingPreview = fx != null && grossAmount > 0 ? [
      ...(Number(netLocal) > 0 ? [{ entry_type: 'DEBIT', account_id: stockLedger?.id ?? null, account_code: stockLedger?.code ?? null, account_name: stockLedger?.name ?? 'Stock-in-Hand (unmapped)', account: stockLedger ? `${stockLedger.code} - ${stockLedger.name}` : 'Stock-in-Hand (unmapped)', amount: netLocal, particulars: 'Debit Stock In Hand', description: 'Debit Stock In Hand', ledger_source: stockLedger ? 'EXISTING' : 'UNMAPPED' }] : []),
      ...(Number(taxLocal) > 0 ? [{ entry_type: 'DEBIT', account_id: inputTaxLedger?.id ?? null, account_code: inputTaxLedger?.code ?? null, account_name: inputTaxLedger?.name ?? 'Input TVA (unmapped)', account: inputTaxLedger ? `${inputTaxLedger.code} - ${inputTaxLedger.name}` : 'Input TVA (unmapped)', amount: taxLocal, particulars: 'Debit Input TVA', description: 'Debit Input TVA', ledger_source: inputTaxLedger ? 'EXISTING' : 'UNMAPPED' }] : []),
      ...(Number(grossLocal) > 0 && supplierLedgerCode && supplierLedgerName ? [{ entry_type: 'CREDIT', account_id: supplierLedger?.id ?? null, account_code: supplierLedgerCode, account_name: supplierLedgerName, account: `${supplierLedgerCode} - ${supplierLedgerName}`, amount: grossLocal, particulars: `Credit Supplier Ledger — ${supplierName}`, description: `Credit Supplier Ledger — ${supplierName}`, ledger_role: 'SUPPLIER_LEDGER', ledger_source: supplierLedger ? 'EXISTING' : 'PREDICTED', is_predicted: !supplierLedger }] : []),
    ] : [];

    const totalDebit = round2((netLocal ?? 0) + (taxLocal ?? 0));
    const totalCredit = grossLocal ?? 0;

    return {
      invoice: {
        invoice_id: invoice.commercial_invoice_key,
        invoice_no: proformaInvoiceNo,
        proforma_invoice_id: proformaReference.proformaInvoiceId,
        proforma_invoice_no: proformaInvoiceNo,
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
        lines_amount: lines.linesAmount,
        lines_tax: lines.linesTax,
        lines_net: lines.linesNet,
        discount_amount: 0,
        cogs_amount: cogsLocal,
        posting_status: invoice.accounting_posted ? 'POSTED' : 'PENDING',
      },
      narration,
      accountingPreview,
      totals: {
        totalDebit,
        totalCredit,
        isBalanced: fx != null && Math.abs(totalDebit - totalCredit) < 0.01,
      },
      warnings,
      message: fxRateMissing
        ? `Exchange rate not found for ${effectiveCurrency} on ${dateStr}. Please add the conversion rate in Daily FX Rates before posting.`
        : undefined,
    };
  }

  // ==================== PRIVATE HELPERS ====================

  /**
   * Single source of truth for invoice amounts, used by BOTH the preview
   * and the posting so they can never drift apart.
   *
   *  - Tax   : SUM(commercial_invoice_details.tax_amount); header fallback if no lines
   *  - Gross : commercial_invoice.gross_amount (supplier liability)
   *  - Net   : Gross - Tax (Stock-in-Hand; guarantees Dr = Cr)
   *
   * Local amounts are rounded once, and net is derived by subtraction.
   */
  private async resolveInvoiceAmounts(
    invoice: any,
    invoiceId: number,
    fx: number | null,
  ): Promise<ResolvedAmounts> {
    const grossAmount = Number(invoice.gross_amount ?? 0);
    const lines = await this.purchaseRepository.getInvoiceLineTotals(invoiceId);

    const taxAmount = lines.hasLines
      ? lines.linesTax
      : Number(invoice.tax_amount ?? 0);

    const netAmount = grossAmount - taxAmount;

    if (fx == null) {
      return {
        grossAmount,
        taxAmount,
        netAmount,
        grossLocal: null,
        taxLocal: null,
        netLocal: null,
        lines,
      };
    }

    const grossLocal = round2(grossAmount * fx);
    const taxLocal = round2(taxAmount * fx);
    const netLocal = round2(grossLocal - taxLocal);

    return {
      grossAmount,
      taxAmount,
      netAmount,
      grossLocal,
      taxLocal,
      netLocal,
      lines,
    };
  }

  private toDate(value: any): Date {
    if (value instanceof Date) return value;
    return value ? new Date(value) : new Date();
  }

  private toDateStr(date: Date): string {
    return date.toISOString().slice(0, 10);
  }
}