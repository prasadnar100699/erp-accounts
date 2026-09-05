import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';
import { AccountingEventRepository } from '../repositories/accounting-event.repository';
import { AccountingEventMappingRepository } from '../repositories/accounting-event-mapping.repository';
import { AmountResolverService } from './amount-resolver.service';
import { AccountResolverService } from './account-resolver.service';
import { VoucherNumberService } from '../../voucher/services/voucher-number.service';
import { PostingContext } from '../interfaces/posting-context.interface';
import { JournalEntry } from '../../entities/journal-entry.entity';
import { JournalLine } from '../../entities/journal-line.entity';
import { CompanyFiscalSettings } from '../../fiscal-period/entities/company-fiscal-settings.entity';

export interface PreparedJournal {
  journal: JournalEntry;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
}

@Injectable()
export class JournalBuilderService {
  private readonly logger = new Logger(JournalBuilderService.name);

  constructor(
    @InjectRepository(CompanyFiscalSettings)
    private readonly fiscalSettingsRepository: Repository<CompanyFiscalSettings>,
    private readonly eventRepository: AccountingEventRepository,
    private readonly mappingRepository: AccountingEventMappingRepository,
    private readonly amountResolver: AmountResolverService,
    private readonly accountResolver: AccountResolverService,
    private readonly voucherNumberService: VoucherNumberService,
  ) {}

  private async resolveFiscalPeriodId(): Promise<number> {
    const settings = await this.fiscalSettingsRepository.find({
      order: { id: 'ASC' },
      take: 1,
    });

    if (settings.length === 0) {
      throw new BadRequestException('No fiscal settings configured.');
    }

    const setting = settings[0];

    if (!setting.current_fiscal_period_id) {
      throw new BadRequestException('No active fiscal period configured.');
    }

    return Number(setting.current_fiscal_period_id);
  }

  public async buildDraftJournal(
    eventCode: string,
    context: PostingContext,
    queryRunner: QueryRunner,
  ): Promise<PreparedJournal> {
    this.logger.debug(`Initializing structural compilation for Accounting Event: '${eventCode}'.`);

    const event = await this.eventRepository.findByEventCode(eventCode);

    const mappingLines = await this.mappingRepository.getMappings(eventCode);
    if (!mappingLines || mappingLines.length === 0) {
      throw new BadRequestException(`No mapping lines for event '${eventCode}'`);
    }

    const fiscalPeriodId = context.fiscal_period_id
      ? Number(context.fiscal_period_id)
      : await this.resolveFiscalPeriodId();

    const compiledLines: JournalLine[] = [];

    for (const lineConfig of mappingLines) {
      const computedAmount = await this.amountResolver.resolveAmount(lineConfig, context);

      if (computedAmount === 0) {
        this.logger.warn(`Skipping line seq=${lineConfig.sequence} (amount is 0)`);
        continue;
      }

      const targetAccount = await this.accountResolver.resolveAccount(lineConfig, context, queryRunner);

      const journalLine = new JournalLine();
      journalLine.account_id = targetAccount.id;
      journalLine.line_description = lineConfig.description || context.description || event.eventName;
      journalLine.fiscal_period_id = fiscalPeriodId;

      if (lineConfig.entryType === 'DEBIT') {
        journalLine.debit = computedAmount;
        journalLine.credit = 0;
      } else {
        journalLine.debit = 0;
        journalLine.credit = computedAmount;
      }

      compiledLines.push(journalLine);
    }

    if (compiledLines.length === 0) {
      throw new BadRequestException(`Event '${eventCode}' generated zero financial impacts.`);
    }

    const totalDebit = compiledLines.reduce((acc, l) => acc + Number(l.debit || 0), 0);
    const totalCredit = compiledLines.reduce((acc, l) => acc + Number(l.credit || 0), 0);

    let transactionDate: Date;

    if (context.invoice_date) {
      transactionDate =
        context.invoice_date instanceof Date
          ? context.invoice_date
          : new Date(context.invoice_date);
    } else if (context.receipt_date) {
      transactionDate =
        context.receipt_date instanceof Date
          ? context.receipt_date
          : new Date(context.receipt_date);
    } else {
      transactionDate = new Date();
    }

    const computedVoucherType = this.mapEventCodeToVoucherType(eventCode, context);

    const assignedVoucherNumber = context.voucher_number ||
      await this.voucherNumberService.generateVoucherNumber(computedVoucherType, transactionDate, queryRunner);

    const journalHeader = new JournalEntry();
    journalHeader.date = transactionDate.toISOString().split('T')[0];
    journalHeader.description = context.narration || context.description || `${event.eventName} - ${context.reference_no || context.invoice_number}`;
    journalHeader.currency = context.currency || 'BIF';
    journalHeader.exchange_rate = context.exchange_rate ? Number(context.exchange_rate) : 1;
    journalHeader.foreign_currency = context.foreign_currency ? String(context.foreign_currency).toUpperCase() : null;
    journalHeader.foreign_amount = context.foreign_amount ? Number(context.foreign_amount) : null;
    journalHeader.reference_type = eventCode;
    journalHeader.reference_id = context.reference_id;
    journalHeader.reference_number = context.reference_no || context.invoice_number || '';
    journalHeader.voucher_type = computedVoucherType;
    journalHeader.voucher_number = assignedVoucherNumber;
    journalHeader.is_system_generated = true;
    journalHeader.is_posted = false;
    journalHeader.company_id = Number(context.company_id) || 1;
    journalHeader.branch_id = Number(context.branch_id) || 0;
    journalHeader.fiscal_period_id = fiscalPeriodId;

    return {
      journal: journalHeader,
      lines: compiledLines,
      totalDebit,
      totalCredit,
    };
  }

  private mapEventCodeToVoucherType(eventCode: string, context: PostingContext): string {
    const upperEvent = eventCode.toUpperCase();
    const paymentMode = String(context.payment_mode || context.paymentMode || '').toUpperCase();

    // Dynamic mapping based on Python logic
    if (upperEvent === 'SALES_INVOICE') {
      return 'SALES';
    }

    if (upperEvent === 'CASH_SALES_INVOICE') {   // ← ADD THIS
      return 'CASH_SALES';
    }

    if (upperEvent === 'PURCHASE_INVOICE' || upperEvent === 'SUPPLIER_INVOICE') {
      return 'PURCHASE';
    }

    if (upperEvent === 'AGENT_INVOICE') {
      return 'PURCHASE';
    }

    if (upperEvent === 'CUSTOMER_PAYMENT') {
      return paymentMode.includes('CASH') ? 'CASH_RECEIPT' : 'BANK_RECEIPT';
    }

    if (upperEvent === 'SUPPLIER_PAYMENT') {
      return paymentMode.includes('CASH') ? 'CASH_PAYMENT' : 'BANK_PAYMENT';
    }

    if (upperEvent.includes('CONTRA')) {
      return 'CONTRA';
    }

    if (['JOURNAL', 'MANUAL_JOURNAL', 'EXPENSE', 'ADJUSTMENT'].includes(upperEvent)) {
      return 'JOURNAL';
    }

    return 'JOURNAL'; // safe default
  }
}