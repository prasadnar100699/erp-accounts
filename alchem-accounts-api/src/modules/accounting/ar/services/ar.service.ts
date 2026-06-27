import { Injectable, Logger } from '@nestjs/common';
import { QueryRunner } from 'typeorm';

import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { ARInvoiceStateRepository } from '../repositories/ar-invoice-state.repository';
import { ARDebtorAccountRepository } from '../repositories/ar-debtor-account.repository';

@Injectable()
export class ARService {
  private readonly logger = new Logger(ARService.name);

  constructor(
    private readonly invoiceStateRepository: ARInvoiceStateRepository,
    private readonly debtorRepository: ARDebtorAccountRepository,
  ) {}

  /**
   * Phase-1
   *
   * Invoked immediately after a Sales Invoice has been
   * successfully posted to the General Ledger.
   *
   * Responsible for initializing the AR subsystem.
   */
  async initializeInvoice(
    context: PostingContext,
    journalEntryId: number,
    queryRunner: QueryRunner,
  ): Promise<void> {
    this.logger.log(
      `Initializing Accounts Receivable for Invoice ${context.reference_no}`,
    );

    await this.createInvoiceState(
      context,
      journalEntryId,
      queryRunner,
    );

    await this.updateDebtorAccount(
      context,
      queryRunner,
    );

    this.logger.log(
      `Accounts Receivable initialized successfully for Invoice ${context.reference_no}`,
    );
  }

  /**
   * Creates ar_invoice_state
   */
  private async createInvoiceState(
    context: PostingContext,
    journalEntryId: number,
    queryRunner: QueryRunner,
  ): Promise<void> {

    await this.invoiceStateRepository.createInvoiceState(
      context,
      journalEntryId,
      queryRunner,
    );
  }

  /**
   * Creates / Updates ar_debtor_account
   */
  private async updateDebtorAccount(
    context: PostingContext,
    queryRunner: QueryRunner,
  ): Promise<void> {

    await this.debtorRepository.updateDebtorAccount(
      context,
      queryRunner,
    );
  }
}