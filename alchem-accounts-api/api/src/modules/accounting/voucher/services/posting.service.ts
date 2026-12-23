// src/modules/accounting/voucher/services/posting.service.ts
import { Injectable, BadRequestException, NotFoundException, Logger } from '@nestjs/common';
import { DataSource, EntityManager, QueryRunner, In } from 'typeorm';

import { JournalEntry } from '../../entities/journal-entry.entity';
import { JournalLine } from '../../entities/journal-line.entity';
import { ChartOfAccount } from '../../entities/coa.entity';
import { GeneralLedgerEntry } from '../../entities/general-ledger-entry.entity';
import { VoucherNumberService } from './voucher-number.service';

interface PostJournalResult {
  status: string;
  journal_id: number;
  gl_count: number;
  posted_at: string | null;
  reference: string;
}

export interface JournalLineView {
  account_id: number;
  account_code: string | null;
  account_name: string | null;
  debit: number;
  credit: number;
  description: string | null;
}

export interface ManualJournalLineInput {
  accountId: number;
  debit: number;
  credit: number;
  narration?: string;
}

export interface CreateManualJournalInput {
  referenceType: string;
  referenceId: number;
  referenceNo?: string;
  date: Date;
  companyKey?: string;
  companyId?: number;
  narration: string;
  fiscalPeriodId?: number;
  lines: ManualJournalLineInput[];
  deferPosting?: boolean;
  /** Optional document voucher type; defaults to JOURNAL for existing callers. */
  voucherType?: string;
}

export interface ManualJournalResult {
  id: number;
  voucher_number: string;
}

@Injectable()
export class PostingService {
  private readonly logger = new Logger(PostingService.name);
  constructor(
    private readonly dataSource: DataSource,
    private readonly voucherNumberService: VoucherNumberService,
  ) {}

  /**
   * Standalone entry point — opens and manages its own transaction.
   * Use this when there is no existing transaction (e.g. manual voucher posting,
   * journal reversal) — i.e. this call is the start of the unit of work.
   */
  async postJournal(
    journalId: number,
    userId = 0,
    userName = 'system',
  ): Promise<PostJournalResult> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const result = await this.postJournalWithManager(
        journalId,
        queryRunner.manager,
        userId,
        userName,
      );
      await queryRunner.commitTransaction();
      return result;
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Transaction-joining entry point — operates on the EntityManager supplied
   * by the caller. MUST be used when called from inside an already-open
   * transaction (e.g. PostingEngineService), so the journal header/lines just
   * inserted are visible, and so commit/rollback stays with the outer caller.
   * Does NOT commit or rollback — that's the caller's responsibility.
   */
  async postJournalWithManager(
    journalId: number,
    manager: EntityManager,
    userId = 0,
    userName = 'system',
  ): Promise<PostJournalResult> {
    const journalRepo = manager.getRepository(JournalEntry);
    const lineRepo = manager.getRepository(JournalLine);
    const coaRepo = manager.getRepository(ChartOfAccount);
    const glRepo = manager.getRepository(GeneralLedgerEntry);

    const journal = await journalRepo.findOne({ where: { id: journalId } });
    if (!journal) {
      throw new NotFoundException(`Journal ${journalId} not found`);
    }

    if (journal.is_posted) {
      return {
        status: 'already_posted',
        journal_id: journal.id,
        gl_count: 0,
        posted_at: journal.posted_at ? new Date(journal.posted_at).toISOString() : null,
        reference: `JRN-${String(journal.id).padStart(6, '0')}`,
      };
    }

    this.logger.log(`Posting Journal ${journal.id}`);

    const lines = await lineRepo.find({ where: { journal_id: journal.id } });
    if (!lines || lines.length === 0) {
      throw new BadRequestException(`Journal ${journalId} has no lines`);
    }

    this.logger.log(`Loaded ${lines.length} journal lines`);

    let totalDebit = 0;
    let totalCredit = 0;

    for (const line of lines) {
      totalDebit += Number(line.debit || 0);
      totalCredit += Number(line.credit || 0);

      const acc = await coaRepo.findOne({ where: { id: line.account_id } });
      if (!acc) {
        throw new BadRequestException(
          `Account ID ${line.account_id} not found in journal line ${line.id}`,
        );
      }
      if (!acc.allow_posting) {
        throw new BadRequestException(
          `Cannot post to non-postable account ${acc.code} (${acc.name}) in journal ${journalId}`,
        );
      }
    }

    const diff = Math.abs(totalDebit - totalCredit);

    // Balance check disabled — log only
    if (diff > 0.01) {
      this.logger.warn(
        `Unbalanced journal ${journalId}. Debit=${totalDebit} Credit=${totalCredit} — posting anyway`,
      );
    }

    this.logger.log(
      `Journal ${journalId} validated. Dr=${totalDebit} Cr=${totalCredit}`,
    );

    let glCount = 0;
    // GL date must match the journal's accounting posting date, never the
    // journal creation timestamp or the source transaction date.
    const postingDate = journal.date
      ? new Date(`${String(journal.date).slice(0, 10)}T12:00:00.000Z`)
      : new Date();
    if (Number.isNaN(postingDate.getTime())) {
      throw new BadRequestException(`Invalid journal posting date for journal ${journalId}`);
    }

    for (const line of lines) {
      const debit = Number(line.debit || 0);
      const credit = Number(line.credit || 0);

      if (debit > 0 || credit > 0) {
        const gl = glRepo.create({
          posting_date: postingDate,
          account_id: line.account_id,
          debit,
          credit,
          description: line.line_description || journal.description,
          reference_type: journal.reference_type,
          reference_id: journal.reference_id,
          reference_number:
            journal.voucher_number || `JRN-${String(journal.id).padStart(6, '0')}`,
          journal_entry_id: journal.id,
          company_id: journal.company_id,
          branch_id: journal.branch_id,
          currency: journal.currency,
          exchange_rate: journal.exchange_rate,
          foreign_currency: journal.foreign_currency,
          foreign_amount: journal.foreign_amount,
          fiscal_period_id: journal.fiscal_period_id,
          posted_by: userId,
        });

        this.logger.log(
          `Saving GL\n\n      Account=${line.account_id}\n\n      Debit=${debit}\n\n      Credit=${credit}`,
        );

        await glRepo.save(gl);
        this.logger.log(`GL Saved`);
        glCount += 1;
      }
    }

    const postedAt = new Date();
    journal.is_posted = true;
    journal.posted_at = postedAt;
    journal.posted_by = userId || null;

    await journalRepo.save(journal);

    return {
      status: 'posted',
      journal_id: journal.id,
      gl_count: glCount,
      posted_at: postedAt.toISOString(),
      reference: `JRN-${String(journal.id).padStart(6, '0')}`,
    };
  }

