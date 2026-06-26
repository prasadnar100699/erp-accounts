import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { AccountingEventRepository } from '../repositories/accounting-event.repository';
import { AccountingEventMappingRepository } from '../repositories/accounting-event-mapping.repository';
import { AmountResolverService } from './amount-resolver.service';
import { AccountResolverService } from './account-resolver.service';
import { VoucherNumberService } from '../../voucher/services/voucher-number.service';
import { PostingContext } from '../interfaces/posting-context.interface';
import { JournalEntry } from '../../entities/journal-entry.entity';
import { JournalLine } from '../../entities/journal-line.entity';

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
    private readonly eventRepository: AccountingEventRepository,
    private readonly mappingRepository: AccountingEventMappingRepository,
    private readonly amountResolver: AmountResolverService,
    private readonly accountResolver: AccountResolverService,
    private readonly voucherNumberService: VoucherNumberService,
  ) {}

  /**
   * Refactored: Resolves standardized voucher prefixes via an explicit mapping dictionary
   * rather than substring approximations, and calculates precision-safe matching totals.
   */
  public async buildDraftJournal(
    eventCode: string,
    context: PostingContext,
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

    const compiledLines: JournalLine[] = [];

    for (const lineConfig of mappingLines) {
      const computedAmount = await this.amountResolver.resolveAmount(lineConfig, context);
      if (computedAmount === 0) {
        this.logger.warn(`Skipping line seq=${lineConfig.sequence} (${lineConfig.dynamicSource ?? lineConfig.sourceField}): resolved amount is 0 — check context field '${lineConfig.sourceField}'`);
        continue;
      }

      const targetAccount = await this.accountResolver.resolveAccount(lineConfig, context);

      const journalLine = new JournalLine();
      journalLine.account_id = targetAccount.id;
      journalLine.line_description = lineConfig.description || context.description || '';  // ← add this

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
      throw new BadRequestException(`Posting rejected: Evaluation of event '${eventCode}' generated zero financial impacts.`);
    }

    // Mathematical Total Valuations Check
    const totalDebit = compiledLines.reduce((acc, current) => acc + (current.debit || 0), 0);
    const totalCredit = compiledLines.reduce((acc, current) => acc + (current.credit || 0), 0);

    // Business Balance Guardrail Verification 
    if (Math.abs(totalDebit - totalCredit) > 0.0001) {
      throw new BadRequestException(`Posting rejected: Unbalanced journal generated. Total Debits: ${totalDebit}, Total Credits: ${totalCredit}`);
    }

    const transactionDate = context.invoice_date instanceof Date ? context.invoice_date : new Date();
    const computedVoucherType = this.mapEventCodeToVoucherType(eventCode);
    
    const assignedVoucherNumber = await this.voucherNumberService.generateVoucherNumber(
      computedVoucherType,
      transactionDate,
    );

    const targetCompanyId = context.company_id || context.company_key || 0;
    if (targetCompanyId === 0) {
      throw new BadRequestException('Posting rejected: Target company identity context could not be resolved.');
    }

    const journalHeader = new JournalEntry();
    journalHeader.date = transactionDate.toISOString().split('T')[0];
    journalHeader.description = 
      context.narration || 
      context.description || 
      `${event.eventName} - ${context.reference_no || context.invoice_number || context.reference_id}`;
    journalHeader.currency = context.currency || 'USD';
    journalHeader.exchange_rate = context.exchange_rate ? Number(context.exchange_rate) : 1.0000;
    
    journalHeader.reference_type = eventCode;
    journalHeader.reference_id = context.reference_id;
    journalHeader.reference_number = context.reference_no || context.invoice_number || '';
    
    journalHeader.voucher_type = computedVoucherType;
    journalHeader.voucher_number = assignedVoucherNumber;
    journalHeader.is_system_generated = true;
    journalHeader.is_posted = false; 
    
    journalHeader.company_id = Number(targetCompanyId);
    journalHeader.branch_id = context.branch_id || 0;
    journalHeader.fiscal_period_id = context.fiscal_period_id || 0;

    // Map dynamic matching fields onto entity if present
    if ('totalDebit' in journalHeader) (journalHeader as any).totalDebit = totalDebit;
    if ('totalCredit' in journalHeader) (journalHeader as any).totalCredit = totalCredit;

    return {
      journal: journalHeader,
      lines: compiledLines,
      totalDebit,
      totalCredit,
    };
  }

  /**
   * Refactored: Translates systematic business event handles into standard voucher registers.
   */
  private mapEventCodeToVoucherType(eventCode: string): string {
    const lookupMap: Record<string, string> = {
      'PURCHASE_INVOICE': 'PURCHASE',
      'SALES_INVOICE':    'SALES',
      'MANUAL_JOURNAL':   'JOURNAL',
      'CASH_RECEIPT':     'RECEIPT',
      'BANK_RECEIPT':     'RECEIPT',
      'SUPPLIER_PAYMENT': 'PAYMENT',
      'CUSTOMER_REFUND':  'PAYMENT',
      'CONTRA_ENTRY':     'CONTRA',
      'CREDIT_NOTE':      'CREDIT_NOTE',
      'DEBIT_NOTE':       'DEBIT_NOTE',
    };

    return lookupMap[eventCode.toUpperCase().trim()] || eventCode.substring(0, 10);
  }
}