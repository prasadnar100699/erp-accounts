// src/modules/accounting/cashier/services/cash-employee-expense.service.ts
import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  InternalServerErrorException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CashVoucherRepository } from '../repositories/cash-voucher.repository';
import { ConfirmPaymentDto } from '../dto/confirm-payment.dto';

/**
 * Cashier only records the operational paid status for employee cash expenses.
 * It deliberately does not create cash transactions, payment records, vouchers,
 * journal entries, or accounting/ledger links.
 */
@Injectable()
export class CashEmployeeExpenseService {
  private readonly logger = new Logger(CashEmployeeExpenseService.name);
  private readonly hrmsDb = process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';

  constructor(
    @InjectDataSource('inventory') private readonly hrmsDataSource: DataSource,
    private readonly voucherRepo: CashVoucherRepository,
  ) {}

  async confirm(kindParam: string, recordId: number, _dto: ConfirmPaymentDto, _user: any) {
    const kindLower = String(kindParam || '').toLowerCase();
    if (kindLower !== 'advance' && kindLower !== 'claim') {
      throw new BadRequestException("kind must be 'advance' or 'claim'");
    }
    const kind = kindLower === 'advance' ? 'ADVANCE' : 'CLAIM';

    try {
      const source = await this.voucherRepo.findEmployeeCashSource(kind, recordId);
      if (!source) {
        throw new NotFoundException(
          'Employee expense was not found, is not approved, or is not a cash-only expense.',
        );
      }
      if (source.paymentStatus === 'PAID') {
        throw new ConflictException('This employee expense is already marked as paid.');
      }

      await this.updateHrmsPaymentStatus(kind, recordId);

      return {
        success: true,
        message: 'Employee expense marked as paid. No accounting or ledger entries were created.',
        data: {
          kind: kindLower,
          recordId,
          paymentStatus: 'PAID',
          amount: source.amount,
          referenceNo: source.refNo,
        },
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `employee cash paid-status update failed ${kind}-${recordId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException('Failed to mark employee expense as paid', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  private async updateHrmsPaymentStatus(
    kind: 'ADVANCE' | 'CLAIM',
    recordId: number,
  ): Promise<void> {
    const db = `\`${this.hrmsDb}\``;
    const table = kind === 'ADVANCE' ? 'expense_advance_request' : 'expense_claim';

    try {
      const result: any = await this.hrmsDataSource.query(
        `UPDATE ${db}.${table}
         SET payment_status = 'PAID'
         WHERE id = ?
           AND (payment_status IS NULL OR UPPER(TRIM(payment_status)) <> 'PAID')`,
        [recordId],
      );
      if (result?.affectedRows === 0) {
        throw new ConflictException('This employee expense is already marked as paid.');
      }
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `HRMS payment status update failed for ${kind}-${recordId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new InternalServerErrorException('Could not update the employee expense payment status in HRMS.');
    }
  }
}
