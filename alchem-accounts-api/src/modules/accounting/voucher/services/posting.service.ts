// src/modules/accounting/voucher/services/posting.service.ts
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { DataSource } from 'typeorm';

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

/**
 * Service for posting journal entries to the general ledger.
 *
 * Responsibilities:
 * - Validate journal balance (Dr = Cr), skipped for SUPPLIER_INVOICE / SALES_INVOICE
 * - Check accounts are postable
 * - Create GeneralLedgerEntry records for each journal line
 * - Mark journal as posted
 *
 * No company_id/company_key validation is performed anywhere in this service —
 * multi-company scoping is a future implementation and is intentionally left
 * unvalidated/unenforced for now.
 */
@Injectable()
export class PostingService {
  constructor(private readonly dataSource: DataSource) {}

  async postJournal(
    journalId: number,
    userId = 0,
    userName = 'system',
  ): Promise<PostJournalResult> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const journalRepo = queryRunner.manager.getRepository(JournalEntry);
      const lineRepo = queryRunner.manager.getRepository(JournalLine);
      const coaRepo = queryRunner.manager.getRepository(ChartOfAccount);
      const glRepo = queryRunner.manager.getRepository(GeneralLedgerEntry);

      const journal = await journalRepo.findOne({ where: { id: journalId } });
      if (!journal) {
        throw new NotFoundException(`Journal ${journalId} not found`);
      }

      if (journal.is_posted) {
        await queryRunner.commitTransaction();
        return {
          status: 'already_posted',
          journal_id: journal.id,
          gl_count: 0,
          posted_at: journal.posted_at ? new Date(journal.posted_at).toISOString() : null,
          reference: `JRN-${String(journal.id).padStart(6, '0')}`,
        };
      }

      const lines = await lineRepo.find({ where: { journal_id: journal.id } });

      if (!lines || lines.length === 0) {
        throw new BadRequestException(`Journal ${journalId} has no lines`);
      }

      // 1. Validate balance (debit must equal credit) + postable accounts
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

      // Skip balance validation for SUPPLIER_INVOICE and SALES_INVOICE journals
      const skipBalanceCheck = ['SUPPLIER_INVOICE', 'SALES_INVOICE'].includes(
        journal.reference_type || '',
      );

      if (!skipBalanceCheck && Math.abs(totalDebit - totalCredit) > 0.01) {
        throw new BadRequestException(
          `Unbalanced journal ${journalId}: Debit ${totalDebit} ≠ Credit ${totalCredit}`,
        );
      }

      // 2. Create GL entries
      let glCount = 0;
      const postingDate = new Date();

      for (const line of lines) {
        const debit = Number(line.debit || 0);
        const credit = Number(line.credit || 0);

        if (debit > 0 || credit > 0) {
          const gl = glRepo.create({
            posting_date: postingDate.toISOString(),
            account_id: line.account_id,
            debit,
            credit,
            description: line.line_description || journal.description,
            reference_type: journal.reference_type || 'MANUAL',
            reference_id: line.id,
            reference_number: `JRN-${String(journal.id).padStart(6, '0')}`,
            journal_entry_id: journal.id,
            posted_by: userId || null,
            fiscal_period_id: journal.fiscal_period_id ?? null,
            // company_id / branch_id / currency / exchange_rate: future
            // implementation, intentionally left unset/default, no validation.
          });

          await glRepo.save(gl);
          glCount += 1;
        }
      }

      // 3. Mark journal as posted
      journal.is_posted = true;
      (journal as any).posted_at = postingDate;
      (journal as any).posted_by = userId || null;

      await journalRepo.save(journal);

      await queryRunner.commitTransaction();

      return {
        status: 'posted',
        journal_id: journal.id,
        gl_count: glCount,
        posted_at: postingDate.toISOString(),
        reference: `JRN-${String(journal.id).padStart(6, '0')}`,
      };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Check if a journal already exists for a given reference.
   */
  async checkDuplicateReference(referenceType: string, referenceId: number): Promise<boolean> {
    const existing = await this.dataSource.getRepository(JournalEntry).findOne({
      where: { reference_type: referenceType, reference_id: referenceId },
    });
    return !!existing;
  }

  /**
   * Get the existing journal for a reference, if any.
   */
  async getExistingJournal(
    referenceType: string,
    referenceId: number,
  ): Promise<JournalEntry | null> {
    return this.dataSource.getRepository(JournalEntry).findOne({
      where: { reference_type: referenceType, reference_id: referenceId },
    });
  }
}