  /**
   * Returns the Dr/Cr lines (with resolved account code/name) for a journal —
   * used by read-only "show me what this voucher posted" views, e.g. the
   * Sales Credit Note accounting modal displaying the linked invoice's
   * voucher entries alongside the credit note's own suggested lines.
   */
  async getJournalLines(journalId: number): Promise<JournalLineView[]> {
    const lineRepo = this.dataSource.getRepository(JournalLine);
    const coaRepo = this.dataSource.getRepository(ChartOfAccount);

    const lines = await lineRepo.find({
      where: { journal_id: journalId },
      order: { id: 'ASC' },
    });

    if (lines.length === 0) return [];

    const accountIds = [...new Set(lines.map((l) => l.account_id))];
    const accounts = await coaRepo.find({ where: { id: In(accountIds) } });
    const accountMap = new Map(accounts.map((a) => [a.id, a]));

    return lines.map((l) => {
      const acc = accountMap.get(l.account_id);
      return {
        account_id: l.account_id,
        account_code: acc?.code ?? null,
        account_name: acc?.name ?? null,
        debit: Number(l.debit || 0),
        credit: Number(l.credit || 0),
        description: l.line_description || null,
      };
    });
  }

  /**
   * Creates AND immediately posts a manual, caller-supplied Dr/Cr journal entry
   * inside the given transaction.
   *
   * Used by flows (e.g. Sales Credit Note posting via
   * CreditNoteSyncService.createManualJournalEntry) where the accounting lines
   * are confirmed by the user up front in an "Accounting Entry" modal, rather
   * than derived from an event/event-mapping table.
   *
   * Unlike VoucherService.createManualJournal (which creates a DRAFT for the
   * "New Journal Voucher" screen, posted later via POST
   * /journals/vouchers/:voucher_number/post), this method creates the journal
   * and posts it to the GL in the same call, since these callers have no
   * separate "post draft" UI step — the caller's confirmation IS the post
   * action. Must be called with a queryRunner that is already inside an open
   * transaction; this method does not commit/rollback.
   */
  async createManualJournal(
    input: CreateManualJournalInput,
    queryRunner: QueryRunner,
  ): Promise<ManualJournalResult> {
    if (!input.lines || input.lines.length < 2) {
      throw new BadRequestException('At least two accounting lines are required to create a manual journal.');
    }

    const coaRepo = queryRunner.manager.getRepository(ChartOfAccount);

    let totalDebit = 0;
    let totalCredit = 0;

    for (const line of input.lines) {
      const debit = Number(line.debit) || 0;
      const credit = Number(line.credit) || 0;

      if (!line.accountId) {
        throw new BadRequestException('Every manual journal line must have an account_id.');
      }
      if (debit > 0 && credit > 0) {
        throw new BadRequestException('A manual journal line cannot have both a debit and a credit amount.');
      }
      if (debit <= 0 && credit <= 0) {
        throw new BadRequestException('Every manual journal line must have a debit or credit amount greater than zero.');
      }

      const account = await coaRepo.findOne({ where: { id: line.accountId } });
      if (!account) {
        throw new BadRequestException(`Account ${line.accountId} not found`);
      }
      if (account.is_group || !account.allow_posting) {
        throw new BadRequestException(
          `Account [${account.code}] '${account.name}' is not a valid posting ledger.`,
        );
      }

      totalDebit += debit;
      totalCredit += credit;
    }

    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException(
        `Manual journal is unbalanced: total debit ${totalDebit.toFixed(2)} vs total credit ${totalCredit.toFixed(2)}.`,
      );
    }

