// src/modules/accounting/cashier/services/cash-employee-expense.service.ts
import {
  BadRequestException, ConflictException, HttpException, HttpStatus,
  Injectable, Logger, NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CashVoucherRepository } from '../repositories/cash-voucher.repository';
import { CashTransactionRepository } from '../repositories/cash-transaction.repository';
import { CashierService } from './cashier.service';
import { ConfirmPaymentDto } from '../dto/confirm-payment.dto';

@Injectable()
export class CashEmployeeExpenseService {
  private readonly logger = new Logger(CashEmployeeExpenseService.name);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource, // Accounts DB
    private readonly voucherRepo: CashVoucherRepository,
    private readonly cashTxRepo: CashTransactionRepository,
    private readonly cashierService: CashierService,
  ) {}

  async confirm(kindParam: string, recordId: number, dto: ConfirmPaymentDto, user: any) {
    const kindLower = String(kindParam || '').toLowerCase();
    if (kindLower !== 'advance' && kindLower !== 'claim') {
      throw new BadRequestException("kind must be 'advance' or 'claim'");
    }
    const kind = kindLower === 'advance' ? 'ADVANCE' : 'CLAIM';
    const sourceType = kind === 'ADVANCE' ? 'EMPLOYEE_ADVANCE' : 'EMPLOYEE_CLAIM';

    try {
      const actor = await this.cashierService.resolveActor(user);

      const src = await this.voucherRepo.findEmployeeCashSource(kind, recordId);
      if (!src) {
        throw new NotFoundException('Employee expense not found, not approved, or not a cash expense.');
      }
      if (src.currency !== 'BIF') {
        throw new BadRequestException(`Only BIF cash payments are supported (record is ${src.currency}).`);
      }
      if (src.amount <= 0) throw new BadRequestException('Approved amount must be greater than zero.');

      const narration = dto.narration?.trim() || dto.remarks?.trim() ||
        `Cash paid - ${kind === 'ADVANCE' ? 'Employee advance' : 'Expense claim'} ${src.refNo}`;

      const qr = this.dataSource.createQueryRunner();
      await qr.connect();
      await qr.startTransaction();
      try {
        const dup = await qr.query(
          `SELECT id FROM cash_transactions
           WHERE source_type = ? AND source_id = ? AND status <> 'CANCELLED' LIMIT 1`,
          [sourceType, recordId],
        );
        if (dup?.[0]) throw new ConflictException('Cash already paid for this expense.');

        const cashTxId = await this.cashTxRepo.insert(
          {
            source_type: sourceType,
            direction: 'OUT',
            source_id: recordId,
            source_ref: src.refNo,
            company_key: src.companyKey,
            payment_date: dto.paymentDate,
            amount: src.amount,
            currency_code: 'BIF',
            local_currency: 'BIF',
            exchange_rate: 1,
            local_amount: src.amount,
            narration,
            receiver_name: dto.receiverName.trim(),
            paid_by: actor.id,
          },
          qr,
        );
        await qr.commitTransaction();

        return {
          success: true,
          message: 'Cash payment recorded.',
          data: { kind: kindLower, recordId, cashTransactionId: cashTxId, amount: src.amount },
        };
      } catch (e) {
        await qr.rollbackTransaction();
        throw e;
      } finally {
        await qr.release();
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `employee cash confirm failed ${kind}-${recordId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException('Failed to record cash payment', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }
}