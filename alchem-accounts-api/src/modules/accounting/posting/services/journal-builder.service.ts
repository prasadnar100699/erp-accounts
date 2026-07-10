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
    if (!event) {
      throw new BadRequestException(`Posting rejected: Target Accounting Event '${eventCode}' is invalid.`);
    }

    const mappingLines = await this.mappingRepository.getMappings(eventCode);
    if (!mappingLines || mappingLines.length === 0) {
      throw new BadRequestException(`Posting rejected: Accounting Event '${eventCode}' has no line rules configured.`);
    }

    // === company_id resolution ===
    // IMPORTANT: company_id is a separate numeric field from company_key.
    // We NEVER derive company_id from company_key via Number(company_key) —
    // company_key (e.g. "ABC") is not numeric and must never be cast.
    let targetCompanyId = 1; // Safe default

    if (context.company_id !== undefined && context.company_id !== null) {
      const parsed = Number(context.company_id);
      if (!isNaN(parsed) && parsed > 0) {
        targetCompanyId = parsed;
      } else {
        this.logger.warn(`Invalid company_id in context for event ${eventCode}. Using default: 1`);
      }
    }
    // Deliberately: no fallback to company_key here. company_key is a
    // business/display identifier only and is unrelated to the numeric
    // company_id used for journal header scoping.

    // Resolve fiscal period
    const fiscalPeriodId = context.fiscal_period_id
      ? Number(context.fiscal_period_id)
      : await this.resolveFiscalPeriodId();

    this.logger.debug(
      `fiscal_period_id=${fiscalPeriodId} resolved for event='${eventCode}' company_id=${targetCompanyId} company_key=${context.company_key ?? '(none)'}`,
    );

    const compiledLines: JournalLine[] = [];

    for (const lineConfig of mappingLines) {
      const computedAmount = await this.amountResolver.resolveAmount(lineConfig, context);
      if (computedAmount === 0) {
        this.logger.warn(
          `Skipping line seq=${lineConfig.sequence} ` +
          `(${lineConfig.dynamicSource ?? lineConfig.sourceField}): amount is 0`,
        );
        continue;
      }

      const targetAccount = await this.accountResolver.resolveAccount(lineConfig, context, queryRunner);

      const journalLine = new JournalLine();
      journalLine.account_id       = targetAccount.id;
      journalLine.line_description = lineConfig.description || context.description || '';
      journalLine.fiscal_period_id = fiscalPeriodId;

      if (lineConfig.entryType === 'DEBIT') {
        journalLine.debit  = computedAmount;
        journalLine.credit = 0;
      } else {
        journalLine.debit  = 0;
        journalLine.credit = computedAmount;
      }

      compiledLines.push(journalLine);
    }

    if (compiledLines.length === 0) {
      throw new BadRequestException(`Posting rejected: Event '${eventCode}' generated zero financial impacts.`);
    }

    const totalDebit  = compiledLines.reduce((acc, l) => acc + (l.debit || 0), 0);
    const totalCredit = compiledLines.reduce((acc, l) => acc + (l.credit || 0), 0);

    if (Math.abs(totalDebit - totalCredit) > 0.0001) {
      throw new BadRequestException(`Unbalanced journal. Debits: ${totalDebit}, Credits: ${totalCredit}`);
    }

    const transactionDate =
      context.receipt_date instanceof Date ? context.receipt_date
      : context.invoice_date instanceof Date ? context.invoice_date
      : new Date();

    const computedVoucherType =
      context.voucher_type ??
      this.mapEventCodeToVoucherType(eventCode);
    const assignedVoucherNumber = context.voucher_number
      ? context.voucher_number
      : await this.voucherNumberService.generateVoucherNumber(computedVoucherType, transactionDate, queryRunner);

    const journalHeader = new JournalEntry();
    journalHeader.date             = transactionDate.toISOString().split('T')[0];
    journalHeader.description      = context.narration || context.description ||
                                    `${event.eventName} - ${context.reference_no || context.invoice_number || context.reference_id}`;
    journalHeader.currency         = context.currency || 'USD';
    journalHeader.exchange_rate    = context.exchange_rate ? Number(context.exchange_rate) : 1.0000;
    journalHeader.reference_type   = eventCode;
    journalHeader.reference_id     = context.reference_id;
    journalHeader.reference_number = context.reference_no || context.invoice_number || '';
    journalHeader.voucher_type     = computedVoucherType;
    journalHeader.voucher_number   = assignedVoucherNumber;
    journalHeader.is_system_generated = true;
    journalHeader.is_posted        = false;
    journalHeader.company_id       = targetCompanyId;
    journalHeader.branch_id        = context.branch_id || 0;
    journalHeader.fiscal_period_id = fiscalPeriodId;

    if ('totalDebit' in journalHeader) (journalHeader as any).totalDebit = totalDebit;
    if ('totalCredit' in journalHeader) (journalHeader as any).totalCredit = totalCredit;

    return {
      journal: journalHeader,
      lines: compiledLines,
      totalDebit,
      totalCredit,
    };
  }

  private mapEventCodeToVoucherType(eventCode: string): string {
    const lookupMap: Record<string, string> = {
      PURCHASE_INVOICE: 'PURCHASE',
      SALES_INVOICE: 'SALES',
      CASH_RECEIPT: 'CASH_RECEIPT',
      BANK_RECEIPT: 'BANK_RECEIPT',
      SUPPLIER_PAYMENT: 'BANK_PAYMENT',
      CUSTOMER_REFUND: 'BANK_PAYMENT',
      MANUAL_JOURNAL: 'JOURNAL',
      CONTRA_ENTRY: 'CONTRA',
      CREDIT_NOTE: 'JOURNAL',
      DEBIT_NOTE: 'JOURNAL',
      CUSTOMER_PAYMENT:
        (eventCode === 'CUSTOMER_PAYMENT'
          ? 'BANK_RECEIPT'
          : 'BANK_RECEIPT'),
    };
    return lookupMap[eventCode.toUpperCase()] ?? 'JOURNAL';
  }
}