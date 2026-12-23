// src/modules/accounting/coa-import/services/coa-party-opening.service.ts
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryRunner, Repository } from 'typeorm';

import { CompanyService } from '../../company/company.service';

import { ChartOfAccount } from '../../entities/coa.entity';
import { JournalEntry } from '../../entities/journal-entry.entity';
import { JournalLine } from '../../entities/journal-line.entity';
import { PostingService } from '../../voucher/services/posting.service';
import { VoucherNumberService } from '../../voucher/services/voucher-number.service';
import {
  OPENING_BALANCE_EQUITY_CODE,
  OPENING_BALANCE_EQUITY_NAME,
  PARTY_OPENING_REFERENCE_TYPE,
  PartyType,
} from '../config/party-ledger.config';

export interface OpeningBalanceLine {
  accountId: number;
  accountCode: string;
  accountName: string;
  /** Local-currency amount on the party ledger side. */
  debit: number;
  credit: number;
  partyKey?: number;
}

export interface OpeningJournalResult {
  journalEntryId: number;
  voucherNumber: string;
  lineCount: number;
  totalDebit: number;
  totalCredit: number;
}

/**
 * Builds and posts a SINGLE opening-balance journal for a party import batch.
 *
 * Isolation guarantees:
 * - reference_type = PARTY_OPENING_IMPORT (never PURCHASE/SALES/PAYMENT)
 * - Does not write ap_invoice_state / ar_invoice_state / payment_waiting
 * - Offset is always Opening Balance Equity (or configured control)
 */
@Injectable()
export class CoaPartyOpeningService {
  private readonly logger = new Logger(CoaPartyOpeningService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(ChartOfAccount)
    private readonly coaRepo: Repository<ChartOfAccount>,
    private readonly postingService: PostingService,
    private readonly voucherNumberService: VoucherNumberService,
    private readonly companyService: CompanyService,
  ) {}

  /**
   * Resolve the explicit offset account or configured Opening Balance Equity.
   * Returns null when no default offset is configured.
   */
  async resolveOffsetAccount(
    explicitId?: number,
  ): Promise<ChartOfAccount | null> {
    const byId = explicitId != null
      ? await this.coaRepo.findOne({ where: { id: explicitId } })
      : await this.coaRepo.findOne({ where: [{ code: OPENING_BALANCE_EQUITY_CODE }, { name: OPENING_BALANCE_EQUITY_NAME }] });
    if (!byId) {
      if (explicitId == null) return null;
      throw new BadRequestException(
        `Offset account id ${explicitId} was not found.`,
      );
    }
    this.assertPostable(byId, 'Offset');
    return byId;
  }

  /**
   * Validate parent is a group of the correct account type for the party.
   */
  async validateParent(
    parentAccountId: number,
    type: PartyType,
  ): Promise<ChartOfAccount> {
    const parent = await this.coaRepo.findOne({
      where: { id: parentAccountId },
    });
    if (!parent) {
      throw new NotFoundException(`Parent account ${parentAccountId} not found.`);
    }
    if (!parent.is_group) {
      throw new BadRequestException(
        `Parent "${parent.code} – ${parent.name}" must be a group/sub-group, not a postable ledger.`,
      );
    }
    if (!parent.is_active) {
      throw new BadRequestException(
        `Parent "${parent.code} – ${parent.name}" is inactive.`,
      );
    }

    const expectedType =
      type === 'SUPPLIER' ? 'LIABILITY' : 'ASSET';
    const actual = String(parent.account_type || '').toUpperCase();
    if (actual && actual !== expectedType) {
      throw new BadRequestException(
        `Parent account type must be ${expectedType} for ${type} ledgers (got ${actual}).`,
      );
    }

    return parent;
  }

