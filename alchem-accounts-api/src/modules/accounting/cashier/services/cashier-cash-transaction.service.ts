
import { Injectable, Logger, BadRequestException } from '@nestjs/common';
import { EntityManager, QueryRunner } from 'typeorm';

import { CashTransactionRepository } from '../repositories/cash-transaction.repository';
import { ReceiptModeRow } from './payment-mode-rules.service';

export interface CashTransactionPayload {
  source_type: string;
  direction: 'IN' | 'OUT';
  source_id: number;
  source_ref?: string | null;
  company_key?: number | null;
  payment_date: string;
  amount: number;
  currency_code?: string | null;
  local_currency?: string | null;
  exchange_rate?: number | null;
  local_amount?: number | null;
  narration?: string | null;
  receiver_name?: string | null;
  paid_by: number;
  status?: string;
  ledger_account_id?: number | null;
  payment_mode_id: number;
  reference_no?: string | null;
  instrument_date?: string | null;
  clearance_status?:
    | 'NOT_REQUIRED'
    | 'PENDING'
    | 'CLEARED'
    | 'REJECTED';
  purchase_expense_payment_id?: number | null;
  sti_expense_details_id?: number | null;
}

@Injectable()
export class CashierCashTransactionService {
  private readonly logger = new Logger(
    CashierCashTransactionService.name,
  );

  constructor(
    private readonly cashTransactionRepository: CashTransactionRepository,
  ) {}

  /**
   * Posts a transaction to cash_transactions only when
   * the selected payment mode category is CASH.
   *
   * IN  = Cash received
   * OUT = Cash paid / expense
   *
   * Pass the same QueryRunner or EntityManager used by the
   * original transaction to keep both operations atomic.
   *
   * Returns:
   * - Cash transaction ID when inserted.
   * - null when the payment mode is not CASH.
   * - null when a transaction for this source already exists.
   */
  async postIfCash(
    mode: ReceiptModeRow,
    payload: CashTransactionPayload,
    runner?: QueryRunner | EntityManager,
  ): Promise<number | null> {
    // Only CASH payment mode should create a cash transaction.
    if (mode.category !== 'CASH') {
      this.logger.debug(
        `Cash transaction skipped. Payment mode category: ${mode.category}`,
      );

      return null;
    }

    // Validate source details.
    if (
      !payload.source_type ||
      !Number.isInteger(payload.source_id) ||
      payload.source_id <= 0
    ) {
      throw new BadRequestException(
        'Valid cash transaction source type and source ID are required.',
      );
    }

    // Validate payment mode.
    if (
      !Number.isInteger(payload.payment_mode_id) ||
      payload.payment_mode_id <= 0 ||
      payload.payment_mode_id !== mode.id
    ) {
      throw new BadRequestException(
        'Payment mode ID does not match the selected payment mode.',
      );
    }

    // Validate transaction direction.
    if (
      payload.direction !== 'IN' &&
      payload.direction !== 'OUT'
    ) {
      throw new BadRequestException(
        'Invalid cash transaction direction. Allowed values: IN or OUT.',
      );
    }

    // Validate amount.
    const amount = Number(payload.amount);

    if (!Number.isFinite(amount) || amount <= 0) {
      throw new BadRequestException(
        'Cash transaction amount must be greater than zero.',
      );
    }

    // Validate payment date.
    if (
      !payload.payment_date ||
      Number.isNaN(Date.parse(payload.payment_date))
    ) {
      throw new BadRequestException(
        'Valid cash transaction payment date is required.',
      );
    }

    // Validate user.
    if (
      !Number.isInteger(payload.paid_by) ||
      payload.paid_by <= 0
    ) {
      throw new BadRequestException(
        'Valid user ID is required to post a cash transaction.',
      );
    }

    // Use the same transaction manager whenever provided.
    const manager: EntityManager | undefined = runner
      ? 'manager' in runner
        ? runner.manager
        : runner
      : undefined;

    // Check whether this source has already been posted.
    const existing = manager
      ? await manager.query(
          `
          SELECT id
          FROM cash_transactions
          WHERE source_type = ?
            AND source_id = ?
          LIMIT 1
          `,
          [payload.source_type, payload.source_id],
        )
      : await this.cashTransactionRepository.exists(
          payload.source_type,
          payload.source_id,
        );

    if (
      Array.isArray(existing)
        ? existing.length > 0
        : Boolean(existing)
    ) {
      this.logger.warn(
        `Cash transaction already exists for source: ${payload.source_type} / ${payload.source_id}`,
      );

      return null;
    }

    // Insert using the existing repository method.
    // Do not duplicate the INSERT SQL here.
    const transactionId =
      await this.cashTransactionRepository.insert(
        {
          ...payload,
          amount,
          status: payload.status ?? 'CASH_PAID',
        },
        runner,
      );

    this.logger.log(
      `Cash transaction created successfully. ID: ${transactionId}, Source: ${payload.source_type}, Direction: ${payload.direction}, Amount: ${amount}`,
    );

    return transactionId;
  }
}
