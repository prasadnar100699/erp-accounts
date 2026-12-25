// src/modules/accounting/sync/services/agent-invoice-sync.service.ts
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { AgentInvoiceSyncRepository } from '../repositories/agent-invoice-sync.repository';
import { ApSyncRepository } from '../repositories/ap-sync.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { SupplierLedgerService } from '../../posting/services/supplier-ledger.service';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ChartOfAccount } from '../../entities/coa.entity';

/** Dedicated event: Dr Freight & Clearing (amount) / Cr Agent ledger (amount) */
const AGENT_EVENT_CODE = 'AGENT_INVOICE';

@Injectable()
export class AgentInvoiceSyncService {
  private readonly logger = new Logger(AgentInvoiceSyncService.name);

  constructor(
    private readonly agentInvoiceSyncRepository: AgentInvoiceSyncRepository,
    private readonly apSyncRepository: ApSyncRepository,
    private readonly eventPostingService: EventPostingService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly supplierLedgerService: SupplierLedgerService,
    @InjectDataSource() private readonly accountsDataSource: DataSource,
  ) {}

  async getPendingQueue() {
    const queue = await this.agentInvoiceSyncRepository.getPendingQueue();

    const enriched = await Promise.all(
      queue.map(async (item) => {
        const companyKey = Number(item.company_key) || 0;

        let localCurrency: string | null = null;
        try {
          localCurrency = await this.apSyncRepository.getCompanyLocalCurrency(
            companyKey || undefined,
          );
        } catch {
          localCurrency = null;
        }

        const currencyCode = (item.currency_code || localCurrency || '')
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
              item.invoice_date,
              companyKey || undefined,
            );
            fxRateMissing = invoiceFxRate == null;
          }
        } else if (currencyCode && !localCurrency) {
          fxRateMissing = true;
          invoiceFxRate = null;
        }

        return {
          ...item,
          currency_code: currencyCode,
          local_currency: localCurrency,
          invoice_fx_rate: invoiceFxRate,
          fx_rate_missing: fxRateMissing,
        };
      }),
    );

    return enriched;
  }

  async getPendingCount(): Promise<number> {
    return this.agentInvoiceSyncRepository.getPendingCount();
  }

  /**
   * Details + accounting preview for Posting Center drawer.
   * Single amount only (invoice total → local currency).
   * Endpoint: GET /accounting/sync/agent/:id/accounting-preview
   */
  async getInvoiceDetails(paymentWaitingId: number) {
    const invoice =
      await this.agentInvoiceSyncRepository.findById(paymentWaitingId);

    if (!invoice) {
      throw new NotFoundException(
        `Agent invoice ${paymentWaitingId} not found`,
      );
    }

    const amountForeign = Number(
      invoice.total_amount ?? invoice.amount_need_to_pay ?? 0,
    );

    const companyId = Number(invoice.company_key) || 1;
    const invoiceDate =
      invoice.invoice_date instanceof Date
        ? invoice.invoice_date
        : invoice.invoice_date
          ? new Date(invoice.invoice_date)
          : new Date();

    const rawCurrency =
      (await this.agentInvoiceSyncRepository.getInvoiceCurrency(
        paymentWaitingId,
      )) ??
      (await this.agentInvoiceSyncRepository.findCurrencyCode(
        invoice.forwarding_agent_key,
      )) ??
      invoice.currency_code;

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

    const amountLocal = fx != null ? amountForeign * fx : null;

    const agentName = invoice.agent_name ?? '—';
    const isPosted = invoice.payment_status === 'ACCOUNTED';

    // Preview resolves the configured expense account and the actual agent
    // sub-ledger. If the agent ledger is not provisioned yet, predict the same
    // code/name used by ensureSupportingAccountLedger() without creating it.
    const expenseLedger = await this.accountsDataSource.getRepository(ChartOfAccount).findOne({ where: { name: 'Freight & Clearing Charges' } });
    const agentLedgerId = invoice.forwarding_agent_key
      ? await this.supplierLedgerService.findExistingLedger(Number(invoice.forwarding_agent_key))
      : null;
    const agentLedger = agentLedgerId
      ? await this.accountsDataSource.getRepository(ChartOfAccount).findOne({ where: { id: Number(agentLedgerId) } })
      : null;
    const predictedAgentLedger = !agentLedger && invoice.forwarding_agent_key
      ? { code: this.supplierLedgerService.buildLedgerCode(Number(invoice.forwarding_agent_key)), name: `Creditors - ${agentName}` }
      : null;
    const narration = (invoice.remark || '').trim() || `Agent Invoice - ${invoice.invoice_number}`;
    const accountingPreview = fx != null && amountLocal != null && amountLocal > 0 ? [
      {
        entry_type: 'DEBIT', account_id: expenseLedger?.id ?? null,
        account_code: expenseLedger?.code ?? null,
        account_name: expenseLedger?.name ?? 'Freight & Clearing Charges (unmapped)',
        account: expenseLedger ? `${expenseLedger.code} - ${expenseLedger.name}` : 'Freight & Clearing Charges (unmapped)',
        amount: amountLocal, particulars: `Debit agent expense — ${invoice.invoice_number}`,
        description: `Debit agent expense — ${invoice.invoice_number}`,
        ledger_source: expenseLedger ? 'EXISTING' : 'UNMAPPED',
      },
      {
        entry_type: 'CREDIT', account_id: agentLedger?.id ?? null,
        account_code: agentLedger?.code ?? predictedAgentLedger?.code ?? null,
        account_name: agentLedger?.name ?? predictedAgentLedger?.name ?? `${agentName} Ledger`,
        account: agentLedger ? `${agentLedger.code} - ${agentLedger.name}` : predictedAgentLedger ? `${predictedAgentLedger.code} - ${predictedAgentLedger.name}` : `${agentName} Ledger`,
        amount: amountLocal, particulars: `Credit agent ledger — ${agentName}`,
        description: `Credit agent ledger — ${agentName}`,
        ledger_role: 'AGENT_LEDGER', ledger_source: agentLedger ? 'EXISTING' : predictedAgentLedger ? 'PREDICTED' : 'UNMAPPED',
        is_predicted: !agentLedger && !!predictedAgentLedger,
      },
    ] : [];

    const totalDebit = amountLocal ?? 0;
    const totalCredit = amountLocal ?? 0;

    const dateStr =
      invoiceDate instanceof Date
        ? invoiceDate.toISOString().slice(0, 10)
        : String(invoiceDate).substring(0, 10);

    return {
      invoice: {
        invoice_id: paymentWaitingId,
        invoice_no: invoice.invoice_number,
        invoice_date: invoice.invoice_date,
        supplier_name: agentName,
        supplier_key: invoice.forwarding_agent_key,
        agent_key: invoice.forwarding_agent_key,
        company_key: invoice.company_key,
        currency_code: effectiveCurrency,
        local_currency: localCurrency,
        invoice_fx_rate: fx,
        fx_rate_missing: fxRateMissing,
        total_amount: amountForeign,
        total_amount_local: amountLocal,
        // Kept for UI compatibility; posting uses single `amount` only
        net_amount: amountForeign,
        tax_amount: 0,
        net_amount_local: amountLocal,
        tax_amount_local: 0,
        discount_amount: 0,
        cogs_amount: 0,
        posting_status: isPosted ? 'POSTED' : 'PENDING',
        payment_status: invoice.payment_status,
        remark: invoice.remark ?? null,
        order_for: invoice.order_for ?? null,
      },
      narration,
      accountingPreview,
      totals: {
        totalDebit,
        totalCredit,
        isBalanced: fx != null && Math.abs(totalDebit - totalCredit) < 0.01,
      },
      message: fxRateMissing
        ? `Exchange rate not found for ${effectiveCurrency} on ${dateStr}. Please add the conversion rate in Daily FX Rates before posting.`
        : undefined,
    };
  }

  async syncInvoice(paymentWaitingId: number, createdBy?: number) {
    this.logger.log(
      `Syncing agent invoice payment_waiting_id=${paymentWaitingId}`,
    );

    const invoice =
      await this.agentInvoiceSyncRepository.findById(paymentWaitingId);

    if (!invoice) {
      throw new NotFoundException(
        `Agent invoice ${paymentWaitingId} not found`,
      );
    }

    if (invoice.payment_status === 'ACCOUNTED') {
      return {
        success: true,
        status: 'ALREADY_POSTED',
        payment_waiting_id: paymentWaitingId,
        message: 'Agent invoice already accounted',
      };
    }

    const amountForeign = Number(
      invoice.total_amount ?? invoice.amount_need_to_pay ?? 0,
    );
    if (amountForeign <= 0) {
      throw new BadRequestException(
        `Agent invoice ${paymentWaitingId} has zero/negative amount`,
      );
    }

    const period = await this.fiscalPeriodService.getCurrentFiscalPeriod();
    if (!period) {
      throw new BadRequestException('No active fiscal period configured');
    }
    await this.fiscalPeriodService.validateFiscalPeriod(period.id);

    const companyId = Number(invoice.company_key) || 1;
    const companyKeyStr =
      invoice.company_key != null ? String(invoice.company_key) : '1';

    // Do not silently provision an agent ledger during Posting Center posting.
    // Ask the user to create/link the COA first, with opening balances if needed.
    const agentKey = Number(invoice.forwarding_agent_key);
    const existingAgentLedger = agentKey > 0
      ? await this.supplierLedgerService.findExistingLedger(agentKey, undefined, companyKeyStr)
      : null;
    if (!existingAgentLedger) {
      const parentRows = await this.accountsDataSource.query(
        `SELECT id FROM chart_of_accounts
         WHERE (LOWER(TRIM(name)) = LOWER('Accounts Payable (Creditors)') OR code = '2100')
           AND is_group = 1 AND is_active = 1
         ORDER BY CASE WHEN LOWER(TRIM(name)) = LOWER('Accounts Payable (Creditors)') THEN 0 ELSE 1 END
         LIMIT 1`,
      );
      const parentId = Number(parentRows?.[0]?.id);
      if (!agentKey || !parentId) {
        throw new BadRequestException(
          !agentKey
            ? 'Agent is not linked to this invoice.'
            : 'Accounts Payable (Creditors) parent COA was not found. Configure the parent account before posting.',
        );
      }
      return {
        success: false,
        status: 'MISSING_AGENT_LEDGER',
        payment_waiting_id: paymentWaitingId,
        invoice_number: invoice.invoice_number,
        agentLedgerSetup: {
          agentKey,
          agentName: invoice.agent_name || `Agent ${agentKey}`,
          companyKey: companyKeyStr,
          coaCode: this.supplierLedgerService.buildLedgerCode(agentKey, companyKeyStr),
          parentId,
        },
        message: 'Agent COA ledger is not linked. Create or link the agent ledger with opening balances before posting.',
      };
    }

    const invoiceDate =
      invoice.invoice_date instanceof Date
        ? invoice.invoice_date
        : invoice.invoice_date
          ? new Date(invoice.invoice_date)
          : new Date();

    const rawCurrency =
      (await this.agentInvoiceSyncRepository.getInvoiceCurrency(
        paymentWaitingId,
      )) ??
      (await this.agentInvoiceSyncRepository.findCurrencyCode(
        invoice.forwarding_agent_key,
      )) ??
      invoice.currency_code;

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
    const amountLocal = amountForeign * fx;

    // Single amount only — mapping reads `amount` for both Dr expense and Cr agent ledger
    const context: PostingContext = {
      reference_id: paymentWaitingId,
      reference_no: invoice.invoice_number,
      invoice_number: invoice.invoice_number,
      invoice_date: invoiceDate,

      amount: amountLocal,
      total_amount: amountLocal,

      supplier_id: invoice.forwarding_agent_key,
      supplier_key: invoice.forwarding_agent_key,
      agent_key: invoice.forwarding_agent_key,
      reference_type: 'AGENT_INVOICE',

      company_key: companyKeyStr,
      company_id: companyId,

      fiscal_period_id: period.id,
      narration: `Agent expense invoice ${invoice.invoice_number}`,
      description: `Agent Invoice - ${invoice.invoice_number}`,

      currency: localCurrency,
      exchange_rate: fx,
      foreign_currency:
        effectiveCurrency !== localCurrency ? effectiveCurrency : undefined,
      foreign_amount:
        effectiveCurrency !== localCurrency ? amountForeign : undefined,
      created_by: createdBy,
    };

    const result = await this.eventPostingService.postEvent(
      AGENT_EVENT_CODE,
      context,
    );

    if (result.status !== 'SUCCESS' || result.journalEntryId == null) {
      throw new BadRequestException(
        `Posting failed: ${JSON.stringify(result)}`,
      );
    }

    await this.apSyncRepository.createInvoiceStateIfNotExists({
      source_invoice_id: paymentWaitingId,
      supplier_key: invoice.forwarding_agent_key,
      invoice_number: invoice.invoice_number,
      invoice_date: invoiceDate,
      currency_code: effectiveCurrency,
      total_amount: amountForeign,
      outstanding_amount: amountForeign,
      exchange_rate: fx,
      invoice_fx_rate: fx,
      payment_fx_rate: null,
      payment_date: null,
      base_outstanding: amountLocal,
      status: 'OPEN',
      is_closed: 'N',
      company_key: companyId,
    });

    await this.agentInvoiceSyncRepository.markAsAccounted(paymentWaitingId);

    return {
      success: true,
      status: 'SUCCESS',
      payment_waiting_id: paymentWaitingId,
      invoice_number: invoice.invoice_number,
      journal_entry_id: result.journalEntryId,
      voucher_number: result.voucherNumber,
      fiscal_period_id: period.id,
      currency: effectiveCurrency,
      local_currency: localCurrency,
      invoice_fx_rate: fx,
      total_amount: amountForeign,
      total_amount_local: amountLocal,
      message: 'Agent Expense Invoice posted successfully',
    };
  }

  async syncPending(): Promise<{
    success: number;
    failed: number;
    total: number;
    results: any[];
  }> {
    const queue = await this.getPendingQueue();
    this.logger.log(`Found ${queue.length} pending agent invoices`);

    const results: any[] = [];
    let success = 0;
    let failed = 0;

    for (const row of queue) {
      try {
        const r = await this.syncInvoice(row.payment_waiting_id);
        results.push(r);
        if (r.status === 'SUCCESS' || r.status === 'ALREADY_POSTED') {
          success++;
        } else {
          failed++;
        }
      } catch (error: any) {
        this.logger.error(
          `Failed agent invoice ${row.payment_waiting_id}: ${error.message}`,
        );
        results.push({
          payment_waiting_id: row.payment_waiting_id,
          status: 'FAILED',
          error: error.message,
        });
        failed++;
      }
    }

    return { success, failed, total: queue.length, results };
  }
}