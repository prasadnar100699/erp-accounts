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
import { PostingHelper } from '../helpers/posting.helper';
import { CompanyService } from '../../company/company.service';
import { getBusinessToday } from '../../../../common/date/business-date.util';
import { dateOnlyAtUtcNoon, formatDateOnly } from '../../../../common/date/date-only.util';

export interface PreparedJournal {
  journal: JournalEntry;
  lines: JournalLine[];
  totalDebit: number;
  totalCredit: number;
}

export interface BatchPreviewLine {
  entry_type: 'DEBIT' | 'CREDIT';
  account_id: number;
  account_code: string | null;
  account_name: string;
  amount: number;
  description?: string;
  is_employee_line: boolean;
}

function postingDateValues(value: Date | string): { instant: Date; dateOnly: string } {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new BadRequestException('Invalid posting date.');
    }
    return { instant: value, dateOnly: getBusinessToday(value) };
  }

  const dateMatch = /^(\d{4}-\d{2}-\d{2})(?:$|[ T])/.exec(value);
  if (dateMatch && !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    try {
      const dateOnly = formatDateOnly(dateMatch[1]);
      return { instant: dateOnlyAtUtcNoon(dateOnly), dateOnly };
    } catch {
      throw new BadRequestException('Invalid posting date. Expected a valid YYYY-MM-DD date.');
    }
  }

  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) {
    throw new BadRequestException('Invalid posting date.');
  }
  return { instant, dateOnly: getBusinessToday(instant) };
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
    private readonly companyService: CompanyService,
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
      journalLine.line_description = context.use_narration_for_line_description
        ? (context.narration || context.description || lineConfig.description || event.eventName)
        : (lineConfig.description || context.description || event.eventName);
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

    // Accounting posting date takes precedence over the source transaction date.
    // Source dates remain available for reference/audit, not journal dating.
    const selectedPostingDate = context.posting_date;
    if (
      ['OPENING_STOCK', 'STOCK_ADJUSTMENT', 'PURCHASE_DEBIT_NOTE', 'SUPPLIER_MATERIAL_RETURN'].includes(eventCode) &&
      !selectedPostingDate
    ) {
      throw new BadRequestException(
        `Accounting posting date is required for ${eventCode}; source transaction date cannot be used as a fallback.`,
      );
    }
    const isPurchaseInvoice = eventCode.toUpperCase().trim() === 'PURCHASE_INVOICE';
    const postingDateValue = isPurchaseInvoice
      ? getBusinessToday()
      : selectedPostingDate || context.invoice_date || context.receipt_date;
    const normalizedDate = postingDateValue
      ? postingDateValues(postingDateValue)
      : { instant: new Date(), dateOnly: getBusinessToday() };
    const transactionDate = normalizedDate.instant;

    const computedVoucherType = this.mapEventCodeToVoucherType(eventCode, context);

    const assignedVoucherNumber = context.voucher_number ||
      await this.voucherNumberService.generateVoucherNumber(computedVoucherType, normalizedDate.dateOnly, queryRunner);

    const journalHeader = new JournalEntry();
    journalHeader.date = normalizedDate.dateOnly;
    journalHeader.description = context.narration || context.description || `${event.eventName} - ${context.reference_no || context.invoice_number}`;
    journalHeader.currency = context.currency ||
      (await this.companyService.getDefaultCurrency(context.company_key));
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

    if (upperEvent === 'SALES_INVOICE') {
      return 'SALES';
    }

    if (upperEvent === 'CASH_SALES_INVOICE') {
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

    if (upperEvent === 'AGENT_PAYMENT') {
      return paymentMode.includes('CASH') ? 'CASH_PAYMENT' : 'BANK_PAYMENT';
    }

    if (upperEvent === 'SALARY_PAYMENT') {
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

  /**
   * Batch-aware version of buildDraftJournal for events that need ONE
   * aggregated line per fixed ledger, PLUS one line per employee on the
   * dynamic EMPLOYEE_LEDGER mapping line (instead of a single line), PLUS
   * an optional rounding-adjustment plug line to keep the voucher balanced
   * when per-employee rounded amounts differ from the exact sum of the
   * fixed-ledger components.
   *
   * No ledger account id/code is hardcoded here — every account is resolved
   * via AccountResolverService against the SAME accounting_event_mapping_line
   * rows configured for `eventCode` (static accountId, or dynamic sources
   * like EMPLOYEE_LEDGER / CASH_ACCOUNT / etc., exactly as buildDraftJournal
   * uses them for a single-record posting). The rounding line is likewise
   * resolved from a mapping row — the one whose sourceField equals
   * 'rounding_adjustment' — so its target account is configured in the
   * database, never hardcoded in code.
   */
  public async buildBatchDraftJournal(
    eventCode: string,
    aggregateContext: PostingContext,
    employeeLines: Array<{ employeeKey: number; amount: number; description: string }>,
    queryRunner: QueryRunner,
  ): Promise<PreparedJournal> {
    this.logger.debug(`Initializing BATCH structural compilation for Accounting Event: '${eventCode}'.`);

    const event = await this.eventRepository.findByEventCode(eventCode);

    const mappingLines = await this.mappingRepository.getMappings(eventCode);
    if (!mappingLines || mappingLines.length === 0) {
      throw new BadRequestException(`No mapping lines for event '${eventCode}'`);
    }

    const fiscalPeriodId = aggregateContext.fiscal_period_id
      ? Number(aggregateContext.fiscal_period_id)
      : await this.resolveFiscalPeriodId();

    const compiledLines: JournalLine[] = [];

    for (const lineConfig of mappingLines) {
      const rawSource = lineConfig.dynamicSource?.toString().toUpperCase().trim();

      // --- Per-employee expansion (Salary Payable) ---
      if (rawSource === 'EMPLOYEE_LEDGER') {
        for (const emp of employeeLines) {
          if (!emp.amount || emp.amount === 0) continue;

          const empContext: PostingContext = {
            ...aggregateContext,
            employee_key: emp.employeeKey,
          };

          const targetAccount = await this.accountResolver.resolveAccount(
            lineConfig,
            empContext,
            queryRunner,
          );

          const journalLine = new JournalLine();
          journalLine.account_id = targetAccount.id;
          journalLine.line_description = emp.description || lineConfig.description || event.eventName;
          journalLine.fiscal_period_id = fiscalPeriodId;

          if (lineConfig.entryType === 'DEBIT') {
            journalLine.debit = emp.amount;
            journalLine.credit = 0;
          } else {
            journalLine.debit = 0;
            journalLine.credit = emp.amount;
          }

          compiledLines.push(journalLine);
        }
        continue;
      }

      // --- Rounding-adjustment plug line ---
      // Sign is determined at runtime (rounded total vs. exact total), not
      // by the mapping row's configured entryType, since a rounding
      // difference can legitimately land on either side depending on the
      // period. The TARGET ACCOUNT is still fully mapping-driven.
      if (lineConfig.sourceField === 'rounding_adjustment') {
        const rawAmount = Number(aggregateContext['rounding_adjustment'] || 0);
        if (Math.abs(rawAmount) < 0.01) continue;

        const amount = PostingHelper.round(Math.abs(rawAmount));
        const entryType: 'DEBIT' | 'CREDIT' = rawAmount > 0 ? 'DEBIT' : 'CREDIT';

        const targetAccount = await this.accountResolver.resolveAccount(
          lineConfig,
          aggregateContext,
          queryRunner,
        );

        const journalLine = new JournalLine();
        journalLine.account_id = targetAccount.id;
        journalLine.line_description =
          lineConfig.description || 'Rounding adjustment (rounded salary vs. exact net)';
        journalLine.fiscal_period_id = fiscalPeriodId;

        if (entryType === 'DEBIT') {
          journalLine.debit = amount;
          journalLine.credit = 0;
        } else {
          journalLine.debit = 0;
          journalLine.credit = amount;
        }

        compiledLines.push(journalLine);
        continue;
      }

      // --- Fixed / context-driven line ---
      // Resolved exactly as buildDraftJournal does, but against the
      // AGGREGATE context (period totals).
      const computedAmount = await this.amountResolver.resolveAmount(lineConfig, aggregateContext);
      if (computedAmount === 0) {
        this.logger.warn(`Skipping batch line seq=${lineConfig.sequence} (amount is 0)`);
        continue;
      }

      const targetAccount = await this.accountResolver.resolveAccount(
        lineConfig,
        aggregateContext,
        queryRunner,
      );

      const journalLine = new JournalLine();
      journalLine.account_id = targetAccount.id;
      journalLine.line_description = lineConfig.description || aggregateContext.description || event.eventName;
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
      throw new BadRequestException(`Event '${eventCode}' generated zero financial impacts for this batch.`);
    }

    const totalDebit = compiledLines.reduce((acc, l) => acc + Number(l.debit || 0), 0);
    const totalCredit = compiledLines.reduce((acc, l) => acc + Number(l.credit || 0), 0);

    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException(
        `Batch journal for event '${eventCode}' is unbalanced: Dr ${totalDebit.toFixed(2)} vs Cr ${totalCredit.toFixed(2)}. ` +
        `Ensure a 'rounding_adjustment' mapping line is configured for this event if rounded per-employee amounts ` +
        `can differ from exact fixed-ledger totals.`,
      );
    }

    const selectedPostingDate = aggregateContext.posting_date;
    const normalizedDate = selectedPostingDate
      ? postingDateValues(selectedPostingDate)
      : { instant: new Date(), dateOnly: getBusinessToday() };
    const transactionDate = normalizedDate.instant;
    const computedVoucherType = this.mapEventCodeToVoucherType(eventCode, aggregateContext);
    const assignedVoucherNumber =
      aggregateContext.voucher_number ||
      (await this.voucherNumberService.generateVoucherNumber(computedVoucherType, normalizedDate.dateOnly, queryRunner));

    const journalHeader = new JournalEntry();
    journalHeader.date = normalizedDate.dateOnly;
    journalHeader.description =
      aggregateContext.narration || aggregateContext.description || `${event.eventName} - ${aggregateContext.reference_no}`;
    journalHeader.currency = aggregateContext.currency ||
      (await this.companyService.getDefaultCurrency(aggregateContext.company_key));
    journalHeader.exchange_rate = aggregateContext.exchange_rate ? Number(aggregateContext.exchange_rate) : 1;
    journalHeader.foreign_currency = aggregateContext.foreign_currency
      ? String(aggregateContext.foreign_currency).toUpperCase()
      : null;
    journalHeader.foreign_amount = aggregateContext.foreign_amount ? Number(aggregateContext.foreign_amount) : null;
    journalHeader.reference_type = eventCode;
    journalHeader.reference_id = aggregateContext.reference_id;
    journalHeader.reference_number = aggregateContext.reference_no || '';
    journalHeader.voucher_type = computedVoucherType;
    journalHeader.voucher_number = assignedVoucherNumber;
    journalHeader.is_system_generated = true;
    journalHeader.is_posted = false;
    journalHeader.company_id = Number(aggregateContext.company_id) || 1;
    journalHeader.branch_id = Number(aggregateContext.branch_id) || 0;
    journalHeader.fiscal_period_id = fiscalPeriodId;

    return {
      journal: journalHeader,
      lines: compiledLines,
      totalDebit,
      totalCredit,
    };
  }

  /**
   * Read-only equivalent of buildBatchDraftJournal — resolves the SAME
   * accounts (fixed ledgers + per-employee EMPLOYEE_LEDGER lines + the
   * rounding-adjustment plug, if any) without persisting a journal. Used
   * purely to render an accurate accounting preview. Employee ledger resolution
   * may provision missing ledgers; other preview account lookups are read-only.
   */
  public async buildBatchPreviewLines(
    eventCode: string,
    aggregateContext: PostingContext,
    employeeLines: Array<{ employeeKey: number; amount: number; description: string }>,
    queryRunner: QueryRunner,
  ): Promise<BatchPreviewLine[]> {
    const mappingLines = await this.mappingRepository.getMappings(eventCode);
    if (!mappingLines || mappingLines.length === 0) {
      throw new BadRequestException(`No mapping lines for event '${eventCode}'`);
    }

    const previewLines: BatchPreviewLine[] = [];

    for (const lineConfig of mappingLines) {
      const rawSource = lineConfig.dynamicSource?.toString().toUpperCase().trim();

      // --- Per-employee expansion ---
      if (rawSource === 'EMPLOYEE_LEDGER') {
        for (const emp of employeeLines) {
          if (!emp.amount || emp.amount === 0) continue;

          const empContext: PostingContext = {
            ...aggregateContext,
            employee_key: emp.employeeKey,
          };

          const account = await this.accountResolver.resolveAccount(
            lineConfig,
            empContext,
            queryRunner,
          );

          previewLines.push({
            entry_type: lineConfig.entryType,
            account_id: account.id,
            account_code: account.code ?? null,
            account_name: account.name,
            amount: emp.amount,
            description: emp.description,
            is_employee_line: true,
          });
        }
        continue;
      }

      // --- Rounding-adjustment plug line ---
      if (lineConfig.sourceField === 'rounding_adjustment') {
        const rawAmount = Number(aggregateContext['rounding_adjustment'] || 0);
        if (Math.abs(rawAmount) < 0.01) continue;

        const amount = PostingHelper.round(Math.abs(rawAmount));
        const entryType: 'DEBIT' | 'CREDIT' = rawAmount > 0 ? 'DEBIT' : 'CREDIT';

        const account = await this.accountResolver.resolveAccount(
          lineConfig,
          aggregateContext,
          queryRunner,
          { readOnly: true },
        );

        previewLines.push({
          entry_type: entryType,
          account_id: account.id,
          account_code: account.code ?? null,
          account_name: account.name,
          amount,
          description: lineConfig.description || 'Rounding adjustment (rounded salary vs. exact net)',
          is_employee_line: false,
        });
        continue;
      }

      // --- Fixed / context-driven line ---
      const computedAmount = await this.amountResolver.resolveAmount(lineConfig, aggregateContext);
      if (computedAmount === 0) continue;

      const account = await this.accountResolver.resolveAccount(
        lineConfig,
        aggregateContext,
        queryRunner,
        { readOnly: true },
      );

      previewLines.push({
        entry_type: lineConfig.entryType,
        account_id: account.id,
        account_code: account.code ?? null,
        account_name: account.name,
        amount: computedAmount,
        description: lineConfig.description ?? undefined,
        is_employee_line: false,
      });
    }

    return previewLines;
  }
}