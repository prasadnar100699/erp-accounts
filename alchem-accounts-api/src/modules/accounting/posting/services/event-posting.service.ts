// src/modules/accounting/posting/services/event-posting.service.ts
import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { QueryRunner } from 'typeorm';
import { PostingEngineService } from './posting-engine.service';
import { PostingContext } from '../interfaces/posting-context.interface';
import { PostingResult } from '../interfaces/posting-result.interface';

@Injectable()
export class EventPostingService {
  private readonly logger = new Logger(EventPostingService.name);

  constructor(private readonly postingEngine: PostingEngineService) {}

  // ← MUST add this parameter to all methods
  public async postEvent(
    eventCode: string,
    context: PostingContext,
    queryRunner?: QueryRunner,  // ← ADD THIS
  ): Promise<PostingResult> {
    this.logger.log(`Public edge routing initiated for Event: '${eventCode}'`);

    if (!eventCode || eventCode.trim() === '') {
      throw new BadRequestException('Posting operation aborted: A valid accounting event code must be supplied.');
    }
    if (!context || !context.reference_id) {
      throw new BadRequestException('Posting operation aborted: Missing structural transaction payload state elements.');
    }

    return this.postingEngine.post(eventCode.trim(), context, queryRunner);  // ← PASS IT
  }

  public async postCustomerPayment(
    context: PostingContext,
    queryRunner?: QueryRunner,  // ← ADD THIS
  ): Promise<PostingResult> {
    return this.postEvent('CUSTOMER_PAYMENT', context, queryRunner);  // ← PASS IT
  }

  public async postPurchaseInvoice(
    context: PostingContext,
    queryRunner?: QueryRunner,
  ): Promise<PostingResult> {
    return this.postEvent('PURCHASE_INVOICE', context, queryRunner);
  }

  public async postSalesInvoice(
    context: PostingContext,
    queryRunner?: QueryRunner,
  ): Promise<PostingResult> {
    return this.postEvent('SALES_INVOICE', context, queryRunner);
  }

  public async postReceipt(
    context: PostingContext,
    queryRunner?: QueryRunner,
  ): Promise<PostingResult> {
    return this.postEvent('BANK_RECEIPT', context, queryRunner);
  }

  public async postPayment(
    context: PostingContext,
    queryRunner?: QueryRunner,
  ): Promise<PostingResult> {
    return this.postEvent('SUPPLIER_PAYMENT', context, queryRunner);
  }

  public async postJournal(
    context: PostingContext,
    queryRunner?: QueryRunner,
  ): Promise<PostingResult> {
    return this.postEvent('MANUAL_JOURNAL', context, queryRunner);
  }

  public async postContra(
    context: PostingContext,
    queryRunner?: QueryRunner,
  ): Promise<PostingResult> {
    return this.postEvent('CONTRA_ENTRY', context, queryRunner);
  }

  public async postCreditNote(
    context: PostingContext,
    queryRunner?: QueryRunner,
  ): Promise<PostingResult> {
    return this.postEvent('CREDIT_NOTE', context, queryRunner);
  }

  public async postDebitNote(
    context: PostingContext,
    queryRunner?: QueryRunner,
  ): Promise<PostingResult> {
    return this.postEvent('DEBIT_NOTE', context, queryRunner);
  }

  public async postCustomerReceipt(
    context: PostingContext,
    queryRunner?: QueryRunner,  // ← ADD THIS
  ): Promise<PostingResult> {
    return this.postEvent(
      context.payment_mode === 'CASH' ? 'CASH_RECEIPT' : 'BANK_RECEIPT',
      context,
      queryRunner,  // ← PASS IT
    );
  }

  public async postCashSalesInvoice(
    context: PostingContext,
    queryRunner?: QueryRunner,
  ): Promise<PostingResult> {
    return this.postEvent('CASH_SALES_INVOICE', context, queryRunner);
  }

    public async postBatchAccrual(
    eventCode: string,
    aggregateContext: PostingContext,
    employeeLines: Array<{ employeeKey: number; amount: number; description: string }>,
    afterPostingHook?: (journalEntryId: number, queryRunner: QueryRunner) => Promise<void>,
  ): Promise<PostingResult> {
    if (!eventCode || eventCode.trim() === '') {
      throw new BadRequestException('Posting operation aborted: A valid accounting event code must be supplied.');
    }
    if (!employeeLines || employeeLines.length === 0) {
      throw new BadRequestException('Batch posting aborted: no employee lines supplied.');
    }
    return this.postingEngine.postBatch(eventCode.trim(), aggregateContext, employeeLines, afterPostingHook);
  }

  public async previewBatchAccrual(
    eventCode: string,
    aggregateContext: PostingContext,
    employeeLines: Array<{ employeeKey: number; amount: number; description: string }>,
  ) {
    if (!eventCode || eventCode.trim() === '') {
      throw new BadRequestException('Preview aborted: A valid accounting event code must be supplied.');
    }
    return this.postingEngine.previewBatch(eventCode.trim(), aggregateContext, employeeLines);
  }
}