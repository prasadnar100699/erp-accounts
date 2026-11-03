import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, QueryRunner } from 'typeorm';

export type EmployeeExpenseKindDb = 'ADVANCE' | 'CLAIM';

@Injectable()
export class EmployeeExpenseRepository {
  private readonly hrmsDb = process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';

  constructor(
    /** HRMS data (read-only) */
    @InjectDataSource('inventory')
    private readonly hrmsDataSource: DataSource,
    /** Accounts DB (booking records live here) */
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
  ) {}

  // ───────────────────────── Advances ─────────────────────────

  async findAdvances(companyKey?: number, id?: number): Promise<any[]> {
    const db = `\`${this.hrmsDb}\``;
    let sql = `
      SELECT
        r.id,
        r.advance_id,
        r.advance_status,
        r.approval_status,
        r.approval_date,
        COALESCE(r.approved_amount, r.advance_amount, 0) AS approved_amount,
        COALESCE(r.amount_utilised, 0)                   AS amount_utilised,
        COALESCE(r.outstanding_balance, 0)               AS outstanding_balance,
        r.currency,
        r.company_key,
        r.date_of_creation,
        r.department                                    AS department_id,
        r.employee_id,
        CONCAT_WS(' ', u.first_name, NULLIF(u.middle_name, ''), u.last_name) AS employee_name,
        r.purpose,
        r.description,
        r.expense_category,
        r.expense_master_id,
        COALESCE(
          l.line_expense_names,
          CASE
            WHEN UPPER(TRIM(r.expense_type)) = 'VARIABLE'
              THEN COALESCE(NULLIF(TRIM(r.description), ''), NULLIF(TRIM(r.expense_category), ''), em.expense_name)
            ELSE
              COALESCE(em.expense_name, NULLIF(TRIM(r.expense_category), ''))
          END
        )                                               AS expense_name,
        r.expense_type,
        (r.closed_flag + 0)                             AS closed_flag,
        (r.overdue_flag + 0)                            AS overdue_flag,
        COALESCE(l.line_count, 0)                       AS line_count,
        COALESCE(l.fixed_amount, 0)                     AS fixed_amount,
        COALESCE(l.variable_amount, 0)                  AS variable_amount
      FROM ${db}.expense_advance_request r
      LEFT JOIN \`alchem_user_service\`.users u ON u.user_key = r.employee_id
      LEFT JOIN ${db}.expense_master em ON em.expense_id = r.expense_master_id
      LEFT JOIN (
        SELECT
          li.expense_advance_id,
          COUNT(*) AS line_count,
          GROUP_CONCAT(
            DISTINCT CASE
              WHEN UPPER(TRIM(COALESCE(li.expense_type, m.expense_type, ''))) = 'VARIABLE' 
                   OR (li.expense_master_id IS NULL AND m.expense_id IS NULL)
                THEN COALESCE(NULLIF(TRIM(li.expense_name), ''), m.expense_name)
              ELSE
                COALESCE(m.expense_name, NULLIF(TRIM(li.expense_name), ''))
            END
            SEPARATOR ', '
          ) AS line_expense_names,
          SUM(
            CASE 
              WHEN UPPER(TRIM(COALESCE(li.expense_type, m.expense_type, ''))) = 'FIXED' 
                   OR (li.expense_master_id IS NOT NULL AND UPPER(TRIM(COALESCE(li.expense_type, ''))) != 'VARIABLE')
                THEN li.amount 
              ELSE 0 
            END
          ) AS fixed_amount,
          SUM(
            CASE 
              WHEN UPPER(TRIM(COALESCE(li.expense_type, m.expense_type, ''))) = 'VARIABLE'
                   OR (li.expense_master_id IS NULL AND m.expense_id IS NULL)
                THEN li.amount 
              ELSE 0 
            END
          ) AS variable_amount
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
          WHEN UPPER(TRIM(COALESCE(l.expense_type, m.expense_type, ''))) = 'VARIABLE'
            THEN COALESCE(NULLIF(TRIM(l.expense_name), ''), m.expense_name)
          ELSE
            COALESCE(m.expense_name, NULLIF(TRIM(l.expense_name), ''))
        END AS expense_name,
        COALESCE(UPPER(TRIM(l.expense_type)), UPPER(TRIM(m.expense_type))) AS expense_type,
        l.expense_date,
        l.amount,
        l.currency,
        l.remark,
        l.attachment_name,
        l.attachment_path
      FROM ${db}.expense_advance_line_item l
      LEFT JOIN ${db}.expense_master m
        ON m.expense_id = l.expense_master_id
       AND (m.is_delete IS NULL OR (m.is_delete + 0) = 0)
      WHERE l.expense_advance_id = ?
      ORDER BY l.expense_date, l.id
      `,
      [advanceId],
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
        COALESCE(l.line_expense_names, c.purpose)       AS expense_name,
        COALESCE(l.fixed_amount, 0)                     AS fixed_amount,
        COALESCE(l.variable_amount, 0)                  AS variable_amount
      FROM ${db}.expense_claim c
      LEFT JOIN \`alchem_user_service\`.users u ON u.user_key = c.employee_id
      LEFT JOIN (
        SELECT
          li.expense_claim_id,
          COUNT(*) AS line_count,
          GROUP_CONCAT(
            DISTINCT CASE
              WHEN UPPER(TRIM(COALESCE(li.expense_type, m.expense_type, ''))) = 'VARIABLE' 
                   OR (li.expense_master_id IS NULL AND m.expense_id IS NULL)
                THEN COALESCE(NULLIF(TRIM(li.expense_name), ''), NULLIF(TRIM(li.expense_category), ''), NULLIF(TRIM(li.description), ''), m.expense_name)
              ELSE
                COALESCE(m.expense_name, NULLIF(TRIM(li.expense_name), ''), NULLIF(TRIM(li.expense_category), ''))
            END
            SEPARATOR ', '
          ) AS line_expense_names,
          SUM(
            CASE 
              WHEN UPPER(TRIM(COALESCE(li.expense_type, m.expense_type, ''))) = 'FIXED'
                   OR (li.expense_master_id IS NOT NULL AND UPPER(TRIM(COALESCE(li.expense_type, ''))) != 'VARIABLE')
                THEN li.amount_bif 
              ELSE 0 
            END
          ) AS fixed_amount,
          SUM(
            CASE 
              WHEN UPPER(TRIM(COALESCE(li.expense_type, m.expense_type, ''))) = 'VARIABLE'
                   OR (li.expense_master_id IS NULL AND m.expense_id IS NULL)
                THEN li.amount_bif 
              ELSE 0 
            END
          ) AS variable_amount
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
          WHEN UPPER(TRIM(COALESCE(l.expense_type, m.expense_type, ''))) = 'VARIABLE'
            THEN COALESCE(NULLIF(TRIM(l.expense_name), ''), NULLIF(TRIM(l.expense_category), ''), NULLIF(TRIM(l.description), ''), m.expense_name)
          ELSE
            COALESCE(m.expense_name, NULLIF(TRIM(l.expense_name), ''), NULLIF(TRIM(l.expense_category), ''))
        END AS expense_name,
        COALESCE(UPPER(TRIM(l.expense_type)), UPPER(TRIM(m.expense_type))) AS expense_type,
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
      LEFT JOIN ${db}.expense_master m
        ON m.expense_id = l.expense_master_id
       AND (m.is_delete IS NULL OR (m.is_delete + 0) = 0)
      WHERE l.expense_claim_id = ?
      ORDER BY l.expense_date, l.id
      `,
      [claimId],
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

    // ───────────────── Employee ledger mapping ─────────────────

  async findEmployeeLedger(employeeKey: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT m.employee_key, m.coa_account_id AS id, c.code, c.name
       FROM employee_coa_mapping m
       LEFT JOIN chart_of_accounts c ON c.id = m.coa_account_id
       WHERE m.employee_key = ? LIMIT 1`,
      [employeeKey],
    );
    return rows[0] ?? null;
  }

  async findCoaAccount(id: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT id, code, name, is_group, allow_posting FROM chart_of_accounts WHERE id = ? LIMIT 1`,
      [id],
    );
    return rows[0] ?? null;
  }

  async findMappingByCoa(coaId: number) {
    const rows = await this.accountsDataSource.query(
      `SELECT employee_key FROM employee_coa_mapping WHERE coa_account_id = ? LIMIT 1`,
      [coaId],
    );
    return rows[0] ?? null;
  }

  async insertEmployeeLedgerMapping(employeeKey: number, coaId: number) {
    await this.accountsDataSource.query(
      `INSERT INTO employee_coa_mapping (employee_key, coa_account_id) VALUES (?, ?)`,
      [employeeKey, coaId],
    );
  }
}