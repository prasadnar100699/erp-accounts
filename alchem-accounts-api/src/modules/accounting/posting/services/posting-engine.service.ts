import { Injectable, BadRequestException, Logger, InternalServerErrorException, Inject, forwardRef } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import { AccountingEventRepository } from '../repositories/accounting-event.repository';
import { JournalBuilderService } from './journal-builder.service';
import { PostingService } from '../../voucher/services/posting.service';
import { JournalEntry } from '../../entities/journal-entry.entity';
import { JournalLine } from '../../entities/journal-line.entity';
import { PostingContext } from '../interfaces/posting-context.interface';
import { PostingResult } from '../interfaces/posting-result.interface';
import { PurchaseRepository } from '../../sync/repositories/purchase.repository';
import { SalesRepository } from '../../sync/repositories/sales.repository';
import { ARService } from '../../ar/services/ar.service';
@Injectable()
export class PostingEngineService {
  private readonly logger = new Logger(PostingEngineService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly eventRepository: AccountingEventRepository,
    private readonly journalBuilderService: JournalBuilderService,
    private readonly postingService: PostingService,
    private readonly purchaseRepository: PurchaseRepository,  // inventory DB
    private readonly salesRepository: SalesRepository,        // sales DB
    @Inject(forwardRef(() => ARService))
    private readonly arService: ARService,
  ) {}

  /**
   * Refactored Lifecycle Pipeline Engine.
   * Load Event -> Build Draft -> Validate -> Save Header -> Save Lines -> Post Journal -> Hook Execution -> Commit
   */
  public async post(
    eventCode: string,
    context: PostingContext,
    existingQueryRunner?: QueryRunner,  // ← ADD THIS PARAMETER
  ): Promise<PostingResult> {
    this.logger.log(
      `Executing ledger posting pipeline for Event: '${eventCode}', Reference ID: ${context.reference_id}`,
    );

    const eventExists = await this.eventRepository.exists(eventCode);
    if (!eventExists) {
      throw new BadRequestException(
        `Posting aborted: Target Accounting Event '${eventCode}' is missing or inactive.`,
      );
    }

    const existingJournal = await this.validateDuplicate(eventCode, context.reference_id);
    if (existingJournal) {
      this.logger.warn(
        `Duplicate operation intercepted. Event '${eventCode}' and Reference ID ${context.reference_id} already contains Journal Entry ID: ${existingJournal.id}.`,
      );
      return {
        status: 'SUCCESS',
        journalEntryId: existingJournal.id,
        voucherNumber: existingJournal.voucher_number,
        message: 'Idempotent request bypassed. Returned pre-existing transaction metrics safely.',
      };
    }

    // ← KEY: Reuse existing transaction or create new
    const queryRunner: QueryRunner = existingQueryRunner || this.dataSource.createQueryRunner();
    const isExternalTransaction = !!existingQueryRunner;

    if (!isExternalTransaction) {
      await queryRunner.connect();
      await queryRunner.startTransaction();
    }

    try {
      // 1. Build Draft Entities & Totals
      const { journal, lines, totalDebit, totalCredit } =
        await this.journalBuilderService.buildDraftJournal(eventCode, context, queryRunner);
      this.logger.log(`Parent account found and drafted. Total Debits: ${totalDebit}, Total Credits: ${totalCredit}`);

      // 2. Persist Structural Voucher Records
      const persistedJournal = await this.saveJournal(queryRunner, journal);
      await this.saveJournalLines(queryRunner, persistedJournal.id, lines);
      this.logger.log(`Ledger entry headers and lines created for ID: ${persistedJournal.id}`);

      // 3. Process Ledger Post Mutations (Writes GL entries)
      await this.postingService.postJournalWithManager(persistedJournal.id, queryRunner.manager);
      this.logger.log(`General Ledger records successfully posted for Journal ID: ${persistedJournal.id}`);

      // 4. Post-Posting Database Synchronizations
      await this.afterPosting(eventCode, context, persistedJournal.id, queryRunner);
      this.logger.log(`Post-posting lifecycle hook execution complete.`);

      // ← ONLY commit if we started the transaction
      if (!isExternalTransaction) {
        await queryRunner.commitTransaction();
      }
      this.logger.log(`Finished successfully: Committed transactions for Voucher '${persistedJournal.voucher_number}'`);

      return {
        status: 'SUCCESS',
        journalEntryId: persistedJournal.id,
        voucherNumber: persistedJournal.voucher_number,
        message: 'Transaction balanced and safely broadcast to the general ledger records.',
      };
    } catch (error) {
      this.logger.error(
        `Posting engine failed to commit ledger modifications. Reason: ${error.message}`,
        error.stack,
      );

      // ← ONLY rollback if we started the transaction
      if (!isExternalTransaction) {
        await queryRunner.rollbackTransaction();
      }
      throw error;
    } finally {
      // ← ONLY release if we created the queryRunner
      if (!isExternalTransaction) {
        await queryRunner.release();
      }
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
    this.logger.debug(`Executing post-posting sync hooks for Event [${eventCode}], Reference: ${context.reference_id}`);

    switch (eventCode.toUpperCase().trim()) {
      case 'PURCHASE_INVOICE':
        await this.purchaseRepository.markPosted(
          Number(context.reference_id),
          journalEntryId,
        );
        this.logger.log(`Marked commercial_invoice ${context.reference_id} as posted (inventory DB).`);
        break;

      case 'SALES_INVOICE':
        await this.arService.initializeInvoice(
          context,
          journalEntryId,
          queryRunner,
        );
        await this.salesRepository.markPosted(
          Number(context.reference_id),
          journalEntryId,
        );
        this.logger.log(`Marked sales_head ${context.reference_id} as posted (sales DB).`);
        break;

      case 'BANK_RECEIPT':
      case 'CASH_RECEIPT':
        // Mark receipt as posted and synchronized with GL
        await this.arService.markReceiptPosted(
          Number(context.reference_id),
          journalEntryId,
          queryRunner,
        );
        this.logger.log(
          `✅ AR Receipt ${context.reference_id} marked as posted. ` +
          `Journal Entry ID: ${journalEntryId} | Mode: ${context.payment_mode}`
        );
        break;

      case 'SUPPLIER_PAYMENT':
      case 'CUSTOMER_REFUND':
        // TODO: Implement when payment voucher logic is ready
        this.logger.warn(
          `[afterPosting] No verified post-hook implemented yet for event '${eventCode}' (Reference: ${context.reference_id}). Skipping.`,
        );
        break;

      default:
        this.logger.debug(`No specialized sync hook for event: ${eventCode}.`);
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