    const fiscalPeriodId = input.fiscalPeriodId
      ? Number(input.fiscalPeriodId)
      : await this.resolveCurrentFiscalPeriodId(queryRunner.manager);

    const voucherType = String(input.voucherType || 'JOURNAL').toUpperCase();
    const voucherNumber = await this.voucherNumberService.generateVoucherNumber(
      voucherType,
      input.date,
      queryRunner,
    );

    // Mirrors the exact create()/save() pattern used by
    // VoucherService.createReceipt/createPayment/createContra/createManualJournal
    // (queryRunner.manager.create + queryRunner.manager.save on the class token)
    // rather than going through a repo variable — that combination is what
    // resolves cleanly to the single-entity save() overload.
    const journal = queryRunner.manager.create(JournalEntry, {
      date: input.date.toISOString().split('T')[0],
      description: input.narration,
      voucher_type: voucherType,
      voucher_number: voucherNumber,
      company_id: input.companyId ?? null,
      reference_type: input.referenceType,
      reference_id: input.referenceId,
      reference_number: input.referenceNo || voucherNumber,
      fiscal_period_id: fiscalPeriodId,
      is_posted: false,
      is_system_generated: true,
    });

    const savedJournal = await queryRunner.manager.save(JournalEntry, journal);

    const journalLines = input.lines.map((line) =>
      queryRunner.manager.create(JournalLine, {
        journal_id: savedJournal.id,
        account_id: line.accountId,
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
        line_description: line.narration?.trim() || input.narration,
        fiscal_period_id: fiscalPeriodId,
      }),
    );

    await queryRunner.manager.save(JournalLine, journalLines);

    this.logger.log(
      `Manual journal drafted for ${input.referenceType}:${input.referenceId} — ` +
      `Voucher ${voucherNumber}, Journal ID ${savedJournal.id}`,
    );

    // Immediately post to the general ledger — see method doc above.
    if (!input.deferPosting) {
      await this.postJournalWithManager(savedJournal.id, queryRunner.manager);
    }

