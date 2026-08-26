// src/modules/accounting/expenses/repositories/agent-payment.repository.ts
// src/modules/accounting/expenses/repositories/agent-payment.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

@Injectable()
export class AgentPaymentRepository {
  private readonly inventoryDb = process.env.INVENTORY_DB_NAME;
  private readonly userDb = process.env.USER_DB_NAME;

  constructor(
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,

    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
  ) {}

  async findAccountingPreview(): Promise<any[]> {
    return this.accountsDataSource.query(`
      SELECT
          aml.sequence, aml.entry_type, aml.account_id, aml.is_dynamic,
          aml.dynamic_source, aml.description, coa.code, coa.name
      FROM accounting_event_mapping_line aml
      INNER JOIN accounting_event ae ON ae.id = aml.event_id
      LEFT JOIN chart_of_accounts coa ON coa.id = aml.account_id
      WHERE ae.event_code='AP_AGENT_EXPENSE_PAYMENT'
      AND aml.is_active=1
      ORDER BY aml.sequence
    `);
  }

  async findPaymentWaitingById(paymentWaitingId: number) {
    const sql = `
      SELECT * FROM ${this.inventoryDb}.payment_waiting_list
      WHERE payment_waiting_id=? AND against_type='AGENT_INVOICE'
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [paymentWaitingId]);
    return rows[0] ?? null;
  }

  async findExistingPayment(paymentWaitingId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM agent_payments WHERE payment_waiting_id=? LIMIT 1`,
      [paymentWaitingId],
    );
    return rows[0] ?? null;
  }

  async findCurrencyCode(agentKey: number) {
    const sql = `
      SELECT COALESCE(cm.currency_code,'BIF') currency_code
      FROM ${this.inventoryDb}.supporting_accounts sa
      LEFT JOIN ${this.userDb}.currency_master cm ON cm.currency_key=sa.currency_key
      WHERE sa.supporting_accounts_key=?
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [agentKey]);
    return rows[0]?.currency_code ?? 'BIF';
  }

  /** Runs inside the caller's QueryRunner transaction. */
  async createPayment(payment: any, queryRunner: QueryRunner): Promise<number> {
    const result = await queryRunner.manager.query(
      `
      INSERT INTO agent_payments
      (payment_waiting_id, agent_key, company_key, invoice_number, invoice_date,
       amount, payment_mode, ledger_account_id, bank_id, reference_no, narration,
       fiscal_period_id, currency_code, exchange_rate, payment_status, created_by, is_posted)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `,
      [
        payment.payment_waiting_id,
        payment.agent_key,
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
        payment.payment_status,
        payment.created_by,
        payment.is_posted,
      ],
    );
    return result.insertId;
  }

  async findPayments() {
    return this.accountsDataSource.query(`SELECT * FROM agent_payments ORDER BY id DESC`);
  }

  async findPaymentById(paymentId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM agent_payments WHERE id=? LIMIT 1`,
      [paymentId],
    );
    return rows[0] ?? null;
  }

  async findPaymentByWaitingId(paymentWaitingId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM agent_payments WHERE payment_waiting_id=? LIMIT 1`,
      [paymentWaitingId],
    );
    return rows[0] ?? null;
  }

  async findJournalLines(journalEntryId: number) {
    return this.accountsDataSource.query(
      `
      SELECT coa.code, coa.name, jl.debit, jl.credit, jl.line_description
      FROM journal_lines jl
      INNER JOIN chart_of_accounts coa ON coa.id=jl.account_id
      WHERE jl.journal_id=?
      ORDER BY jl.id
      `,
      [journalEntryId],
    );
  }

  async updateJournalEntryId(paymentId: number, journalEntryId: number, queryRunner: QueryRunner) {
    await queryRunner.manager.query(`UPDATE agent_payments SET journal_entry_id=? WHERE id=?`, [
      journalEntryId,
      paymentId,
    ]);
  }

  async updateApInvoiceState(paymentWaitingId: number, queryRunner: QueryRunner) {
    await queryRunner.manager.query(
      `
      UPDATE ap_invoice_state
      SET status='PAYMENT_CREATED', outstanding_amount=0, updated_at=NOW()
      WHERE source_invoice_id=?
      `,
      [paymentWaitingId],
    );
  }

  // Inventory DB is a separate connection — cannot join the accounts-DB
  // transaction, so it's updated only after the accounts-DB commit succeeds
  // (same pattern used by ExpenseAccountingService.createAgentVoucher).
  async updatePaymentWaitingStatus(paymentWaitingId: number, status: string) {
    await this.inventoryDataSource.query(
      `
      UPDATE ${this.inventoryDb}.payment_waiting_list
      SET status=?, payment_status=?, updated_at=NOW()
      WHERE payment_waiting_id=?
      `,
      [status, status, paymentWaitingId],
    );
  }

  async saveBankSlip(paymentId: number, path: string) {
    await this.accountsDataSource.query(
      `UPDATE agent_payments SET bank_slip_path=?, payment_status='BANK_SLIP_GENERATED', updated_at=NOW() WHERE id=?`,
      [path, paymentId],
    );
  }

  async findAgentBankDetails(agentKey: number) {
    const columnCheck = await this.inventoryDataSource.query(
      `
      SELECT COLUMN_NAME
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_SCHEMA = ?
      AND TABLE_NAME = 'supporting_accounts'
      AND COLUMN_NAME IN (
        'name', 'address', 'account_number', 'account_no',
        'bank_account_number', 'swift_code', 'iban_code', 'bank_name'
      )
      `,
      [this.inventoryDb],
    );

    const availableColumns = new Set(
      columnCheck.map((row: any) => row.COLUMN_NAME),
    );

    const selectParts: string[] = [];

    if (availableColumns.has('name')) selectParts.push('name');
    if (availableColumns.has('address')) selectParts.push('address');
    if (availableColumns.has('bank_name')) selectParts.push('bank_name');
    if (availableColumns.has('swift_code')) selectParts.push('swift_code');
    if (availableColumns.has('iban_code')) selectParts.push('iban_code');

    // Account number column name varies by environment — pick whichever
    // variant actually exists and alias it to 'account_number' so callers
    // don't need to know which one was found.
    if (availableColumns.has('account_number')) {
      selectParts.push('account_number');
    } else if (availableColumns.has('account_no')) {
      selectParts.push('account_no AS account_number');
    } else if (availableColumns.has('bank_account_number')) {
      selectParts.push('bank_account_number AS account_number');
    }

    if (selectParts.length === 0) {
      // Nothing usable found — return a shape with all fields null instead
      // of throwing, so bank slip generation can still proceed with blanks.
      return null;
    }

    const sql = `
      SELECT ${selectParts.join(', ')}
      FROM ${this.inventoryDb}.supporting_accounts
      WHERE supporting_accounts_key=?
      LIMIT 1
    `;

    const rows = await this.inventoryDataSource.query(sql, [agentKey]);
    return rows[0] ?? null;
  }

  async findCompanyBankAccount(bankId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT bank_name, account_number, company_name, company_address FROM company_bank_accounts WHERE id=? LIMIT 1`,
      [bankId],
    );
    return rows[0] ?? null;
  }

  async updateConfirmedPayment(
    data: {
      paymentId: number;
      utrNo: string;
      transactionNo: string;
      transactionDate: Date;
      proofPath: string;
      remarks: string;
      userId: number;
    },
    queryRunner?: QueryRunner,
  ) {
    const runner = queryRunner ? queryRunner.manager : this.accountsDataSource;
    await runner.query(
      `
      UPDATE agent_payments
      SET utr_no=?, transaction_no=?, transaction_date=?, payment_proof_path=?,
          payment_confirmed_by=?, payment_confirmed_at=NOW(), payment_remarks=?,
          payment_status='PAID'
      WHERE id=?
      `,
      [
        data.utrNo,
        data.transactionNo,
        data.transactionDate,
        data.proofPath,
        data.userId,
        data.remarks,
        data.paymentId,
      ],
    );
  }

  async findPaymentsFiltered(paymentWaitingId?: number) {
    if (paymentWaitingId) {
      return this.accountsDataSource.query(
        `SELECT * FROM agent_payments WHERE payment_waiting_id=? ORDER BY id DESC`,
        [paymentWaitingId],
      );
    }
    return this.accountsDataSource.query(`SELECT * FROM agent_payments ORDER BY id DESC`);
  }

  async finalizePosting(
    paymentId: number,
    journalEntryId: number,
    voucherNumber: string,
    queryRunner: QueryRunner,
  ) {
    await queryRunner.manager.query(
      `UPDATE agent_payments SET journal_entry_id=?, voucher_number=?, is_posted=1 WHERE id=?`,
      [journalEntryId, voucherNumber, paymentId],
    );
  }
}