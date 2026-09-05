// src/modules/accounting/expenses/services/expense-accounting.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AccountingEvent } from '../../entities/accounting-event.entity';
import { AccountingEventMappingLine } from '../../entities/accounting-event-mapping-line.entity';
import { ChartOfAccount } from '../../entities/coa.entity';
import { ApInvoiceState } from '../../entities/ap-invoice-state.entity';
import { AgentInvoiceRepository } from '../repositories/agent-invoice.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';

const AGENT_EVENT_CODE = 'AP_AGENT_EXPENSE_INVOICE';
  
@Injectable()
export class ExpenseAccountingService {
  constructor(
    @InjectRepository(AccountingEvent)
    private readonly accountingEventRepo: Repository<AccountingEvent>,
    @InjectRepository(AccountingEventMappingLine)
    private readonly mappingLineRepo: Repository<AccountingEventMappingLine>,
    @InjectRepository(ApInvoiceState)
    private readonly apInvoiceStateRepo: Repository<ApInvoiceState>,
    private readonly agentInvoiceRepository: AgentInvoiceRepository,
    private readonly eventPostingService: EventPostingService,
    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  async getAgentAccountingPreview(paymentWaitingId: number) {
    const invoice = await this.agentInvoiceRepository.findPaymentWaitingById(paymentWaitingId);
    if (!invoice) {
      return { success: false, message: 'Agent invoice not found' };
    }

    const amount = Number(invoice.total_amount ?? invoice.amount_need_to_pay ?? 0);

    const event = await this.accountingEventRepo.findOne({
      where: { eventCode: AGENT_EVENT_CODE, isActive: 1 },
    });
    if (!event) {
      throw new BadRequestException(`Accounting event ${AGENT_EVENT_CODE} not configured`);
    }

    const mapping = await this.mappingLineRepo
      .createQueryBuilder('aml')
      .innerJoin(ChartOfAccount, 'coa', 'coa.id = aml.account_id')
      .addSelect(['coa.code', 'coa.name'])
      .where('aml.event_id = :eventId', { eventId: event.id })
      .andWhere('aml.is_active = :isActive', { isActive: 1 })
      .orderBy('aml.sequence', 'ASC')
      .getRawAndEntities();

    const lines = mapping.entities.map((line, i) => ({
      sequence: line.sequence,
      account_id: line.accountId,
      account_code: mapping.raw[i].coa_code,
      account_name: mapping.raw[i].coa_name,
      entry_type: line.entryType,
      amount,
      description: line.description,
    }));

    return {
      success: true,
      event_code: event.eventCode,
      voucher_type: AGENT_EVENT_CODE,
      status: 'PREVIEW',
      payment_waiting_id: paymentWaitingId,
      reference_number: invoice.invoice_number,
      invoice_date: invoice.invoice_date,
      agent_key: invoice.forwarding_agent_key,
      company_key: invoice.company_key,
      amount,
      lines,
    };
  }

  async createAgentVoucher(paymentWaitingId: number, createdBy?: number) {
    // Fetch Agent Invoice
    const invoice = await this.agentInvoiceRepository.findPaymentWaitingById(paymentWaitingId);

    if (!invoice) {
      throw new BadRequestException(`Agent invoice ${paymentWaitingId} not found`);
    }

    const amount = Number(invoice.total_amount ?? invoice.amount_need_to_pay ?? 0);

    // Resolve Current Fiscal Period
    const period = await this.fiscalPeriodService.getCurrentFiscalPeriod();

    if (!period) {
      throw new BadRequestException('No active fiscal period configured');
    }

    // Validate Fiscal Period
    await this.fiscalPeriodService.validateFiscalPeriod(period.id);

    // Resolve Currency
    const currencyCode = await this.agentInvoiceRepository.findAgentCurrencyCode(
      invoice.forwarding_agent_key,
    );

    if (!currencyCode) {
      throw new BadRequestException(
        `No currency configured for forwarding agent ${invoice.forwarding_agent_key}`,
      );
    }

    // Build Posting Context
    const context: PostingContext = {
      reference_id: paymentWaitingId,
      reference_no: invoice.invoice_number,
      invoice_number: invoice.invoice_number,
      invoice_date: invoice.invoice_date,

      amount,
      total_amount: amount,
      net_amount: amount,
      tax_amount: 0,

      supplier_id: invoice.forwarding_agent_key,
      supplier_key: invoice.forwarding_agent_key,

      company_key: invoice.company_key ? String(invoice.company_key) : undefined,

      fiscal_period_id: period.id,

      narration: `Agent expense invoice ${invoice.invoice_number}`,

      currency: currencyCode,
      exchange_rate: 1,

      created_by: createdBy,
    };

    // Post Accounting Event
    const result = await this.eventPostingService.postEvent(AGENT_EVENT_CODE, context);

    if (result.status !== 'SUCCESS' || result.journalEntryId == null) {
      throw new BadRequestException(`Posting failed: ${JSON.stringify(result)}`);
    }

    // Create AP Invoice State (Only Once)
    const existingApState = await this.apInvoiceStateRepo.findOne({
      where: {
        source_invoice_id: paymentWaitingId,
      },
    });

    if (!existingApState) {
      await this.apInvoiceStateRepo.insert({
        source_invoice_id: paymentWaitingId,
        supplier_key: invoice.forwarding_agent_key,
        invoice_number: invoice.invoice_number,
        invoice_date: invoice.invoice_date,

        currency_code: currencyCode,

        total_amount: amount,
        outstanding_amount: amount,

        exchange_rate: 1,
        base_outstanding: amount,

        status: 'OPEN',

        company_key: invoice.company_key,
      });

      await this.agentInvoiceRepository.markInvoiceAsAccounted(paymentWaitingId);
    }

    return {
      success: true,
      message: 'Agent Expense Invoice posted successfully',
      posting_result: result,
      fiscal_period_id: period.id,
    };
  }
}