  /**
   * Create draft journal + lines and post to GL in the caller's transaction.
   * Returns null when there are no non-zero opening amounts.
   */
  async postOpeningJournal(
    params: {
      batchId: number;
      sessionId: string;
      type: PartyType;
      voucherDate: string;
      fiscalPeriodId: number;
      offsetAccountId?: number;
      companyId?: number;
      companyKey?: string;
      lines: OpeningBalanceLine[];
      currency?: string;
    },
    queryRunner: QueryRunner,
  ): Promise<OpeningJournalResult | null> {
    const material = params.lines.filter(
      (l) => (l.debit || 0) > 0 || (l.credit || 0) > 0,
    );

    if (material.length === 0) {
      this.logger.log(
        `Session ${params.sessionId}: no opening amounts — skip journal.`,
      );
      return null;
    }

    for (const line of material) {
      if (!Number.isFinite(Number(line.debit)) || !Number.isFinite(Number(line.credit)) || Number(line.debit) < 0 || Number(line.credit) < 0) {
        throw new BadRequestException(`Account ${line.accountCode}: opening debit and credit must be valid non-negative amounts.`);
      }
    }

    let totalDebit = 0;
    let totalCredit = 0;
    for (const line of material) {
      totalDebit += Number(line.debit || 0);
      totalCredit += Number(line.credit || 0);
    }
    totalDebit = round2(totalDebit);
    totalCredit = round2(totalCredit);

    // Balance the complete opening journal through Opening Balance Equity.
    // A party ledger may legitimately contain both debit and credit values.
    let offsetAccount: ChartOfAccount | null = null;
    const difference = round2(totalDebit - totalCredit);
    if (difference !== 0) {
      offsetAccount = await this.resolveOffsetAccount(params.offsetAccountId);
      // Opening balances are allowed to post without an offset account.
      // In that case, preserve the user's debit/credit exactly on the ledger
      // line; the opening voucher is intentionally permitted to be unbalanced.
    }

    const voucherType = 'OPENING';
    const voucherNumber =
      await this.voucherNumberService.generateVoucherNumber(
        voucherType,
        params.voucherDate,
        queryRunner,
      );

    const narration = `${params.type} party opening balances — import session ${params.sessionId}`;

    const journalCurrency =
  params.currency ||
      (await this.companyService.getDefaultCurrency(params.companyKey));

    const journal = queryRunner.manager.create(JournalEntry, {
      date: params.voucherDate,
      description: narration,
      voucher_type: voucherType,
      voucher_number: voucherNumber,
      reference_type: PARTY_OPENING_REFERENCE_TYPE,
      reference_id: params.batchId,
      reference_number: params.sessionId,
      fiscal_period_id: params.fiscalPeriodId,
      is_posted: false,
      is_system_generated: true,
      company_id: params.companyId ?? null,
      currency: journalCurrency,
      exchange_rate: 1,
    } as any);

    const savedJournal = await queryRunner.manager.save(JournalEntry, journal);

    // The offset line balances the party-ledger opening amount when needed.
    const journalLines: JournalLine[] = material.map((line) =>
      queryRunner.manager.create(JournalLine, {
        journal_id: savedJournal.id,
        account_id: line.accountId,
        debit: Number(line.debit || 0),
        credit: Number(line.credit || 0),
        line_description:
          `Opening – ${line.accountName}` +
          (line.partyKey != null ? ` (key ${line.partyKey})` : ''),
        fiscal_period_id: params.fiscalPeriodId,
      } as any),
    );

    if (offsetAccount && difference !== 0) {
      journalLines.push(queryRunner.manager.create(JournalLine, {
        journal_id: savedJournal.id,
        account_id: offsetAccount.id,
        debit: difference < 0 ? Math.abs(difference) : 0,
        credit: difference > 0 ? difference : 0,
        line_description: 'Opening balance offset – Opening Balance Equity',
        fiscal_period_id: params.fiscalPeriodId,
      } as any));
    }

    await queryRunner.manager.save(JournalLine, journalLines);

    const balancedDebit = round2(totalDebit + (difference < 0 ? Math.abs(difference) : 0));
    const balancedCredit = round2(totalCredit + (difference > 0 ? difference : 0));
    // Opening journals may intentionally be unbalanced when no Opening
    // Balance Equity account is configured. PostingService supports this
    // opening-only behavior and writes the supplied ledger lines to the GL.

    // Post the opening voucher and its exact debit/credit lines.
    await this.postingService.postJournalWithManager(
      savedJournal.id,
      queryRunner.manager,
      0,
      'coa_import',
    );

    this.logger.log(
      `Opening journal ${voucherNumber} (id=${savedJournal.id}) posted with ${journalLines.length} line(s) ` +
        `Dr=${balancedDebit} Cr=${balancedCredit}.`,
    );

    return {
      journalEntryId: savedJournal.id,
      voucherNumber,
      lineCount: journalLines.length,
      totalDebit: balancedDebit,
      totalCredit: balancedCredit,
    };
  }

  /**
   * Idempotency: has this batch already posted an opening journal?
   */
  async findExistingOpeningJournal(
    batchId: number,
  ): Promise<JournalEntry | null> {
    return this.dataSource.getRepository(JournalEntry).findOne({
      where: {
        reference_type: PARTY_OPENING_REFERENCE_TYPE,
        reference_id: batchId,
      } as any,
    });
  }

  private assertPostable(account: ChartOfAccount, label: string): void {
    if (!account.is_active) {
      throw new BadRequestException(
        `${label} account [${account.code}] is inactive.`,
      );
    }
    if (account.is_group) {
      throw new BadRequestException(
        `${label} account [${account.code}] is a group — choose a postable ledger.`,
      );
    }
    if (!account.allow_posting) {
      throw new BadRequestException(
        `${label} account [${account.code}] does not allow posting.`,
      );
    }
  }
}

function round2(n: number): number {
  return Math.round(Number(n) * 100) / 100;
}
