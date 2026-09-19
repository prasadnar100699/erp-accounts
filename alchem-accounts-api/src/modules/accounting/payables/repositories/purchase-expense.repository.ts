// repositories/purchase-expense.repository.ts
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
    const inventoryDb = this.inventoryDb;
    const userDb = this.userDb;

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

        sa.name                     AS supporting_account_name,
        cm.currency_code,
        bm.bank_name,

        /* same style of calculated status you use for DMC */
        CASE
          WHEN pe.active = 0                     THEN 'CANCELLED'
          WHEN UPPER(TRIM(IFNULL(pe.payment_method,''))) = 'CASH' THEN 'CASH'
          ELSE 'POSTED'
        END AS status,

        /* reimbursable helper – mirrors the DMC CASE logic */
        CASE
          WHEN pe.is_reimbursement_claim = 1 THEN 'Reimbursable'
          ELSE 'Normal'
        END AS reimbursement_status

      FROM ${inventoryDb}.purchase_expense pe
      LEFT JOIN ${inventoryDb}.supporting_accounts sa
        ON sa.supporting_accounts_key = pe.supporting_accounts_key
      LEFT JOIN \`${userDb}\`.currency_master cm
        ON cm.currency_key = pe.currency_key
      AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      LEFT JOIN \`${userDb}\`.bank_master bm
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
    // identical structure, only the payment_method filter changes
    const inventoryDb = this.inventoryDb;
    const userDb = this.userDb;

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

        sa.name                     AS supporting_account_name,
        cm.currency_code,
        bm.bank_name,

        CASE
          WHEN pe.active = 0 THEN 'CANCELLED'
          ELSE 'CASH'
        END AS status,

        CASE
          WHEN pe.is_reimbursement_claim = 1 THEN 'Reimbursable'
          ELSE 'Normal'
        END AS reimbursement_status

      FROM ${inventoryDb}.purchase_expense pe
      LEFT JOIN ${inventoryDb}.supporting_accounts sa
        ON sa.supporting_accounts_key = pe.supporting_accounts_key
      LEFT JOIN \`${userDb}\`.currency_master cm
        ON cm.currency_key = pe.currency_key
      AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      LEFT JOIN \`${userDb}\`.bank_master bm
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
    const inventoryDb = this.inventoryDb;
    const userDb = this.userDb;

    const sql = `
      SELECT
        pe.*,
        sa.name AS supporting_account_name,
        cm.currency_code,
        bm.bank_name
      FROM ${inventoryDb}.purchase_expense pe
      LEFT JOIN ${inventoryDb}.supporting_accounts sa
        ON sa.supporting_accounts_key = pe.supporting_accounts_key
      LEFT JOIN \`${userDb}\`.currency_master cm
        ON cm.currency_key = pe.currency_key
        AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      LEFT JOIN \`${userDb}\`.bank_master bm
        ON bm.bank_key = pe.bank_key
      WHERE pe.expense_id = ?
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [expenseId]);
    return rows[0] ?? null;
  }

  async findPendingPurchaseExpenses(companyKey?: number): Promise<any[]> {
    const inventoryDb = this.inventoryDb;   // or process.env.INVENTORY_DB_NAME
    const userDb = this.userDb;             // or process.env.USER_DB_NAME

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
        pe.date                    AS invoice_date,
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

        sa.name                    AS supporting_account_name,
        cm.currency_code,
        bm.bank_name,

        /* status – same pattern as DMC */
        CASE
          WHEN pe.active = 0 THEN 'CANCELLED'
          WHEN UPPER(TRIM(IFNULL(pe.payment_method,''))) = 'CASH' THEN 'CASH'
          ELSE 'POSTED'
        END AS status,

        /* reimbursable – mirrors the DMC CASE you asked for */
        CASE
          WHEN pe.is_reimbursement_claim = 1 THEN 'Reimbursable'
          ELSE 'Normal'
        END AS reimbursement_status

      FROM ${inventoryDb}.purchase_expense pe
      LEFT JOIN ${inventoryDb}.supporting_accounts sa
        ON sa.supporting_accounts_key = pe.supporting_accounts_key
      LEFT JOIN \`${userDb}\`.currency_master cm
        ON cm.currency_key = pe.currency_key
      AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      LEFT JOIN \`${userDb}\`.bank_master bm
        ON bm.bank_key = pe.bank_key
      WHERE (pe.active = 1 OR pe.active IS NULL)
        /* only expenses that are not yet accounted / posted */
        /* (adjust the condition to whatever your sync module uses) */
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

}