// src/modules/accounting/payables/repositories/purchase-expense-payment.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

@Injectable()
export class PurchaseExpensePaymentRepository {
  constructor(
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
  ) {}

  // ─────────────────────────────────────────────────────────────
  // Payments CRUD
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

  /**
   * Insert payment row. Returns insertId.
   * `payment` is a plain object built by the service.
   */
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
      UPDATE purchase_expense_payments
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
  // Expense booking (purchase_expense_accounting)
  // ─────────────────────────────────────────────────────────────

  async findAccountingByExpenseId(expenseId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM purchase_expense_accounting WHERE expense_id = ? LIMIT 1`,
      [expenseId],
    );
    return rows[0] ?? null;
  }

  async findAccountingByExpenseIds(expenseIds: number[]) {
    if (!expenseIds.length) return [];
    const placeholders = expenseIds.map(() => '?').join(',');
    return this.accountsDataSource.query(
      `SELECT * FROM purchase_expense_accounting WHERE expense_id IN (${placeholders})`,
      expenseIds,
    );
  }

  async upsertExpenseBooking(
    data: {
      expense_id: number;
      company_key?: number | null;
      expense_journal_entry_id: number;
      expense_voucher_number: string;
    },
    queryRunner: QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      INSERT INTO purchase_expense_accounting
        (expense_id, company_key, expense_journal_entry_id, expense_voucher_number, expense_booked_at)
      VALUES (?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        expense_journal_entry_id = VALUES(expense_journal_entry_id),
        expense_voucher_number = VALUES(expense_voucher_number),
        expense_booked_at = NOW(),
        updated_at = NOW()
      `,
      [
        data.expense_id,
        data.company_key ?? null,
        data.expense_journal_entry_id,
        data.expense_voucher_number,
      ],
    );
  }

  async linkPaymentToAccounting(
    expenseId: number,
    paymentId: number,
    queryRunner: QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      UPDATE purchase_expense_accounting
      SET payment_id = ?, updated_at = NOW()
      WHERE expense_id = ?
      `,
      [paymentId, expenseId],
    );
  }

  // ─────────────────────────────────────────────────────────────
  // Helpers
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