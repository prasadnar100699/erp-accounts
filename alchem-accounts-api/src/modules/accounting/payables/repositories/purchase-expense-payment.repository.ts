// src/modules/accounting/payables/repositories/purchase-expense-payment.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

@Injectable()
export class PurchaseExpensePaymentRepository {
  private readonly inventoryDb = process.env.INVENTORY_DB_NAME;
  private readonly userDb = process.env.USER_DB_NAME;

  constructor(
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
  ) {}

  // ─────────────────────────────────────────────────────────────
  // Basic CRUD
  // ─────────────────────────────────────────────────────────────
  async findExistingPayment(expenseId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM purchase_expense_payments WHERE expense_id = ? LIMIT 1`,
      [expenseId],
    );
    return rows[0] ?? null;
  }

  async findPaymentById(paymentId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM purchase_expense_payments WHERE id = ? LIMIT 1`,
      [paymentId],
    );
    return rows[0] ?? null;
  }

  async findByExpenseId(expenseId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM purchase_expense_payments WHERE expense_id = ? LIMIT 1`,
      [expenseId],
    );
    return rows[0] ?? null;
  }

  async createPayment(payment: any, queryRunner: QueryRunner): Promise<number> {
    const result = await queryRunner.manager.query(
      `
      INSERT INTO purchase_expense_payments
      (expense_id, supporting_accounts_key, company_key, invoice_number, invoice_date,
       amount, payment_mode, ledger_account_id, bank_id, reference_no, narration,
       fiscal_period_id, currency_code, exchange_rate, local_currency, local_amount,
       payment_status, created_by, is_posted)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `,
      [
        payment.expense_id,
        payment.supporting_accounts_key,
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
        payment.is_posted,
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
      UPDATE purchase_expense_payments
      SET journal_entry_id = ?, voucher_number = ?, is_posted = 1
      WHERE id = ?
      `,
      [journalEntryId, voucherNumber, paymentId],
    );
  }

  async saveBankSlip(paymentId: number, path: string) {
    await this.accountsDataSource.query(
      `
      UPDATE purchase_expense_payments
      SET bank_slip_path = ?, payment_status = 'BANK_SLIP_GENERATED', updated_at = NOW()
      WHERE id = ?
      `,
      [path, paymentId],
    );
  }

  async updateConfirmedPayment(data: any, queryRunner?: QueryRunner) {
    const runner = queryRunner ? queryRunner.manager : this.accountsDataSource;
    await runner.query(
      `
      UPDATE purchase_expense_payments
      SET utr_no = ?, transaction_no = ?, transaction_date = ?, payment_proof_path = ?,
          payment_confirmed_by = ?, payment_confirmed_at = NOW(), payment_remarks = ?,
          local_currency = ?, local_amount = ?, exchange_rate = ?, payment_status = 'PAID'
      WHERE id = ?
      `,
      [
        data.utrNo,
        data.transactionNo,
        data.transactionDate,
        data.proofPath,
        data.userId,
        data.remarks,
        data.localCurrency,
        data.localAmount,
        data.exchangeRate,
        data.paymentId,
      ],
    );
  }

  // ─────────────────────────────────────────────────────────────
  // Required helpers (these were missing)
  // ─────────────────────────────────────────────────────────────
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

  async findCompanyBankAccount(bankId: number) {
    const rows = await this.accountsDataSource.query(
      `
      SELECT bank_name, account_number, company_name, company_address
      FROM company_bank_accounts
      WHERE id = ?
      LIMIT 1
      `,
      [bankId],
    );
    return rows[0] ?? null;
  }
}