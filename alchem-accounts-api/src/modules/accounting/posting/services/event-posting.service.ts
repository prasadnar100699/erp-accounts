import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import { PostingEngineService } from './posting-engine.service';
import { PostingContext } from '../interfaces/posting-context.interface';
import { PostingResult } from '../interfaces/posting-result.interface';

@Injectable()
export class EventPostingService {
  private readonly logger = new Logger(EventPostingService.name);

  constructor(private readonly postingEngine: PostingEngineService) {}

  public async postEvent(eventCode: string, context: PostingContext): Promise<PostingResult> {
    this.logger.log(`Public edge routing initiated for Event: '${eventCode}'`);

    if (!eventCode || eventCode.trim() === '') {
      throw new BadRequestException('Posting operation aborted: A valid accounting event code must be supplied.');
    }
    if (!context || !context.reference_id) {
      throw new BadRequestException('Posting operation aborted: Missing structural transaction payload state elements.');
    }

    return this.postingEngine.post(eventCode.trim(), context);
  }

  public async postPurchaseInvoice(context: PostingContext): Promise<PostingResult> {
    return this.postEvent('PURCHASE_INVOICE', context);
  }

  public async postSalesInvoice(context: PostingContext): Promise<PostingResult> {
    return this.postEvent('SALES_INVOICE', context);
  }

  public async postReceipt(context: PostingContext): Promise<PostingResult> {
    return this.postEvent('BANK_RECEIPT', context);
  }

  public async postPayment(context: PostingContext): Promise<PostingResult> {
    return this.postEvent('SUPPLIER_PAYMENT', context);
  }

  public async postJournal(context: PostingContext): Promise<PostingResult> {
    return this.postEvent('MANUAL_JOURNAL', context);
  }

  public async postContra(context: PostingContext): Promise<PostingResult> {
    return this.postEvent('CONTRA_ENTRY', context);
  }

  public async postCreditNote(context: PostingContext): Promise<PostingResult> {
    return this.postEvent('CREDIT_NOTE', context);
  }

  public async postDebitNote(context: PostingContext): Promise<PostingResult> {
    return this.postEvent('DEBIT_NOTE', context);
  }
}