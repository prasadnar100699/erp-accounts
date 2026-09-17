// src/modules/accounting/sync/repositories/purchase-expense-sync.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class PurchaseExpenseSyncRepository {
  private readonly logger = new Logger(PurchaseExpenseSyncRepository.name);
  private readonly inventoryDb = process.env.INVENTORY_DB_NAME;
  private readonly userDb =
    process.env.USER_DB_NAME?.trim() ||
    process.env.USER_SERVICE_DB_NAME?.trim() ||
    'alchem_user_service';

  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
  ) {}

  /**
   * Pending purchase expenses ready to post.
   * We treat active = 1 and no accounting flag yet as pending.
   * (You can later add an `accounting_posted` / `payment_status` column if needed.)
   */
  async getPendingQueue(): Promise<any[]> {
    const sql = `
      SELECT
        pe.expense_id,
        pe.account_type,
        pe.active,
        pe.amount,
        pe.company_key,
        pe.container_no,
        pe.date AS invoice_date,
        pe.invoice_number,
        pe.invoice_or_voucher_number,
        pe.is_reimbursement_claim,
        pe.payment_method,
        pe.remarks,
        pe.supporting_accounts_key,
        pe.transport_mode,
        pe.currency_key,
        pe.bank_key,
        sa.name AS supporting_account_name,
        sa.supporting_account_type,
        cm.currency_code
      FROM ${this.inventoryDb}.purchase_expense pe
      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
        ON sa.supporting_accounts_key = pe.supporting_accounts_key
      LEFT JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = pe.currency_key
        AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE (pe.active = 1 OR pe.active IS NULL)
        -- Add your own filter when you introduce accounting_posted / payment_status
        -- AND IFNULL(pe.payment_status, '') <> 'ACCOUNTED'
      ORDER BY pe.date DESC, pe.expense_id DESC
    `;
    const rows = await this.inventoryDataSource.query(sql);
    return rows.map((row: any) => ({
      ...row,
      currency_code: row.currency_code
        ? String(row.currency_code).trim().toUpperCase()
        : null,
      local_currency: null,
      invoice_fx_rate: null,
      fx_rate_missing: false,
    }));
  }

  async findById(expenseId: number): Promise<any | null> {
    const sql = `
      SELECT
        pe.*,
        sa.name AS supporting_account_name,
        sa.supporting_account_type,
        cm.currency_code
      FROM ${this.inventoryDb}.purchase_expense pe
      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
        ON sa.supporting_accounts_key = pe.supporting_accounts_key
      LEFT JOIN \`${this.userDb}\`.currency_master cm
        ON cm.currency_key = pe.currency_key
        AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE pe.expense_id = ?
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [expenseId]);
    if (!rows[0]) return null;
    const row = rows[0];
    return {
      ...row,
      currency_code: row.currency_code
        ? String(row.currency_code).trim().toUpperCase()
        : null,
    };
  }

  async getPendingCount(): Promise<number> {
    const rows = await this.inventoryDataSource.query(
      `
      SELECT COUNT(*) AS total
      FROM ${this.inventoryDb}.purchase_expense pe
      WHERE (pe.active = 1 OR pe.active IS NULL)
      -- AND IFNULL(pe.payment_status, '') <> 'ACCOUNTED'
      `,
    );
    return Number(rows[0]?.total ?? 0);
  }

  // Optional: mark as accounted (add column later if you want)
  async markAsAccounted(expenseId: number): Promise<void> {
    // Example if you add a payment_status column:
    // await this.inventoryDataSource.query(
    //   `UPDATE ${this.inventoryDb}.purchase_expense
    //    SET payment_status = 'ACCOUNTED', updated_at = NOW()
    //    WHERE expense_id = ?`,
    //   [expenseId],
    // );
  }
}