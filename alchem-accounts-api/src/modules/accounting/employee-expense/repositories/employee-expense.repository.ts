import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

export type EmployeeExpenseKindDb = 'ADVANCE' | 'CLAIM';

@Injectable()
export class EmployeeExpenseRepository {
  private readonly userDb = process.env.USER_DB_NAME?.trim() || 'alchem_user_service';
  private readonly hrmsDb = process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';
  private advanceRequestColumnsPromise?: Promise<Set<string>>;

  /** HRMS production schemas may lag behind newer optional advance status flags. */
  private getAdvanceRequestColumns(): Promise<Set<string>> {
    if (!this.advanceRequestColumnsPromise) {
      this.advanceRequestColumnsPromise = this.hrmsDataSource
        .query(
          `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
          [this.hrmsDb, 'expense_advance_request'],
        )
        .then((rows: Array<{ COLUMN_NAME?: string; column_name?: string }>) =>
          new Set(rows.map((row) => String(row.COLUMN_NAME ?? row.column_name ?? '').toLowerCase())),
        );
    }
    return this.advanceRequestColumnsPromise;
  }

  constructor(
    /** HRMS data */
    @InjectDataSource('inventory')
    private readonly hrmsDataSource: DataSource,
    /** Accounts DB (booking records live here) */
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
    /** User service DB (documents and document categories live here) */
    @InjectDataSource('users')
    private readonly usersDataSource: DataSource,
  ) {}

  // ───────────────────────── Advances ─────────────────────────

  async findAdvances(companyKey?: number, id?: number): Promise<any[]> {
    const db = `\`${this.hrmsDb}\``;
    const columns = await this.getAdvanceRequestColumns();
    const closedFlagExpr = columns.has('closed_flag') ? '(r.closed_flag + 0)' : '0';
    const overdueFlagExpr = columns.has('overdue_flag') ? '(r.overdue_flag + 0)' : '0';
    let sql = `
      SELECT
        r.id,
        r.advance_id,
        r.advance_status,
        r.payment_status,
        r.approval_status,
        r.approval_date,
        r.advance_amount                                 AS requested_amount,
        COALESCE(r.approved_amount, r.advance_amount, 0) AS approved_amount,
        COALESCE(r.amount_utilised, 0)                   AS amount_utilised,
        COALESCE(r.outstanding_balance, 0)               AS outstanding_balance,
        r.currency,
        r.company_key,
        r.date_of_creation,
        r.department                                     AS department_id,
        r.employee_id,
        CONCAT_WS(' ', u.first_name, NULLIF(u.middle_name, ''), u.last_name) AS employee_name,
        r.purpose,
        r.description,
        r.expense_category,
        r.expense_master_id,
        r.expense_type,
        ${closedFlagExpr}                                AS closed_flag,
        ${overdueFlagExpr}                               AS overdue_flag,
        COALESCE(l.line_count, 0)                        AS line_count,
        COALESCE(l.cash_count, 0)                        AS cash_count,
        COALESCE(l.non_cash_count, 0)                    AS non_cash_count,
        l.payment_modes                                  AS payment_modes,

        /* Name: fixed -> master name, variable -> free text */
        CASE
          WHEN COALESCE(l.line_count, 0) > 0 THEN l.line_expense_names
          WHEN em.expense_id IS NOT NULL THEN em.expense_name
          ELSE COALESCE(NULLIF(TRIM(r.description), ''),
                        NULLIF(TRIM(r.expense_category), ''),
                        NULLIF(TRIM(r.purpose), ''))
        END                                              AS expense_name,

        /* Counts drive the nature; header is used only when there are no lines */
        CASE WHEN COALESCE(l.line_count, 0) > 0 THEN l.fixed_count
             WHEN em.expense_id IS NOT NULL THEN 1 ELSE 0 END    AS fixed_count,
        CASE WHEN COALESCE(l.line_count, 0) > 0 THEN l.variable_count
             WHEN em.expense_id IS NULL THEN 1 ELSE 0 END        AS variable_count,

        CASE WHEN COALESCE(l.line_count, 0) > 0 THEN l.fixed_amount
             WHEN em.expense_id IS NOT NULL
               THEN COALESCE(r.approved_amount, r.advance_amount, 0) ELSE 0 END AS fixed_amount,
        CASE WHEN COALESCE(l.line_count, 0) > 0 THEN l.variable_amount
             WHEN em.expense_id IS NULL
               THEN COALESCE(r.approved_amount, r.advance_amount, 0) ELSE 0 END AS variable_amount
      FROM ${db}.expense_advance_request r
      LEFT JOIN \`alchem_user_service\`.users u ON u.user_key = r.employee_id
      LEFT JOIN ${db}.expense_master em ON em.expense_id = r.expense_master_id
      LEFT JOIN (
        SELECT
          li.expense_advance_id,
          COUNT(*) AS line_count,
          SUM(CASE WHEN m.expense_id IS NOT NULL THEN 1 ELSE 0 END) AS fixed_count,
          SUM(CASE WHEN m.expense_id IS NULL     THEN 1 ELSE 0 END) AS variable_count,
          SUM(CASE WHEN m.expense_id IS NOT NULL THEN COALESCE(li.amount, 0) ELSE 0 END) AS fixed_amount,
          SUM(CASE WHEN m.expense_id IS NULL     THEN COALESCE(li.amount, 0) ELSE 0 END) AS variable_amount,
          GROUP_CONCAT(
            DISTINCT CASE
              WHEN m.expense_id IS NOT NULL THEN m.expense_name
              ELSE COALESCE(NULLIF(TRIM(li.expense_name), ''), NULLIF(TRIM(li.remark), ''))
            END
            ORDER BY li.id
            SEPARATOR ', '
          ) AS line_expense_names,
          SUM(CASE WHEN UPPER(TRIM(COALESCE(li.payment_mode, ''))) = 'CASH' THEN 1 ELSE 0 END) AS cash_count,
          SUM(CASE WHEN UPPER(TRIM(COALESCE(li.payment_mode, ''))) <> 'CASH' THEN 1 ELSE 0 END) AS non_cash_count,
          GROUP_CONCAT(
            DISTINCT NULLIF(UPPER(TRIM(li.payment_mode)), '')
            ORDER BY NULLIF(UPPER(TRIM(li.payment_mode)), '')
            SEPARATOR ','
          ) AS payment_modes
        FROM ${db}.expense_advance_line_item li
        LEFT JOIN ${db}.expense_master m ON m.expense_id = li.expense_master_id
        GROUP BY li.expense_advance_id
      ) l ON l.expense_advance_id = r.id
      WHERE (r.is_delete IS NULL OR (r.is_delete + 0) = 0)
        AND UPPER(TRIM(r.approval_status)) = 'APPROVED'
    `;
    const params: any[] = [];
    if (companyKey != null) {
      sql += ` AND r.company_key = ?`;
      params.push(companyKey);
    }
    if (id != null) {
      sql += ` AND r.id = ?`;
      params.push(id);
    }
    sql += ` ORDER BY r.date_of_creation DESC, r.id DESC`;
    return this.hrmsDataSource.query(sql, params);
  }

  async findAdvanceLines(advanceId: number): Promise<any[]> {
    const db = `\`${this.hrmsDb}\``;
    return this.hrmsDataSource.query(
      `
      SELECT
        l.id,
        l.expense_advance_id,
        l.expense_master_id,
        CASE
          WHEN m.expense_id IS NOT NULL THEN m.expense_name
          ELSE COALESCE(NULLIF(TRIM(l.expense_name), ''), NULLIF(TRIM(l.remark), ''))
        END AS expense_name,
        CASE WHEN m.expense_id IS NOT NULL THEN 'FIXED' ELSE 'VARIABLE' END AS expense_type,
        l.expense_date,
        l.amount,
        l.currency,
        l.payment_mode,
        l.remark,
        l.attachment_name,
        l.attachment_path
      FROM ${db}.expense_advance_line_item l
      LEFT JOIN ${db}.expense_master m ON m.expense_id = l.expense_master_id
      WHERE l.expense_advance_id = ?
      ORDER BY l.expense_date, l.id
      `,
      [advanceId],
    );
  }

  /** Expense advance line IDs are used as documents.transaction_key values. */
  async findAdvanceLineReferences(advanceIds: number[]): Promise<any[]> {
    if (!advanceIds.length) return [];
    const db = `\`${this.hrmsDb}\``;
    return this.hrmsDataSource.query(
      `SELECT id, expense_advance_id
       FROM ${db}.expense_advance_line_item
       WHERE expense_advance_id IN (${advanceIds.map(() => '?').join(',')})
       ORDER BY expense_advance_id, id`,
      advanceIds,
    );
  }

  // ───────────────────────────── Claims ─────────────────────────────

  async findClaims(companyKey?: number, id?: number): Promise<any[]> {
    const db = `\`${this.hrmsDb}\``;
    let sql = `
      SELECT
        c.id,
        c.claim_no,
        c.claim_date,
        c.status,
        c.payment_status,
        c.purpose,
        c.company_key,
        c.department                                    AS department_id,
        c.employee_id,
        CONCAT_WS(' ', u.first_name, NULLIF(u.middle_name, ''), u.last_name) AS employee_name,
        c.approved_date,
        COALESCE(c.total_claim_amount, 0)               AS total_claim_amount,
        COALESCE(c.total_approved_amount, c.total_claim_amount, 0) AS total_approved_amount,
        c.date_of_creation,
        COALESCE(l.line_count, 0)                       AS line_count,
        COALESCE(l.cash_count, 0)                       AS cash_count,
        COALESCE(l.non_cash_count, 0)                   AS non_cash_count,
        l.payment_modes                                 AS payment_modes,
        COALESCE(l.line_expense_names, c.purpose)       AS expense_name,
        COALESCE(l.fixed_count, 0)                      AS fixed_count,
        COALESCE(l.variable_count, 0)                   AS variable_count,
        COALESCE(l.fixed_amount, 0)                     AS fixed_amount,
        COALESCE(l.variable_amount, 0)                  AS variable_amount
      FROM ${db}.expense_claim c
      LEFT JOIN \`alchem_user_service\`.users u ON u.user_key = c.employee_id
      LEFT JOIN (
        SELECT
          li.expense_claim_id,
          COUNT(*) AS line_count,
          SUM(CASE WHEN m.expense_id IS NOT NULL THEN 1 ELSE 0 END) AS fixed_count,
          SUM(CASE WHEN m.expense_id IS NULL     THEN 1 ELSE 0 END) AS variable_count,
          SUM(CASE WHEN m.expense_id IS NOT NULL
                   THEN COALESCE(li.approved_amount_bif, li.amount_bif, 0) ELSE 0 END) AS fixed_amount,
          SUM(CASE WHEN m.expense_id IS NULL
                   THEN COALESCE(li.approved_amount_bif, li.amount_bif, 0) ELSE 0 END) AS variable_amount,
          GROUP_CONCAT(
            DISTINCT CASE
              WHEN m.expense_id IS NOT NULL THEN m.expense_name
              ELSE COALESCE(NULLIF(TRIM(li.expense_name), ''),
                            NULLIF(TRIM(li.expense_category), ''),
                            NULLIF(TRIM(li.description), ''))
            END
            ORDER BY li.id
            SEPARATOR ', '
          ) AS line_expense_names,
          SUM(CASE WHEN UPPER(TRIM(COALESCE(li.payment_mode, ''))) = 'CASH' THEN 1 ELSE 0 END) AS cash_count,
          SUM(CASE WHEN UPPER(TRIM(COALESCE(li.payment_mode, ''))) <> 'CASH' THEN 1 ELSE 0 END) AS non_cash_count,
          GROUP_CONCAT(
            DISTINCT NULLIF(UPPER(TRIM(li.payment_mode)), '')
            ORDER BY NULLIF(UPPER(TRIM(li.payment_mode)), '')
            SEPARATOR ','
          ) AS payment_modes
        FROM ${db}.expense_line_item li
        LEFT JOIN ${db}.expense_master m ON m.expense_id = li.expense_master_id
        GROUP BY li.expense_claim_id
      ) l ON l.expense_claim_id = c.id
      WHERE (c.is_delete IS NULL OR (c.is_delete + 0) = 0)
        AND UPPER(TRIM(c.status)) = 'APPROVED'
    `;
    const params: any[] = [];
    if (companyKey != null) {
      sql += ` AND c.company_key = ?`;
      params.push(companyKey);
    }
    if (id != null) {
      sql += ` AND c.id = ?`;
      params.push(id);
    }
    sql += ` ORDER BY c.claim_date DESC, c.id DESC`;
    return this.hrmsDataSource.query(sql, params);
  }

  async findClaimLines(claimId: number): Promise<any[]> {
    const db = `\`${this.hrmsDb}\``;
    return this.hrmsDataSource.query(
      `
      SELECT
        l.id,
        l.expense_master_id,
        CASE
          WHEN m.expense_id IS NOT NULL THEN m.expense_name
          ELSE COALESCE(NULLIF(TRIM(l.expense_name), ''),
                        NULLIF(TRIM(l.expense_category), ''),
                        NULLIF(TRIM(l.description), ''))
        END AS expense_name,
        CASE WHEN m.expense_id IS NOT NULL THEN 'FIXED' ELSE 'VARIABLE' END AS expense_type,
        l.expense_category,
        l.expense_date,
        l.description,
        l.original_currency,
        l.amount_original_currency,
        l.amount_bif,
        l.approved_amount_bif,
        l.receipt_attached,
        l.attachment_file_name,
        l.attachment_path
      FROM ${db}.expense_line_item l
      LEFT JOIN ${db}.expense_master m ON m.expense_id = l.expense_master_id
      WHERE l.expense_claim_id = ?
      ORDER BY l.expense_date, l.id
      `,
      [claimId],
    );
  }

  /** Expense claim line IDs are also used as documents.transaction_key values. */
  async findClaimLineReferences(claimIds: number[]): Promise<any[]> {
    if (!claimIds.length) return [];
    const db = `\`${this.hrmsDb}\``;
    return this.hrmsDataSource.query(
      `SELECT id, expense_claim_id
       FROM ${db}.expense_line_item
       WHERE expense_claim_id IN (${claimIds.map(() => '?').join(',')})
       ORDER BY expense_claim_id, id`,
      claimIds,
    );
  }

  // ─────────────────── Accounting (accounts DB) ───────────────────

  async findAccounting(kind: EmployeeExpenseKindDb, recordId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM employee_expense_accounting WHERE expense_kind = ? AND record_id = ? LIMIT 1`,
      [kind, recordId],
    );
    return rows[0] ?? null;
  }

  async findAccountingByIds(kind: EmployeeExpenseKindDb, ids: number[]) {
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    return this.accountsDataSource.query(
      `SELECT * FROM employee_expense_accounting WHERE expense_kind = ? AND record_id IN (${placeholders})`,
      [kind, ...ids],
    );
  }

  async findCashPaymentsByIds(kind: EmployeeExpenseKindDb, ids: number[]) {
    if (!ids.length) return [];
    const placeholders = ids.map(() => '?').join(',');
    const sourceType =
      kind === 'ADVANCE' ? 'EMPLOYEE_ADVANCE' : 'EMPLOYEE_CLAIM';
    return this.accountsDataSource.query(
      `SELECT
         id AS cash_transaction_id,
         source_id AS record_id,
         payment_date AS cash_paid_at,
         amount AS cash_paid_amount,
         narration AS cash_narration,
         receiver_name AS cash_receiver_name,
         paid_by AS cash_paid_by
       FROM cash_transactions
       WHERE source_type = ?
         AND direction = 'OUT'
         AND source_id IN (${placeholders})
         AND IFNULL(status, '') <> 'CANCELLED'
       ORDER BY id DESC`,
      [sourceType, ...ids],
    );
  }

  async findCashPaymentByRecord(kind: EmployeeExpenseKindDb, recordId: number) {
    const rows = await this.findCashPaymentsByIds(kind, [recordId]);
    return rows[0] ?? null;
  }

  async findCashInHandLedger() {
    const rows = await this.accountsDataSource.query(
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
    return rows[0] ?? null;
  }

  async upsertExpenseBooking(
    data: {
      kind: EmployeeExpenseKindDb;
      record_id: number;
      company_key?: number | null;
      expense_journal_entry_id: number;
      expense_voucher_number: string;
    },
    queryRunner: QueryRunner,
  ) {
    await queryRunner.manager.query(
      `
      INSERT INTO employee_expense_accounting
        (expense_kind, record_id, company_key, expense_journal_entry_id, expense_voucher_number, expense_booked_at)
      VALUES (?, ?, ?, ?, ?, NOW())
      ON DUPLICATE KEY UPDATE
        expense_journal_entry_id = VALUES(expense_journal_entry_id),
        expense_voucher_number   = VALUES(expense_voucher_number),
        expense_booked_at        = NOW(),
        updated_at               = NOW()
      `,
      [
        data.kind,
        data.record_id,
        data.company_key ?? null,
        data.expense_journal_entry_id,
        data.expense_voucher_number,
      ],
    );
  }

  async findPaymentByRecord(kind: EmployeeExpenseKindDb, recordId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM employee_expense_payments WHERE expense_kind = ? AND record_id = ? LIMIT 1`,
      [kind, recordId],
    );
    return rows[0] ?? null;
  }

  async findPaymentById(id: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT * FROM employee_expense_payments WHERE id = ? LIMIT 1`, [id]);
    return rows[0] ?? null;
  }

  /** Reservation row. The UNIQUE key blocks concurrent double-pay. */
  async insertPayment(p: any, qr: QueryRunner): Promise<number> {
    const r = await qr.manager.query(
      `INSERT INTO employee_expense_payments
      (expense_kind, record_id, employee_id, company_key, reference_no, amount, currency_code,
        payment_mode, ledger_account_id, narration, fiscal_period_id, payment_status, is_posted, created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
      [p.kind, p.record_id, p.employee_id, p.company_key, p.reference_no ?? null, p.amount,
      p.currency_code, p.payment_mode, p.ledger_account_id, p.narration ?? null,
      p.fiscal_period_id, 'PAYMENT_CREATED', 0, p.created_by],
    );
    return r.insertId;
  }

  async deletePayment(id: number) {
    await this.accountsDataSource.query(
      `DELETE FROM employee_expense_payments WHERE id = ? AND is_posted = 0`, [id]);
  }

  async finalizePayment(
    paymentId: number, kind: EmployeeExpenseKindDb, recordId: number,
    companyKey: number | null, journalId: number, voucherNo: string, qr: QueryRunner,
  ) {
    await qr.manager.query(
      `UPDATE employee_expense_payments
      SET journal_entry_id=?, voucher_number=?, is_posted=1, payment_status='PAID' WHERE id=?`,
      [journalId, voucherNo, paymentId]);
    await qr.manager.query(
      `INSERT INTO employee_expense_accounting
        (expense_kind, record_id, company_key, payment_id, payment_journal_entry_id,
          payment_voucher_number, payment_booked_at)
      VALUES (?,?,?,?,?,?,NOW())
      ON DUPLICATE KEY UPDATE
        payment_id=VALUES(payment_id),
        payment_journal_entry_id=VALUES(payment_journal_entry_id),
        payment_voucher_number=VALUES(payment_voucher_number),
        payment_booked_at=NOW(), updated_at=NOW()`,
      [kind, recordId, companyKey, paymentId, journalId, voucherNo]);
  }

  async findJournalLines(journalId: number) {
    return this.accountsDataSource.query(
      `SELECT coa.code, coa.name, jl.debit, jl.credit, jl.line_description
      FROM journal_lines jl INNER JOIN chart_of_accounts coa ON coa.id = jl.account_id
      WHERE jl.journal_id = ? ORDER BY jl.id`, [journalId]);
  }

  async updateHrmsPaymentStatus(
    kind: EmployeeExpenseKindDb,
    recordId: number,
    status: 'PROCESSING' | 'PAID',
  ): Promise<void> {
    const db = `\`${this.hrmsDb}\``;

    const table =
      kind === 'ADVANCE'
        ? 'expense_advance_request'
        : 'expense_claim';

    await this.hrmsDataSource.query(
      `UPDATE ${db}.${table}
      SET payment_status = ?
      WHERE id = ?
        AND (? = 'PAID' OR UPPER(TRIM(COALESCE(payment_status, ''))) <> 'PAID')`,
      [status, recordId, status],
    );

    // TypeORM/MySQL driver may return affectedRows differently;
    // do not assume an unchanged value means the record is missing.
  }

  async findAttachments(categories: string[], ids: number[]): Promise<any[]> {
    if (!ids.length || !categories.length) return [];
    const db = `\`${this.userDb}\``;
    return this.usersDataSource.query(
      `SELECT d.document_key, d.document_name, d.transaction_key
        FROM ${db}.documents d
        JOIN ${db}.document_category dc ON dc.category_key = d.doc_category_key
        WHERE dc.doc_category IN (${categories.map(() => '?').join(',')})
          AND d.transaction_key IN (${ids.map(() => '?').join(',')})
        ORDER BY d.document_key ASC`,
      [...categories, ...ids],
    );
  }

  /** One file, restricted to the allowed categories. */
  async findAttachmentFile(categories: string[], documentKey: number): Promise<any | null> {
    const db = `\`${this.userDb}\``;
    const rows = await this.usersDataSource.query(
      `SELECT d.file_path, d.document_name
        FROM ${db}.documents d
        JOIN ${db}.document_category dc ON dc.category_key = d.doc_category_key
        WHERE d.document_key = ?
          AND dc.doc_category IN (${categories.map(() => '?').join(',')})
        LIMIT 1`,
      [documentKey, ...categories],
    );
    return rows?.[0] ?? null;
  }
}