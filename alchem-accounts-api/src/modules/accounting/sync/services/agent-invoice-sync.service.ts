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

const AGENT_EVENT_CODE = 'PURCHASE_INVOICE';

@Injectable()
export class AgentInvoiceSyncService {
  private readonly logger = new Logger(AgentInvoiceSyncService.name);

  constructor(
    private readonly agentInvoiceSyncRepository: AgentInvoiceSyncRepository,
    private readonly apSyncRepository: ApSyncRepository,
    private readonly eventPostingService: EventPostingService,
    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  async getPendingQueue() {
    return this.agentInvoiceSyncRepository.getPendingQueue();
  }

  async getPendingCount(): Promise<number> {
    return this.agentInvoiceSyncRepository.getPendingCount();
  }

  /**
   * Post a single agent invoice (same responsibility as
   * ExpenseAccountingService.createAgentVoucher, now owned by sync).
   */
  async syncInvoice(paymentWaitingId: number, createdBy?: number) {
    this.logger.log(`Syncing agent invoice payment_waiting_id=${paymentWaitingId}`);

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

    const amount = Number(
      invoice.total_amount ?? invoice.amount_need_to_pay ?? 0,
    );
    if (amount <= 0) {
      throw new BadRequestException(
        `Agent invoice ${paymentWaitingId} has zero/negative amount`,
      );
    }

    const period = await this.fiscalPeriodService.getCurrentFiscalPeriod();
    if (!period) {
      throw new BadRequestException('No active fiscal period configured');
    }
    await this.fiscalPeriodService.validateFiscalPeriod(period.id);

    const currencyCode =
      (await this.agentInvoiceSyncRepository.findCurrencyCode(
        invoice.forwarding_agent_key,
      )) ?? invoice.currency_code ?? 'BIF';

    const invoiceDate =
      invoice.invoice_date instanceof Date
        ? invoice.invoice_date
        : invoice.invoice_date
          ? new Date(invoice.invoice_date)
          : new Date();

    const context: PostingContext = {
      reference_id: paymentWaitingId,
      reference_no: invoice.invoice_number,
      invoice_number: invoice.invoice_number,
      invoice_date: invoiceDate,

      amount,
      total_amount: amount,
      net_amount: amount,
      tax_amount: 0,

      supplier_id: invoice.forwarding_agent_key,
      supplier_key: invoice.forwarding_agent_key,
      agent_key: invoice.forwarding_agent_key,
      reference_type: 'AGENT_INVOICE',

      company_key:
        invoice.company_key != null ? String(invoice.company_key) : undefined,
      company_id: Number(invoice.company_key) || 1,

      fiscal_period_id: period.id,
      narration: `Agent expense invoice ${invoice.invoice_number}`,
      currency: currencyCode,
      exchange_rate: 1,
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

    // AP invoice state (idempotent)
    await this.apSyncRepository.createInvoiceStateIfNotExists({
      source_invoice_id: paymentWaitingId,
      supplier_key: invoice.forwarding_agent_key,
      invoice_number: invoice.invoice_number,
      invoice_date: invoiceDate,
      currency_code: currencyCode,
      total_amount: amount,
      outstanding_amount: amount,
      exchange_rate: 1,
      invoice_fx_rate: 1,
      payment_fx_rate: null,
      payment_date: null,
      base_outstanding: amount,
      status: 'OPEN',
      is_closed: 'N',
      company_key: Number(invoice.company_key) || undefined,
    });

    // Mark source as accounted (inventory DB)
    await this.agentInvoiceSyncRepository.markAsAccounted(paymentWaitingId);

    return {
      success: true,
      status: 'SUCCESS',
      payment_waiting_id: paymentWaitingId,
      invoice_number: invoice.invoice_number,
      journal_entry_id: result.journalEntryId,
      voucher_number: result.voucherNumber,
      fiscal_period_id: period.id,
      message: 'Agent Expense Invoice posted successfully',
    };
  }

  /** Batch: post all pending agent invoices. */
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