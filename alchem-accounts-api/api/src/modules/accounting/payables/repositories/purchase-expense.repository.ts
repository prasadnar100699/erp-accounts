// src/modules/accounting/payables/repositories/purchase-expense.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ExpenseAttributeFilterDto } from '../dto/filters/expense-attribute-filter.dto';
import { BaseListFilterDto } from '../dto/filters/base-list-filter.dto';
import { PurchaseExpenseFilterDto } from '../dto/filters/purchase-expense-filter.dto';
import { dateRangeSql, toLike } from '../utils/filter.util';

@Injectable()
export class PurchaseExpenseRepository {
  private readonly inventoryDb = process.env.INVENTORY_DB_NAME;
  private readonly userDb = process.env.USER_DB_NAME;

  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
  ) {}

  async findPurchaseExpenses(
    companyKey?: number,
    filters: PurchaseExpenseFilterDto = {},
  ): Promise<any[]> {
    let sql = `
      SELECT
        pe.expense_id,
        pe.account_type,
        pe.active,
        pe.amount,
        pe.cheque_amount,
        pe.cheque_number,
        pe.company_key,
        pe.container_no,
        DATE_FORMAT(pe.date, '%Y-%m-%d') AS date,
        pe.invoice_number,
        pe.invoice_or_voucher_number,
        pe.is_reimbursement_claim,
        pe.payment_method,
        pe.remarks,
        pe.supporting_accounts_key,
        pe.transport_mode,
        pe.currency_key,
        pe.parameter_keys,
        pe.user_id,
        pe.bank_key,
        sa.name AS supporting_account_name,
        cm.currency_code,
        bm.bank_name,

        /*
        * DO NOT derive accounting status from payment_method.
        *
        * The service layer will determine:
        *   - NOT_BOOKED
        *   - EXPENSE_BOOKED
        *   - POSTED
        *   - PAID
        */
        NULL AS status,

        CASE
          WHEN pe.is_reimbursement_claim = 1 THEN 'Reimbursable'
          ELSE 'Normal'
        END AS reimbursement_status,

        CASE
          WHEN pe.is_reimbursement_claim = 1 THEN pe.amount
          ELSE 0
        END AS reimbursable_amount

      FROM ${this.inventoryDb}.purchase_expense pe

      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
        ON sa.supporting_accounts_key = pe.supporting_accounts_key

      LEFT JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = pe.currency_key
      AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0

      LEFT JOIN \`${this.userDb}\`.bank_master bm
        ON bm.bank_key = pe.bank_key

      WHERE CAST(IFNULL(pe.reflect_in_account, 0) AS UNSIGNED) = 1
        AND (pe.active = 1 OR pe.active IS NULL)
        AND (
          pe.payment_method IS NULL
          OR UPPER(TRIM(pe.payment_method)) <> 'CASH'
        )
    `;

    const params: any[] = [];

    if (companyKey != null) {
      sql += ` AND pe.company_key = ?`;
      params.push(companyKey);
    }

    sql += this.buildExpenseFilterSql(filters, params);

    if (filters.payment_method) {
      sql += ` AND UPPER(TRIM(pe.payment_method)) = UPPER(?)`;
      params.push(filters.payment_method.trim());
    }

    if (filters.bank_key) {
      sql += ` AND pe.bank_key = ?`;
      params.push(Number(filters.bank_key));
    }

    sql += `
      ORDER BY pe.date DESC, pe.expense_id DESC
    `;

    return this.inventoryDataSource.query(sql, params);
  }

  async findCashPurchaseExpenses(
    companyKey?: number,
    filters: ExpenseAttributeFilterDto = {},
  ): Promise<any[]> {
    let sql = `
      SELECT
        pe.expense_id,
        pe.account_type,
        pe.active,
        pe.amount,
        pe.cheque_amount,
        pe.cheque_number,
        pe.company_key,
        pe.container_no,
        DATE_FORMAT(pe.date, '%Y-%m-%d') AS date,
        pe.invoice_number,
        pe.invoice_or_voucher_number,
        pe.is_reimbursement_claim,
        pe.payment_method,
        pe.remarks,
        pe.supporting_accounts_key,
        pe.transport_mode,
        pe.currency_key,
        pe.parameter_keys,
        pe.user_id,
        pe.bank_key,
        sa.name AS supporting_account_name,
        cm.currency_code,
        bm.bank_name,

        -- Payee bank details (bank_details -> SUPPORTING-ACCOUNTS)
        bd.bank_details_key,
        bd.account_holder_name AS payee_account_holder,
        bd.account_number      AS payee_account_number,
        bd.bank_branch_name    AS payee_bank_branch,
        bd.swift_code          AS payee_swift_code,
        bd.iban_code           AS payee_iban_code,
        bd.bank_currency       AS payee_bank_currency,
        bdbm.bank_name         AS payee_bank_name,

        -- Parameter names (parameter_keys holds comma-separated landing_price_key values)
        (
          SELECT GROUP_CONCAT(lp.parameter_details SEPARATOR ', ')
          FROM ${this.inventoryDb}.landing_price_param lp
          WHERE FIND_IN_SET(lp.landing_price_key, REPLACE(pe.parameter_keys, ' ', ''))
        ) AS parameter_names,

        NULL AS status,

        CASE
          WHEN pe.is_reimbursement_claim = 1 THEN 'Reimbursable'
          ELSE 'Normal'
        END AS reimbursement_status,

        CASE
          WHEN pe.is_reimbursement_claim = 1 THEN pe.amount
          ELSE 0
        END AS reimbursable_amount

      FROM ${this.inventoryDb}.purchase_expense pe

      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
        ON sa.supporting_accounts_key = pe.supporting_accounts_key

      LEFT JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = pe.currency_key
      AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0

      LEFT JOIN \`${this.userDb}\`.bank_master bm
        ON bm.bank_key = pe.bank_key

      -- One bank row per supporting account: active, primary first, newest next
      LEFT JOIN ${this.inventoryDb}.bank_details bd
        ON bd.bank_details_key = (
          SELECT bd2.bank_details_key
          FROM ${this.inventoryDb}.bank_details bd2
          WHERE bd2.module_key  = sa.supporting_accounts_key
            AND bd2.module_name = 'SUPPORTING-ACCOUNTS'
            AND CAST(IFNULL(bd2.active_status, 1) AS UNSIGNED) = 1
          ORDER BY CAST(IFNULL(bd2.is_primary, 0) AS UNSIGNED) DESC,
                  bd2.bank_details_key DESC
          LIMIT 1
        )

      LEFT JOIN \`${this.userDb}\`.bank_master bdbm
        ON bdbm.bank_key = bd.bank_key

      WHERE CAST(IFNULL(pe.reflect_in_account, 0) AS UNSIGNED) = 1
        AND (pe.active = 1 OR pe.active IS NULL)
        AND UPPER(TRIM(pe.payment_method)) = 'CASH'
    `;

    const params: any[] = [];

    if (companyKey != null) {
      sql += ` AND pe.company_key = ?`;
      params.push(companyKey);
    }

    sql += this.buildExpenseFilterSql(filters, params, true);

    sql += `
      ORDER BY pe.date DESC, pe.expense_id DESC
    `;

    return this.inventoryDataSource.query(sql, params);
  }

  /**
   * WHERE conditions shared by the Bank / Cheque and Cash lists.
   * Needs the `pe`, `sa` and `bm` aliases.
   */
  private buildExpenseFilterSql(
    filters: ExpenseAttributeFilterDto,
    params: any[],
    includeParameterSearch = false,
  ): string {
    let sql = dateRangeSql('pe.date', filters.date_from, filters.date_to, params);

    if (filters.account_type) {
      sql += ` AND TRIM(pe.account_type) = ?`;
      params.push(filters.account_type.trim());
    }

    if (filters.supporting_account_key) {
      sql += ` AND pe.supporting_accounts_key = ?`;
      params.push(filters.supporting_account_key);
    }

    if (filters.transport_mode) {
      sql += ` AND UPPER(TRIM(pe.transport_mode)) = UPPER(?)`;
      params.push(filters.transport_mode.trim());
    }

    if (filters.reimbursement) {
      sql += ` AND CAST(IFNULL(pe.is_reimbursement_claim, 0) AS UNSIGNED) = ?`;
      params.push(filters.reimbursement === 'YES' ? 1 : 0);
    }

    if (filters.search?.trim()) {
      const columns = [
        'pe.invoice_number',
        'pe.invoice_or_voucher_number',
        'pe.container_no',
        'pe.cheque_number',
        'pe.remarks',
        'pe.payment_method',
        'pe.account_type',
        'sa.name',
        'bm.bank_name',
      ];
      const like = toLike(filters.search);
      const conditions = columns.map((column) => `${column} LIKE ?`);
      params.push(...columns.map(() => like));

      if (includeParameterSearch) {
        conditions.push(`EXISTS (
          SELECT 1
          FROM ${this.inventoryDb}.landing_price_param lps
          WHERE FIND_IN_SET(lps.landing_price_key, REPLACE(pe.parameter_keys, ' ', ''))
            AND lps.parameter_details LIKE ?
        )`);
        params.push(like);
      }

      sql += ` AND (${conditions.join(' OR ')})`;
    }

    return sql;
  }

  /** Distinct values that actually exist, for the filter dropdowns. */
  async findFilterOptions(companyKey?: number) {
    const params: any[] = [];
    let where = `
      WHERE CAST(IFNULL(pe.reflect_in_account, 0) AS UNSIGNED) = 1
        AND (pe.active = 1 OR pe.active IS NULL)
    `;
    if (companyKey != null) {
      where += ` AND pe.company_key = ?`;
      params.push(companyKey);
    }
    const from = `FROM ${this.inventoryDb}.purchase_expense pe`;

    const distinct = (column: string, extra = '') =>
      this.inventoryDataSource.query(
        `SELECT DISTINCT TRIM(${column}) AS value ${from} ${where}
         AND TRIM(IFNULL(${column}, '')) <> '' ${extra}
         ORDER BY value`,
        params,
      );

    const [accountTypes, transportModes, paymentMethods, supportingAccounts, currencies, banks] =
      await Promise.all([
        distinct('pe.account_type'),
        distinct('pe.transport_mode'),
        distinct('pe.payment_method', `AND UPPER(TRIM(pe.payment_method)) <> 'CASH'`),
        this.inventoryDataSource.query(
          `SELECT DISTINCT sa.supporting_accounts_key AS value, sa.name AS label
           ${from}
           INNER JOIN ${this.inventoryDb}.supporting_accounts sa
             ON sa.supporting_accounts_key = pe.supporting_accounts_key
           ${where}
           ORDER BY label`,
          params,
        ),
        this.inventoryDataSource.query(
          `SELECT DISTINCT UPPER(TRIM(cm.currency_code)) AS value
           ${from}
           INNER JOIN \`${this.userDb}\`.currency_master cm
             ON cm.currency_key = pe.currency_key
            AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
           ${where}
           ORDER BY value`,
          params,
        ),
        this.inventoryDataSource.query(
          `SELECT DISTINCT bm.bank_key AS value, bm.bank_name AS label
           ${from}
           INNER JOIN \`${this.userDb}\`.bank_master bm
             ON bm.bank_key = pe.bank_key
           ${where}
           ORDER BY label`,
          params,
        ),
      ]);

    const values = (rows: any[]): string[] => rows.map((r) => String(r.value));
    const pairs = (rows: any[]) =>
      rows.map((r) => ({
        value: String(r.value),
        label: String(r.label ?? r.value),
      }));

    return {
      accountTypes: values(accountTypes),
      transportModes: values(transportModes),
      paymentMethods: values(paymentMethods),
      currencies: values(currencies),
      supportingAccounts: pairs(supportingAccounts),
      banks: pairs(banks),
    };
  }

  async findById(expenseId: number): Promise<any | null> {
    const sql = `
      SELECT
        pe.*,
        sa.name AS supporting_account_name,
        cm.currency_code,
        bm.bank_name,
        CASE
          WHEN pe.is_reimbursement_claim = 1 THEN 'Reimbursable'
          ELSE 'Normal'
        END AS reimbursement_status,
        CASE
          WHEN pe.is_reimbursement_claim = 1 THEN pe.amount
          ELSE 0
        END AS reimbursable_amount
      FROM ${this.inventoryDb}.purchase_expense pe
      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
        ON sa.supporting_accounts_key = pe.supporting_accounts_key
      LEFT JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = pe.currency_key
       AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      LEFT JOIN \`${this.userDb}\`.bank_master bm
        ON bm.bank_key = pe.bank_key
      WHERE pe.expense_id = ?
        AND CAST(IFNULL(pe.reflect_in_account, 0) AS UNSIGNED) = 1
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [expenseId]);
    return rows[0] ?? null;
  }

  async markAccountingBooked(expenseId: number, voucherNumber: string): Promise<void> {
    await this.inventoryDataSource.query(
      `
      UPDATE ${this.inventoryDb}.purchase_expense
      SET accounting_posted = 1,
          accounting_status = 'EXPENSE_BOOKED',
          accounting_voucher_number = ?,
          accounting_posted_at = NOW()
      WHERE expense_id = ?
      `,
      [voucherNumber, expenseId],
    );
  }

  async markPaymentPosted(expenseId: number, voucherNumber: string): Promise<void> {
    await this.inventoryDataSource.query(
      `
      UPDATE ${this.inventoryDb}.purchase_expense
      SET accounting_status = 'PAID',
          payment_voucher_number = ?,
          payment_posted_at = NOW()
      WHERE expense_id = ?
      `,
      [voucherNumber, expenseId],
    );
  }

  async findExonerationsByContainers(
    containerNos: string[],
  ): Promise<any[]> {
    const unique = [
      ...new Set(
        containerNos.map((c) => String(c ?? '').trim()).filter(Boolean),
      ),
    ];
    if (!unique.length) return [];

    const placeholders = unique.map(() => '?').join(',');
    const sql = `
      SELECT
        ex.exonaration_id,
        ex.amount,
        ex.check_no,
        ex.company_key,
        TRIM(ex.container_number) AS container_number,
        ex.date,
        ex.penalty_amount,
        ex.penalty_check_no,
        ex.penalty_date,
        ex.is_active,
        ex.exoneration_expiry_date
      FROM ${this.inventoryDb}.exonaration ex
      WHERE TRIM(ex.container_number) IN (${placeholders})
        AND (ex.is_active = 1 OR ex.is_active IS NULL)
      ORDER BY ex.date DESC, ex.exonaration_id DESC
    `;
    return this.inventoryDataSource.query(sql, unique);
  }

  async findExonerations(
    companyKey?: number,
    filters: BaseListFilterDto = {},
  ): Promise<any[]> {
    let sql = `
      SELECT
        ex.exonaration_id,
        ex.amount,
        ex.check_no,
        ex.company_key,
        TRIM(ex.container_number) AS container_number,
        DATE_FORMAT(ex.date, '%Y-%m-%d') AS date,
        ex.penalty_amount,
        ex.penalty_check_no,
        ex.penalty_date,
        ex.is_active,
        ex.exoneration_expiry_date
      FROM ${this.inventoryDb}.exonaration ex
      WHERE (ex.is_active = 1 OR ex.is_active IS NULL)
    `;
    const params: any[] = [];
    if (companyKey != null) {
      sql += ` AND ex.company_key = ?`;
      params.push(companyKey);
    }
    sql += dateRangeSql('ex.date', filters.date_from, filters.date_to, params);
    if (filters.search?.trim()) {
      const like = toLike(filters.search);
      sql += ` AND (
        ex.check_no LIKE ?
        OR ex.penalty_check_no LIKE ?
        OR ex.container_number LIKE ?
        OR CONCAT('EXO-', COALESCE(NULLIF(ex.check_no, ''), ex.exonaration_id)) LIKE ?
        OR 'Exoneration' LIKE ?
      )`;
      params.push(like, like, like, like, like);
    }
    sql += ` ORDER BY ex.date DESC, ex.exonaration_id DESC`;
    return this.inventoryDataSource.query(sql, params);
  }
}