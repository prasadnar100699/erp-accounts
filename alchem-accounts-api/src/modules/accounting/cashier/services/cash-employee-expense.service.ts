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
 * Confirms an approved cash-only employee expense and writes the operational
 * cash-book transaction consumed by the Daily Cash Report. This flow does not
 * create a second GL journal: any separately posted employee payment journal
 * is linked only when it actually credits the configured Cash-in-Hand ledger.
 */
@Injectable()
export class CashEmployeeExpenseService {
  private readonly logger = new Logger(CashEmployeeExpenseService.name);
  private readonly hrmsDb = process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';

  constructor(
    @InjectDataSource('inventory') private readonly hrmsDataSource: DataSource,
    @InjectDataSource() private readonly accountsDataSource: DataSource,
    private readonly voucherRepo: CashVoucherRepository,
  ) {}

  async confirm(kindParam: string, recordId: number, dto: ConfirmPaymentDto, _user: any) {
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
      const sourceType = kind === 'ADVANCE' ? 'EMPLOYEE_ADVANCE' : 'EMPLOYEE_CLAIM';
      const existingRows = await this.accountsDataSource.query(
        `SELECT id FROM cash_transactions
         WHERE company_key = ? AND source_type = ? AND source_id = ?
           AND direction = 'OUT' AND UPPER(COALESCE(status, '')) <> 'CANCELLED'
         ORDER BY id DESC LIMIT 1`,
        [source.companyKey, sourceType, recordId],
      );
      let cashTransactionId = existingRows?.[0]?.id != null
        ? Number(existingRows[0].id) : null;

      if (!cashTransactionId) {
        const cashLedgerRows = await this.accountsDataSource.query(
          `SELECT id FROM chart_of_accounts
           WHERE is_active = 1 AND allow_posting = 1 AND is_group = 0
             AND LOWER(name) LIKE '%cash%'
           ORDER BY
             CASE WHEN LOWER(REPLACE(REPLACE(name, '-', ' '), '_', ' ')) LIKE '%cash in hand%' THEN 0
                  WHEN is_default_control = 1 THEN 1 ELSE 2 END,
             is_default_control DESC, id ASC
           LIMIT 1`,
        );
        const cashLedgerId = cashLedgerRows?.[0]?.id != null
          ? Number(cashLedgerRows[0].id) : null;
        if (!cashLedgerId) {
          throw new BadRequestException('A posting Cash-in-Hand ledger is not configured.');
        }

        // Link an existing employee payment journal only if it has a real
        // credit to Cash-in-Hand for the exact paid amount. Never link a
        // reversed/incorrect-direction journal (legacy CP-000018 is an example).
        const paymentRows = await this.accountsDataSource.query(
          `SELECT p.id, p.journal_entry_id, p.voucher_number
           FROM employee_expense_payments p
           WHERE p.company_key = ? AND p.expense_kind = ? AND p.record_id = ?
             AND UPPER(TRIM(p.payment_status)) = 'PAID' AND p.is_posted = 1
           ORDER BY p.id DESC LIMIT 1`,
          [source.companyKey, kind, recordId],
        );
        let journalEntryId: number | null = null;
        let paymentVoucherNumber: string | null = null;
        if (paymentRows?.[0]?.journal_entry_id != null) {
          const candidate = Number(paymentRows[0].journal_entry_id);
          const [journal] = await this.accountsDataSource.query(
            `SELECT je.id, je.date, je.voucher_number
             FROM journal_entries je
             JOIN journal_lines jl ON jl.journal_id = je.id
             WHERE je.id = ? AND je.is_posted = 1
             GROUP BY je.id, je.date, je.voucher_number
             HAVING ABS(SUM(CASE WHEN jl.account_id = ? THEN jl.credit ELSE 0 END) - ?) < 0.01
                AND ABS(SUM(jl.debit) - SUM(jl.credit)) < 0.01`,
            [candidate, cashLedgerId, source.amount],
          );
          if (journal?.id != null) {
            journalEntryId = Number(journal.id);
            paymentVoucherNumber = journal.voucher_number ?? null;
          }
        }

        const qr = this.accountsDataSource.createQueryRunner();
        await qr.connect();
        await qr.startTransaction();
        try {
          // Recheck inside the transaction to make retries idempotent.
          const [existing] = await qr.manager.query(
            `SELECT id FROM cash_transactions
             WHERE company_key = ? AND source_type = ? AND source_id = ?
               AND direction = 'OUT' AND UPPER(COALESCE(status, '')) <> 'CANCELLED'
             ORDER BY id DESC LIMIT 1 FOR UPDATE`,
            [source.companyKey, sourceType, recordId],
          );
          if (existing?.id != null) {
            cashTransactionId = Number(existing.id);
          } else {
            const result = await qr.manager.query(
              `INSERT INTO cash_transactions
               (source_type, direction, source_id, source_ref, company_key,
                amount, currency_code, local_currency, local_amount, payment_date,
                narration, receiver_name, paid_by, status, journal_entry_id,
                voucher_number, ledger_account_id, clearance_status)
               VALUES (?, 'OUT', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CASH_PAID',
                       ?, ?, ?, 'NOT_REQUIRED')`,
              [
                sourceType, recordId, source.refNo || null, source.companyKey,
                source.amount, source.currency, source.currency, source.amount,
                `${dto.paymentDate} 12:00:00`,
                dto.narration || dto.remarks || source.purpose || `Employee ${kindLower} payment`,
                dto.receiverName, Number(_user?.id ?? _user?.userId ?? 0) || null,
                journalEntryId, paymentVoucherNumber, cashLedgerId,
              ],
            );
            cashTransactionId = Number(result.insertId);
          }
          await qr.commitTransaction();
        } catch (error) {
          await qr.rollbackTransaction();
          throw error;
        } finally {
          await qr.release();
        }
      }

      // Keep HRMS as the operational source status, but only after the
      // Accounts cash-book row has been committed.
      if (source.paymentStatus !== 'PAID') {
        await this.updateHrmsPaymentStatus(kind, recordId);
      }

      return {
        success: true,
        message: source.paymentStatus === 'PAID'
          ? 'Existing paid employee expense reconciled with the cash book.'
          : 'Employee expense marked as paid and added to the cash book.',
        data: {
          kind: kindLower,
          recordId,
          paymentStatus: 'PAID',
          amount: source.amount,
          referenceNo: source.refNo,
          cashTransactionId,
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
