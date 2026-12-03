import { Injectable, BadRequestException, Logger, Inject, forwardRef } from '@nestjs/common';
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

export class UnbalancedJournalException extends BadRequestException {
  constructor(debit: number, credit: number) {
    super(`Unbalanced journal: debit=${debit.toFixed(2)}, credit=${credit.toFixed(2)}`);
  }
}

@Injectable()
export class PostingEngineService {
  private readonly logger = new Logger(PostingEngineService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly eventRepository: AccountingEventRepository,
    private readonly journalBuilderService: JournalBuilderService,
    private readonly postingService: PostingService,
    private readonly purchaseRepository: PurchaseRepository,
    private readonly salesRepository: SalesRepository,
    @Inject(forwardRef(() => ARService))
    private readonly arService: ARService,
  ) {}

  public async post(
    eventCode: string,
    context: PostingContext,
    existingQueryRunner?: QueryRunner,
  ): Promise<PostingResult> {
    this.logger.log(
      `Executing ledger posting pipeline for Event: '${eventCode}', Reference ID: ${context.reference_id}`,
    );

    const eventExists = await this.eventRepository.exists(eventCode);
    this.logger.log(
      `[STEP 1] Event exists = ${eventExists}`,
    );
    if (!eventExists) {
      throw new BadRequestException(
        `Posting aborted: Target Accounting Event '${eventCode}' is missing or inactive.`,
      );
    }

    const existingJournal = await this.validateDuplicate(eventCode, context.reference_id);
    this.logger.log(
      `[STEP 2] Duplicate check completed`,
    );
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
      if (Math.abs(totalDebit - totalCredit) > 0.001) {
        throw new UnbalancedJournalException(totalDebit, totalCredit);
      }

      // 2. Persist Structural Voucher Records
      const persistedJournal = await this.saveJournal(queryRunner, journal);
      this.logger.log(
        `[STEP 3] Journal saved ID = ${persistedJournal.id}`,
      );
      await this.saveJournalLines(queryRunner, persistedJournal.id, lines);
      this.logger.log(
        `[STEP 4] Journal lines saved`,
      );
      this.logger.log(`Ledger entry headers and lines created for ID: ${persistedJournal.id}`);

      // 3. Process Ledger Post Mutations (Writes GL entries)
      await this.postingService.postJournalWithManager(persistedJournal.id, queryRunner.manager);
      this.logger.log(
         `[STEP 5] Starting GL Posting`,
      );
      this.logger.log(`General Ledger records successfully posted for Journal ID: ${persistedJournal.id}`);

      // 4. Post-Posting Database Synchronizations
      await this.afterPosting(eventCode, context, persistedJournal.id, queryRunner);
      this.logger.log(`Post-posting lifecycle hook execution complete.`);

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

      if (!isExternalTransaction) {
        await queryRunner.rollbackTransaction();
      }
      throw error;
    } finally {
      if (!isExternalTransaction) {
        await queryRunner.release();
      }
    }
  }

  /**
   * Lifecycle Extension Point.
   * Modifies source operational contexts natively inside the shared transactional pipeline.
   *
   * IMPORTANT: This method must stay a thin dispatcher. All AR business logic
   * (debtor updates, invoice state, ledger, sales sync, STI, audit) lives in
   * ARService.completeCustomerPaymentWorkflow() — do not duplicate it here.
   */
  private async afterPosting(
    eventCode: string,
    context: PostingContext,
    journalEntryId: number,
    queryRunner: QueryRunner,
  ): Promise<void> {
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
        await this.arService.initializeInvoice(context, journalEntryId, queryRunner);
        await this.salesRepository.markPosted(
          Number(context.reference_id),
          journalEntryId,
        );
        this.logger.log(`Marked sales_head ${context.reference_id} as posted (sales DB).`);
        break;

      // CUSTOMER_PAYMENT is the event code used by receipt creation (CASH,
      // immediate post) AND receipt confirmation (all other modes). Both
      // paths must run the full AR workflow, not just markReceiptPosted.
      case 'CUSTOMER_PAYMENT':
      case 'BANK_RECEIPT':
      case 'CASH_RECEIPT':
        await this.arService.completeCustomerPaymentWorkflow(
          context,
          journalEntryId,
          queryRunner,
        );
        this.logger.log(
          `✅ AR Customer Payment workflow completed for receipt ${context.reference_id}. ` +
          `Journal Entry ID: ${journalEntryId} | Mode: ${context.payment_mode}`,
        );
        break;

      case 'SUPPLIER_PAYMENT':
      case 'CUSTOMER_REFUND':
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

    /**
   * Batch posting entry point: aggregate totals hit the fixed ledgers as
   * ONE line each; employeeLines each get their own EMPLOYEE_LEDGER line.
   * Account resolution is 100% mapping/COA driven — see buildBatchDraftJournal.
   */
  public async postBatch(
    eventCode: string,
    aggregateContext: PostingContext,
    employeeLines: Array<{ employeeKey: number; amount: number; description: string }>,
    afterPostingHook?: (journalEntryId: number, queryRunner: QueryRunner) => Promise<void>,
  ): Promise<PostingResult> {
    this.logger.log(`Executing BATCH ledger posting pipeline for Event: '${eventCode}'`);

    const eventExists = await this.eventRepository.exists(eventCode);
    if (!eventExists) {
      throw new BadRequestException(
        `Posting aborted: Target Accounting Event '${eventCode}' is missing or inactive.`,
      );
    }

    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      const { journal, lines, totalDebit, totalCredit } =
        await this.journalBuilderService.buildBatchDraftJournal(
          eventCode,
          aggregateContext,
          employeeLines,
          queryRunner,
        );
      this.logger.log(`Batch journal drafted. Total Debits: ${totalDebit}, Total Credits: ${totalCredit}`);
      if (Math.abs(totalDebit - totalCredit) > 0.001) {
        throw new UnbalancedJournalException(totalDebit, totalCredit);
      }

      const persistedJournal = await this.saveJournal(queryRunner, journal);
      await this.saveJournalLines(queryRunner, persistedJournal.id, lines);

      await this.postingService.postJournalWithManager(persistedJournal.id, queryRunner.manager);

      if (afterPostingHook) {
        await afterPostingHook(persistedJournal.id, queryRunner);
      }

      await queryRunner.commitTransaction();
      this.logger.log(`Batch committed. Voucher '${persistedJournal.voucher_number}'`);

      return {
        status: 'SUCCESS',
        journalEntryId: persistedJournal.id,
        voucherNumber: persistedJournal.voucher_number,
        message: 'Batch transaction balanced and posted to the general ledger.',
      };
    } catch (error) {
      this.logger.error(`Batch posting engine failed: ${error.message}`, error.stack);
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }

  /**
   * Preview what postBatch would post. Missing employee ledgers may be
   * provisioned during resolution, so keep this out of a long-lived transaction.
   */
  public async previewBatch(
    eventCode: string,
    aggregateContext: PostingContext,
    employeeLines: Array<{ employeeKey: number; amount: number; description: string }>,
  ) {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    try {
      return await this.journalBuilderService.buildBatchPreviewLines(
        eventCode,
        aggregateContext,
        employeeLines,
        queryRunner,
      );
    } finally {
      await queryRunner.release();
    }
  }
}