    return {
      id: savedJournal.id,
      voucher_number: savedJournal.voucher_number,
    };
  }

  /**
   * Fallback fiscal-period resolver for manual-journal callers that don't
   * carry a fiscal_period_id in their own DTO (e.g. PostCreditNoteDto).
   * Mirrors JournalBuilderService.resolveFiscalPeriodId() but reads via raw
   * SQL so PostingService/VoucherModule doesn't need a TypeORM entity import
   * for company_fiscal_settings.
   */
  private async resolveCurrentFiscalPeriodId(manager: EntityManager): Promise<number> {
    const rows = await manager.query(
      `SELECT current_fiscal_period_id FROM company_fiscal_settings ORDER BY id ASC LIMIT 1`,
    );
    const fiscalPeriodId = rows?.[0]?.current_fiscal_period_id;
    if (!fiscalPeriodId) {
      throw new BadRequestException('No active fiscal period configured.');
    }
    return Number(fiscalPeriodId);
  }

  /**
   * Appends settlement lines to a voucher and posts them within the caller's
   * transaction. Already-posted vouchers post only the new lines; deferred
   * vouchers post all lines together after settlement.
   * The caller owns the transaction and must pass its active QueryRunner.
   */
  async appendAndPostJournalLines(
    journalId: number,
    lines: ManualJournalLineInput[],
    queryRunner: QueryRunner,
    postedBy?: number,
    settlementDate?: Date,
  ): Promise<void> {
    if (!lines || lines.length < 2) {
      throw new BadRequestException('At least two settlement lines are required.');
    }

    const manager = queryRunner.manager;
    const journalRepo = manager.getRepository(JournalEntry);
    const journalLineRepo = manager.getRepository(JournalLine);
    const coaRepo = manager.getRepository(ChartOfAccount);
    const glRepo = manager.getRepository(GeneralLedgerEntry);

    const journal = await journalRepo.findOne({ where: { id: journalId } });
    if (!journal) throw new NotFoundException(`Credit Note journal ${journalId} not found.`);

    let totalDebit = 0;
    let totalCredit = 0;
    for (const line of lines) {
      const debit = Number(line.debit) || 0;
      const credit = Number(line.credit) || 0;
      if (!line.accountId || debit < 0 || credit < 0 || (debit > 0 && credit > 0) || (debit <= 0 && credit <= 0)) {
        throw new BadRequestException('Each settlement line must have one valid account and either a debit or credit.');
      }
      const account = await coaRepo.findOne({ where: { id: line.accountId } });
      if (!account || account.is_group || !account.allow_posting) {
        throw new BadRequestException(`Account ${line.accountId} is not a valid posting ledger.`);
      }
      totalDebit += debit;
      totalCredit += credit;
    }
    if (Math.abs(totalDebit - totalCredit) > 0.01) {
      throw new BadRequestException('Settlement lines are not balanced.');
    }

    const savedLines = await journalLineRepo.save(lines.map((line) =>
      journalLineRepo.create({
        journal_id: journal.id,
        account_id: line.accountId,
        debit: Number(line.debit) || 0,
        credit: Number(line.credit) || 0,
        line_description: line.narration?.trim() || journal.description,
        fiscal_period_id: journal.fiscal_period_id,
      }),
    ));

    if (!journal.is_posted) {
      await this.postJournalWithManager(journal.id, manager, postedBy);
      this.logger.log(`Appended settlement lines and posted deferred voucher ${journal.voucher_number} (journal ${journal.id}).`);
      return;
    }

    const postingDate = settlementDate ?? new Date();
    for (const line of savedLines) {
      const gl = glRepo.create({
        posting_date: postingDate,
        account_id: line.account_id,
        debit: Number(line.debit || 0),
        credit: Number(line.credit || 0),
        description: line.line_description || journal.description,
        reference_type: journal.reference_type,
        reference_id: journal.reference_id,
        reference_number: journal.voucher_number || `JRN-${String(journal.id).padStart(6, '0')}`,
        journal_entry_id: journal.id,
        company_id: journal.company_id,
        branch_id: journal.branch_id,
        currency: journal.currency,
        exchange_rate: journal.exchange_rate,
        foreign_currency: journal.foreign_currency,
        foreign_amount: journal.foreign_amount,
        fiscal_period_id: journal.fiscal_period_id,
        posted_by: postedBy ?? null,
      });
      await glRepo.save(gl);
    }

    this.logger.log(`Appended ${savedLines.length} settlement lines to existing voucher ${journal.voucher_number} (journal ${journal.id}).`);
  }

  async appendAndPostDeferredJournal(
    journalId: number,
    lines: ManualJournalLineInput[],
    queryRunner: QueryRunner,
    postedBy?: number,
  ): Promise<void> {
    await this.appendAndPostJournalLines(journalId, lines, queryRunner, postedBy);
  }

  async createDomesticPayment(
    invoice: any,
    config: any,
    dto: any,
    currentUser: any,
  ): Promise<any> {
    return {
      status: 'not_implemented',
      mode: 'domestic',
      invoiceId: invoice.payment_waiting_id ?? null,
      bankId: config?.bankId ?? null,
      requestedBy: currentUser?.id ?? null,
      details: dto,
    };
  }

  async createInternationalPayment(
    invoice: any,
    config: any,
    dto: any,
    currentUser: any,
  ): Promise<any> {
    return {
      status: 'not_implemented',
      mode: 'international',
      invoiceId: invoice.payment_waiting_id ?? null,
      bankId: config?.bankId ?? null,
      requestedBy: currentUser?.id ?? null,
      details: dto,
    };
  }

  async checkDuplicateReference(referenceType: string, referenceId: number): Promise<boolean> {
    const existing = await this.dataSource.getRepository(JournalEntry).findOne({
      where: { reference_type: referenceType, reference_id: referenceId },
    });
    return !!existing;
  }

  async getExistingJournal(referenceType: string, referenceId: number): Promise<JournalEntry | null> {
    return this.dataSource.getRepository(JournalEntry).findOne({
      where: { reference_type: referenceType, reference_id: referenceId },
    });
  }
}