// src/modules/accounting/payables/repositories/exoneration-payment.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

@Injectable()
export class ExonerationPaymentRepository {
  private readonly inventoryDb = process.env.INVENTORY_DB_NAME;

  constructor(
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
  ) {}

  async findExonerationById(exonerationId: number): Promise<any | null> {
    const rows = await this.inventoryDataSource.query(
      `
      SELECT
        ex.exonaration_id,
        ex.company_key,
        ex.container_number,
        ex.date,
        ex.check_no,
        ex.amount,
        ex.penalty_amount,
        ex.penalty_check_no,
        ex.penalty_date,
        ex.exoneration_expiry_date,
        ex.is_active
      FROM ${this.inventoryDb}.exonaration ex
      WHERE ex.exonaration_id = ?
      LIMIT 1
      `,
      [exonerationId],
    );
    return rows[0] ?? null;
  }

  async findAccountingByExonerationId(exonerationId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM exoneration_accounting WHERE exoneration_id = ? LIMIT 1`,
      [exonerationId],
    );
    return rows[0] ?? null;
  }

  async findAccountingByExonerationIds(ids: number[]) {
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    return this.accountsDataSource.query(
      `SELECT * FROM exoneration_accounting WHERE exoneration_id IN (${placeholders})`,
      ids,
    );
  }

  async findExistingPayment(exonerationId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM exoneration_payments WHERE exoneration_id = ? LIMIT 1`,
      [exonerationId],
    );
    return rows[0] ?? null;
  }

  async findPaymentById(paymentId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM exoneration_payments WHERE id = ? LIMIT 1`,
      [paymentId],
    );
    return rows[0] ?? null;
  }

  async findPaymentsByExonerationIds(ids: number[]) {
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    return this.accountsDataSource.query(
      `SELECT * FROM exoneration_payments WHERE exoneration_id IN (${placeholders})`,
      ids,
    );
  }

  async upsertExpenseBooking(
    data: {
      exoneration_id: number;
      company_key?: number | null;
      expense_journal_entry_id: number;
      expense_voucher_number: string;
    },
    queryRunner: QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      INSERT INTO exoneration_accounting
        (exoneration_id, company_key, expense_journal_entry_id, expense_voucher_number, expense_booked_at)
      VALUES (?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        expense_journal_entry_id = VALUES(expense_journal_entry_id),
        expense_voucher_number = VALUES(expense_voucher_number),
        expense_booked_at = NOW(),
        updated_at = NOW()
      `,
      [
        data.exoneration_id,
        data.company_key ?? null,
        data.expense_journal_entry_id,
        data.expense_voucher_number,
      ],
    );
  }

  async createPayment(payment: any, queryRunner: QueryRunner): Promise<number> {
    const result = await queryRunner.manager.query(
      `
      INSERT INTO exoneration_payments
      (exoneration_id, company_key, invoice_number, invoice_date,
       amount, payment_mode, ledger_account_id, bank_id, reference_no, narration,
       fiscal_period_id, currency_code, exchange_rate, local_currency, local_amount,
       payment_status, created_by, is_posted)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `,
      [
        payment.exoneration_id,
        payment.company_key,
        payment.invoice_number,
        payment.invoice_date,
        payment.amount,
        payment.payment_mode,
        payment.ledger_account_id,
        payment.bank_id ?? null,
        payment.reference_no ?? null,
        payment.narration ?? null,
        payment.fiscal_period_id,
        payment.currency_code,
        payment.exchange_rate,
        payment.local_currency ?? null,
        payment.local_amount ?? null,
        payment.payment_status,
        payment.created_by,
        payment.is_posted ?? 0,
      ],
    );
    return result.insertId;
  }

  async finalizePosting(
    paymentId: number,
    journalEntryId: number,
    voucherNumber: string,
    queryRunner: QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      UPDATE exoneration_payments
      SET journal_entry_id = ?,
          voucher_number = ?,
          is_posted = 1,
          payment_status = 'PAID',
          updated_at = NOW()
      WHERE id = ?
      `,
      [journalEntryId, voucherNumber, paymentId],
    );
  }

  async linkPaymentToAccounting(
    exonerationId: number,
    paymentId: number,
    journalEntryId: number,
    voucherNumber: string,
    companyKey: number | null,
    queryRunner: QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      INSERT INTO exoneration_accounting
        (exoneration_id, company_key, payment_id, payment_journal_entry_id, payment_voucher_number, payment_booked_at)
      VALUES (?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        company_key = COALESCE(company_key, VALUES(company_key)),
        payment_id = VALUES(payment_id),
        payment_journal_entry_id = VALUES(payment_journal_entry_id),
        payment_voucher_number = VALUES(payment_voucher_number),
        payment_booked_at = NOW(),
        updated_at = NOW()
      `,
      [exonerationId, companyKey, paymentId, journalEntryId, voucherNumber],
    );
  }

  async findJournalLines(journalEntryId: number) {
    return this.accountsDataSource.query(
      `
      SELECT coa.code, coa.name, jl.debit, jl.credit, jl.line_description
      FROM journal_lines jl
      INNER JOIN chart_of_accounts coa ON coa.id = jl.account_id
      WHERE jl.journal_id = ?
      ORDER BY jl.id
      `,
      [journalEntryId],
    );
  }
}
