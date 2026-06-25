import { Injectable, BadRequestException, Logger, InternalServerErrorException } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { AccountingEventRepository } from '../repositories/accounting-event.repository';
import { JournalBuilderService } from './journal-builder.service';
import { PostingService } from '../../voucher/services/posting.service';
import { JournalEntry } from '../../entities/journal-entry.entity';
import { JournalLine } from '../../entities/journal-line.entity';
import { PostingContext } from '../interfaces/posting-context.interface';
import { PostingResult } from '../interfaces/posting-result.interface';

@Injectable()
export class PostingEngineService {
  private readonly logger = new Logger(PostingEngineService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly eventRepository: AccountingEventRepository,
    private readonly journalBuilderService: JournalBuilderService,
    private readonly postingService: PostingService,
  ) {}

  /**
   * Refactored Lifecycle Pipeline Engine.
   * Load Event -> Build Draft -> Validate -> Save Header -> Save Lines -> Post Journal -> Hook Execution -> Commit
   */
  public async post(eventCode: string, context: PostingContext): Promise<PostingResult> {
    this.logger.log(`Executing ledger posting pipeline for Event: '${eventCode}', Reference ID: ${context.reference_id}`);

    const eventExists = await this.eventRepository.exists(eventCode);
    if (!eventExists) {
      throw new BadRequestException(`Posting aborted: Target Accounting Event '${eventCode}' is missing or inactive.`);
    }

    const existingJournal = await this.validateDuplicate(eventCode, context.reference_id);
    if (existingJournal) {
      this.logger.warn(`Duplicate operation intercepted. Event '${eventCode}' and Reference ID ${context.reference_id} already contains Journal Entry ID: ${existingJournal.id}.`);
      return {
        status: 'SUCCESS',
        journalEntryId: existingJournal.id,
        voucherNumber: existingJournal.voucher_number,
        message: 'Idempotent request bypassed. Returned pre-existing transaction metrics safely.',
      };
    }

    const queryRunner: QueryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 1. Build Draft Entities & Totals
      const { journal, lines, totalDebit, totalCredit } = await this.journalBuilderService.buildDraftJournal(eventCode, context);
      this.logger.log(`Parent account found and drafted. Total Debits: ${totalDebit}, Total Credits: ${totalCredit}`);

      // 2. Persist Structural Voucher Records
      const persistedJournal = await this.saveJournal(queryRunner, journal);
      await this.saveJournalLines(queryRunner, persistedJournal.id, lines);
      this.logger.log(`Ledger entry headers and lines created for ID: ${persistedJournal.id}`);

      // 3. Process Ledger Post Mutations (Writes GL entries)
      await this.postingService.postJournal(persistedJournal.id);
      this.logger.log(`General Ledger records successfully posted for Journal ID: ${persistedJournal.id}`);

      // 4. Refactored Integration Extension point: Post-Posting Database Synchronizations
      await this.afterPosting(eventCode, context, persistedJournal.id, queryRunner);
      this.logger.log(`Post-posting lifecycle hook execution complete.`);

      await queryRunner.commitTransaction();
      this.logger.log(`Finished successfully: Committed transactions for Voucher '${persistedJournal.voucher_number}'`);

      return {
        status: 'SUCCESS',
        journalEntryId: persistedJournal.id,
        voucherNumber: persistedJournal.voucher_number,
        message: 'Transaction balanced and safely broadcast to the general ledger records.',
      };

    } catch (error) {
      this.logger.error(`Posting engine failed to commit ledger modifications. Rolling back structural pipeline adjustments. Reason: ${error.message}`, error.stack);
      await queryRunner.rollbackTransaction();
      
      return {
        status: 'FAILED',
        errors: [error.message || 'Internal ledger orchestration engine fault.'],
      };
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Refactored Lifecycle Extension Point.
   * Modifies source operational contexts natively inside the shared transactional pipeline.
   */
  private async afterPosting(
    eventCode: string,
    context: PostingContext,
    journalEntryId: number,
    queryRunner: QueryRunner,
  ): Promise<void> {
    const timestamp = new Date();
    this.logger.debug(`Executing database tracking post-hooks for Event [${eventCode}], Reference: ${context.reference_id}`);

    switch (eventCode.toUpperCase().trim()) {
      case 'PURCHASE_INVOICE':
        // Update operational Procurement database metadata fields via active query execution managers
        await queryRunner.manager.query(
          `UPDATE purchase_invoice 
           SET accounting_posted = 1, journal_entry_id = ?, accounting_posted_at = ? 
           WHERE id = ?`,
          [journalEntryId, timestamp, context.reference_id],
        );
        this.logger.log(`Debtor account updated: Finalized purchase invoice ${context.reference_id} tracking fields.`);
        break;

      case 'SALES_INVOICE':
        // Update operational Order Management billing contexts
        await queryRunner.manager.query(
          `UPDATE sales_invoice 
           SET accounting_posted = 1, journal_entry_id = ?, accounting_posted_at = ? 
           WHERE id = ?`,
          [journalEntryId, timestamp, context.reference_id],
        );
        this.logger.log(`Debtor account updated: Finalized sales invoice ${context.reference_id} tracking fields.`);
        break;

      case 'SUPPLIER_PAYMENT':
      case 'CUSTOMER_REFUND':
        await queryRunner.manager.query(
          `UPDATE payment_voucher 
           SET posted = 1, voucher_id = ?, posted_at = ? 
           WHERE id = ?`,
          [journalEntryId, timestamp, context.reference_id],
        );
        this.logger.log(`Debtor account updated: Finalized payment mapping flags for tracking entry ID ${context.reference_id}.`);
        break;

      case 'BANK_RECEIPT':
      case 'CASH_RECEIPT':
        await queryRunner.manager.query(
          `UPDATE receipt_voucher 
           SET posted = 1, voucher_id = ?, posted_at = ? 
           WHERE id = ?`,
          [journalEntryId, timestamp, context.reference_id],
        );
        this.logger.log(`Debtor account updated: Finalized receipt tracking tags for reference target ID ${context.reference_id}.`);
        break;

      default:
        this.logger.debug(`No specialized data syncing script linked to tracking signature: ${eventCode}. Passing hook process.`);
        break;
    }
  }

  public async validateDuplicate(referenceType: string, referenceId: number): Promise<JournalEntry | null> {
    return this.dataSource.getRepository(JournalEntry).findOne({
      where: {
        reference_type: referenceType,
        reference_id: referenceId,
      },
    });
  }

  public async saveJournal(queryRunner: QueryRunner, journal: JournalEntry): Promise<JournalEntry> {
    return queryRunner.manager.save(JournalEntry, journal);
  }

  public async saveJournalLines(queryRunner: QueryRunner, journalId: number, lines: JournalLine[]): Promise<JournalLine[]> {
    const updatedLines = lines.map((line) => {
      line.journal_id = journalId;
      return line;
    });
    return queryRunner.manager.save(JournalLine, updatedLines);
  }
}