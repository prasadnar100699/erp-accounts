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
import { CashTransactionRepository } from '../repositories/cash-transaction.repository';
import { CashierService } from './cashier.service';
import { ConfirmPaymentDto } from '../dto/confirm-payment.dto';
import { VoucherService } from '../../voucher/services/voucher.service';
import { PostingService } from '../../voucher/services/posting.service';

@Injectable()
export class CashEmployeeExpenseService {
  private readonly logger = new Logger(CashEmployeeExpenseService.name);
  private readonly hrmsDb = process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource, // Accounts DB
    @InjectDataSource('inventory') private readonly hrmsDataSource: DataSource,
    private readonly voucherRepo: CashVoucherRepository,
    private readonly cashTxRepo: CashTransactionRepository,
    private readonly cashierService: CashierService,
    private readonly voucherService: VoucherService,
    private readonly postingService: PostingService,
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
        throw new NotFoundException(
          'Employee expense not found, not approved, not a cash expense, or its expense journal voucher has not been booked yet.',
        );
      }
      if (src.currency !== 'BIF') {
        throw new BadRequestException(
          `Only BIF cash payments are supported (record is ${src.currency}).`,
        );
      }
      if (src.amount <= 0) {
        throw new BadRequestException('Approved amount must be greater than zero.');
      }
      if (src.paymentJournalEntryId) {
        await this.updateHrmsPaymentStatus(kind, recordId, 'PAID');
        throw new ConflictException('Payment voucher is already posted for this expense.');
      }
      if (src.paymentId) {
        throw new ConflictException('Payment voucher is already posted for this expense.');
      }

      const [cashLedger, debitLines, fiscalPeriodId] = await Promise.all([
        this.findCashInHandLedger(),
        this.findBookedCreditLines(src.expenseJournalEntryId),
        this.resolveFiscalPeriodId(dto.paymentDate),
      ]);

      if (!cashLedger) {
        throw new BadRequestException('A posting Cash in Hand ledger is not configured.');
      }
      if (!debitLines.length) {
        throw new BadRequestException(
          `Could not resolve offset payable ledger from booked JV ${src.expenseVoucherNumber || src.expenseJournalEntryId}.`,
        );
      }
      if (!fiscalPeriodId) {
        throw new BadRequestException('No open fiscal period found for the payment date.');
      }

      const paymentDateYmd = String(dto.paymentDate).slice(0, 10);
      const narration =
        dto.narration?.trim() ||
        dto.remarks?.trim() ||
        `Cash paid - ${kind === 'ADVANCE' ? 'Employee advance' : 'Expense claim'} ${src.refNo}${src.expenseVoucherNumber ? ` (Ref JV: ${src.expenseVoucherNumber})` : ''}`;

      // 1) Reserve employee_expense_payments + cash_transactions atomically
      const qr = this.dataSource.createQueryRunner();
      await qr.connect();
      await qr.startTransaction();

      let paymentId: number;
      let cashTxId: number;
      try {
        const dup = await qr.query(
          `SELECT id FROM cash_transactions
           WHERE source_type = ? AND source_id = ? AND status <> 'CANCELLED' LIMIT 1`,
          [sourceType, recordId],
        );
        if (dup?.[0]) throw new ConflictException('Cash already paid for this expense.');

        const payIns = await qr.query(
          `INSERT INTO employee_expense_payments
            (expense_kind, record_id, employee_id, company_key, reference_no, amount, currency_code,
             payment_mode, ledger_account_id, narration, fiscal_period_id, payment_status, is_posted, created_by)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          [
            kind,
            recordId,
            src.employeeId,
            src.companyKey,
            src.expenseVoucherNumber || src.refNo,
            src.amount,
            'BIF',
            'CASH',
            Number(cashLedger.id),
            narration,
            fiscalPeriodId,
            'PAYMENT_CREATED',
            0,
            actor.id,
          ],
        );
        paymentId = Number(payIns.insertId);

        cashTxId = await this.cashTxRepo.insert(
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
            ledger_account_id: Number(cashLedger.id),
            reference_no: src.expenseVoucherNumber || src.refNo,
          },
          qr,
        );

        await qr.commitTransaction();
      } catch (e) {
        await qr.rollbackTransaction();
        throw e;
      } finally {
        await qr.release();
      }

      // 2) Create & post the CASH_PAYMENT Journal Voucher (Dr Payable from JV / Cr Cash in Hand)
      let journal: { id: number; voucher_number: string } | undefined;
      try {
        const journalLines = [
          ...debitLines.map((l) => ({
            account_id: Number(l.account_id),
            debit: Number(l.credit),
            credit: 0,
            line_narration: narration,
          })),
          {
            account_id: Number(cashLedger.id),
            debit: 0,
            credit: src.amount,
            line_narration: narration,
          },
        ];

        journal = await this.voucherService.createManualJournal({
          date: paymentDateYmd,
          fiscal_period_id: fiscalPeriodId,
          narration,
          reference: src.expenseVoucherNumber || src.refNo || `EMP-PAY-${paymentId}`,
          lines: journalLines,
          voucher_type: 'CASH_PAYMENT',
        });

        await this.postingService.postJournal(journal.id, actor.id);
      } catch (e) {
        if (journal?.id) {
          await this.voucherService.deleteVoucher(journal.id).catch((err) =>
            this.logger.warn(`Draft cleanup failed for ${journal!.id}: ${err?.message}`),
          );
        }
        await this.dataSource
          .query(`DELETE FROM employee_expense_payments WHERE id = ? AND is_posted = 0`, [paymentId])
          .catch(() => {});
        await this.dataSource
          .query(`DELETE FROM cash_transactions WHERE id = ?`, [cashTxId])
          .catch(() => {});
        throw e;
      }

      // 3) Finalize accounting links and mark cash_transaction as POSTED
      const qr2 = this.dataSource.createQueryRunner();
      await qr2.connect();
      await qr2.startTransaction();
      try {
        await qr2.query(
          `UPDATE employee_expense_payments
           SET journal_entry_id = ?, voucher_number = ?, is_posted = 1, payment_status = 'PAID'
           WHERE id = ?`,
          [journal.id, journal.voucher_number, paymentId],
        );

        await qr2.query(
          `UPDATE employee_expense_accounting
           SET payment_id = ?,
               payment_journal_entry_id = ?,
               payment_voucher_number = ?,
               payment_booked_at = NOW(),
               updated_at = NOW()
           WHERE expense_kind = ? AND record_id = ?`,
          [paymentId, journal.id, journal.voucher_number, kind, recordId],
        );

        await this.cashTxRepo.attachJournal(cashTxId, journal.id, journal.voucher_number, qr2);
        await qr2.commitTransaction();
      } catch (e) {
        await qr2.rollbackTransaction();
        this.logger.error(
          `CRITICAL: cash employee payment ${paymentId} posted as ${journal.voucher_number} but link update failed`,
          e,
        );
        throw e;
      } finally {
        await qr2.release();
      }

      await this.updateHrmsPaymentStatus(kind, recordId, 'PAID');

      return {
        success: true,
        message: `Cash payment recorded and posted (${journal.voucher_number}).`,
        data: {
          kind: kindLower,
          recordId,
          cashTransactionId: cashTxId,
          paymentId,
          journalEntryId: journal.id,
          voucherNumber: journal.voucher_number,
          expenseVoucherNumber: src.expenseVoucherNumber,
          amount: src.amount,
        },
      };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      this.logger.error(
        `employee cash confirm failed ${kind}-${recordId}: ${(error as Error).message}`,
        (error as Error).stack,
      );
      throw new HttpException('Failed to record cash payment', HttpStatus.INTERNAL_SERVER_ERROR);
    }
  }

  private async updateHrmsPaymentStatus(
    kind: 'ADVANCE' | 'CLAIM',
    recordId: number,
    status: 'PROCESSING' | 'PAID',
  ): Promise<void> {
    const db = `\`${this.hrmsDb}\``;
    const table = kind === 'ADVANCE' ? 'expense_advance_request' : 'expense_claim';
    const maxAttempts = 3;

    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        await this.hrmsDataSource.query(
          `UPDATE ${db}.${table}
           SET payment_status = ?
           WHERE id = ?`,
          [status, recordId],
        );
        return;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        if (attempt === maxAttempts) {
          this.logger.error(
            `HRMS payment status reconciliation required for ${kind}-${recordId}: ` +
              `could not set ${status} after ${maxAttempts} attempts (${message})`,
            error instanceof Error ? error.stack : undefined,
          );
          throw new InternalServerErrorException(
            `Cash payment was posted, but HRMS payment status could not be set to ${status}. Reconciliation is required.`,
          );
        }

        this.logger.warn(
          `HRMS payment status update failed for ${kind}-${recordId} ` +
            `(attempt ${attempt}/${maxAttempts}): ${message}; retrying`,
        );
        await new Promise<void>((resolve) => setTimeout(resolve, attempt * 250));
      }
    }
  }

  private async findCashInHandLedger() {
    const rows = await this.dataSource.query(
      `SELECT id, code, name
       FROM chart_of_accounts
       WHERE is_active = 1
         AND allow_posting = 1
         AND is_group = 0
         AND LOWER(name) LIKE '%cash%'
       ORDER BY
         CASE
           WHEN LOWER(REPLACE(REPLACE(name, '-', ' '), '_', ' ')) LIKE '%cash in hand%' THEN 0
           WHEN is_default_control = 1 THEN 1
           ELSE 2
         END,
         is_default_control DESC,
         id ASC
       LIMIT 1`,
    );
    return rows?.[0] ?? null;
  }

  private async findBookedCreditLines(journalId: number) {
    return this.dataSource.query(
      `SELECT account_id, credit
       FROM journal_lines
       WHERE journal_id = ? AND credit > 0
       ORDER BY id ASC`,
      [journalId],
    );
  }

  private async resolveFiscalPeriodId(paymentDate: string): Promise<number | null> {
    const ymd = String(paymentDate).slice(0, 10);
    const byDate = await this.dataSource.query(
      `SELECT id FROM fiscal_periods
       WHERE status = 'OPEN' AND start_date <= ? AND end_date >= ?
       ORDER BY id DESC LIMIT 1`,
      [ymd, ymd],
    );
    if (byDate?.[0]?.id) return Number(byDate[0].id);

    const open = await this.dataSource.query(
      `SELECT id FROM fiscal_periods WHERE status = 'OPEN' ORDER BY id DESC LIMIT 1`,
    );
    return open?.[0]?.id ? Number(open[0].id) : null;
  }
}