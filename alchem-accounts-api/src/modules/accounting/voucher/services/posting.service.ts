// src/modules/accounting/voucher/services/posting.service.ts
import { Injectable, BadRequestException, NotFoundException, Logger  } from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';

import { JournalEntry } from '../../entities/journal-entry.entity';
import { JournalLine } from '../../entities/journal-line.entity';
import { ChartOfAccount } from '../../entities/coa.entity';
import { GeneralLedgerEntry } from '../../entities/general-ledger-entry.entity';

interface PostJournalResult {
  status: string;
  journal_id: number;
  gl_count: number;
  posted_at: string | null;
  reference: string;
}

@Injectable()
export class PostingService {
  private readonly logger = new Logger(PostingService.name);
  constructor(private readonly dataSource: DataSource) {}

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

    this.logger.log(
      `Posting Journal ${journal.id}`,
    );

    const lines = await lineRepo.find({ where: { journal_id: journal.id } });
    if (!lines || lines.length === 0) {
      throw new BadRequestException(`Journal ${journalId} has no lines`);
    }

    this.logger.log(
      `Loaded ${lines.length} journal lines`,
    );

    let totalDebit = 0;
    let totalCredit = 0;

    for (const line of lines) {
      totalDebit += Number(line.debit || 0);
      totalCredit += Number(line.credit || 0);

      const acc = await coaRepo.findOne({ where: { id: line.account_id } });
      if (!acc) {
        throw new BadRequestException(`Account ID ${line.account_id} not found in journal line ${line.id}`);
      }
      if (!acc.allow_posting) {
        throw new BadRequestException(
          `Cannot post to non-postable account ${acc.code} (${acc.name}) in journal ${journalId}`,
        );
      }
    }
    
    const diff = Math.abs(totalDebit - totalCredit);

    if (
        !['PURCHASE_INVOICE', 'SALES_INVOICE'].includes(
            String(journal.reference_type).toUpperCase(),
        ) &&
        diff > 0.01
    ) {
        throw new BadRequestException(
            `Unbalanced journal ${journalId}. Debit=${totalDebit} Credit=${totalCredit}`,
        );
    }

    this.logger.log(
        `Journal ${journalId} validated. Dr=${totalDebit} Cr=${totalCredit}`,
    );

    let glCount = 0;
    const postingDate = new Date();

    for (const line of lines) {
      const debit = Number(line.debit || 0);
      const credit = Number(line.credit || 0);

      if (debit > 0 || credit > 0) {
        // inside the loop that creates the GL row
        const gl = glRepo.create({
          posting_date: postingDate,
          account_id: line.account_id,
          debit,
          credit,
          description: line.line_description || journal.description,
          reference_type: journal.reference_type,
          reference_id: journal.reference_id,
          // Prefer the real voucher number; fall back to the old JRN- style
          reference_number: journal.voucher_number || `JRN-${String(journal.id).padStart(6, '0')}`,
          journal_entry_id: journal.id,
          company_id: journal.company_id,
          branch_id: journal.branch_id,
          currency: journal.currency,
          exchange_rate: journal.exchange_rate,
          fiscal_period_id: journal.fiscal_period_id,
          posted_by: userId,
        });

      this.logger.log(
        `Saving GL

      Account=${line.account_id}

      Debit=${debit}

      Credit=${credit}`,
      );

        await glRepo.save(gl);

        this.logger.log(
          `GL Saved`,
        );
        glCount += 1;
      }
    }

    journal.is_posted = true;
    (journal as any).posted_at = postingDate;
    (journal as any).posted_by = userId || null;

    await journalRepo.save(journal);

    return {
      status: 'posted',
      journal_id: journal.id,
      gl_count: glCount,
      posted_at: postingDate.toISOString(),
      reference: `JRN-${String(journal.id).padStart(6, '0')}`,
    };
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