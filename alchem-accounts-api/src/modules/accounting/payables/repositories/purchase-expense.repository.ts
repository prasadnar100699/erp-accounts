// src/modules/accounting/payables/repositories/purchase-expense.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class PurchaseExpenseRepository {
  private readonly inventoryDb = process.env.INVENTORY_DB_NAME;
  private readonly userDb = process.env.USER_DB_NAME;

  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
  ) {}

  async findPurchaseExpenses(companyKey?: number): Promise<any[]> {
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
        pe.date,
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

      WHERE (pe.active = 1 OR pe.active IS NULL)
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

    sql += `
      ORDER BY pe.date DESC, pe.expense_id DESC
    `;

    return this.inventoryDataSource.query(sql, params);
  }

  async findCashPurchaseExpenses(companyKey?: number): Promise<any[]> {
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
        pe.date,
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

      WHERE (pe.active = 1 OR pe.active IS NULL)
        AND UPPER(TRIM(pe.payment_method)) = 'CASH'
    `;

    const params: any[] = [];

    if (companyKey != null) {
      sql += ` AND pe.company_key = ?`;
      params.push(companyKey);
    }

    sql += `
      ORDER BY pe.date DESC, pe.expense_id DESC
    `;

    return this.inventoryDataSource.query(sql, params);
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
  
  async findExonerations(companyKey?: number): Promise<any[]> {
    let sql = `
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
      WHERE (ex.is_active = 1 OR ex.is_active IS NULL)
    `;
    const params: any[] = [];
    if (companyKey != null) {
      sql += ` AND ex.company_key = ?`;
      params.push(companyKey);
    }
    sql += ` ORDER BY ex.date DESC, ex.exonaration_id DESC`;
    return this.inventoryDataSource.query(sql, params);
  }
}