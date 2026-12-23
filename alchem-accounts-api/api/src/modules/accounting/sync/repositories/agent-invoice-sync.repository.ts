// src/modules/accounting/sync/repositories/agent-invoice-sync.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class AgentInvoiceSyncRepository {
  private readonly logger = new Logger(AgentInvoiceSyncRepository.name);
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
   * Pending agent invoices ready to post (APPROVED, not yet ACCOUNTED).
   * Currency resolved via PWL / supporting_accounts → currency_master
   * (FX rate enriched later in AgentInvoiceSyncService).
   */
  async getPendingQueue(): Promise<any[]> {
    const sql = `
      SELECT
          p.payment_waiting_id,
          p.against_type,
          p.amount_need_to_pay,
          p.company_key,
          p.invoice_date,
          p.invoice_number,
          p.order_for,
          p.partial_paid_amount,
          p.remark,
          p.status,
          p.total_amount,
          p.payment_status,
          p.forwarding_agent_key,
          p.tax_amount,
          p.currency_key AS pwl_currency_key,
          p.created_at,
          p.updated_at,
          c.gross_amount AS invoice_amount,
          c.commercial_invoice_key,
          sa.name AS agent_name,
          sa.supporting_account_type AS transaction_type,
          sa.currency_key AS agent_currency_key,
          COALESCE(
            UPPER(TRIM(cm_pwl.currency_code)),
            UPPER(TRIM(cm_sa.currency_code))
          ) AS currency_code
      FROM ${this.inventoryDb}.payment_waiting_list p
      LEFT JOIN ${this.inventoryDb}.commercial_invoice c
          ON c.invoice_number = p.invoice_number
      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
          ON sa.supporting_accounts_key = p.forwarding_agent_key
      LEFT JOIN \`${this.userDb}\`.currency_master cm_sa
          ON cm_sa.currency_key = sa.currency_key
          AND (CAST(IFNULL(cm_sa.delete_flag, 0) AS UNSIGNED) = 0)
      LEFT JOIN \`${this.userDb}\`.currency_master cm_pwl
          ON cm_pwl.currency_key = p.currency_key
          AND (CAST(IFNULL(cm_pwl.delete_flag, 0) AS UNSIGNED) = 0)
      WHERE p.against_type = 'AGENT_INVOICE'
          AND (CAST(p.deleted AS UNSIGNED) = 0 OR p.deleted IS NULL)
          AND p.status = 'APPROVED'
          AND IFNULL(p.payment_status, '') <> 'ACCOUNTED'
      ORDER BY p.invoice_date DESC, p.payment_waiting_id DESC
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

  async findById(paymentWaitingId: number): Promise<any | null> {
    const sql = `
      SELECT
          pwl.*,
          sa.name AS agent_name,
          sa.supporting_account_type AS transaction_type,
          sa.currency_key AS agent_currency_key,
          COALESCE(
            UPPER(TRIM(cm_pwl.currency_code)),
            UPPER(TRIM(cm_sa.currency_code))
          ) AS currency_code
      FROM ${this.inventoryDb}.payment_waiting_list pwl
      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
          ON sa.supporting_accounts_key = pwl.forwarding_agent_key
      LEFT JOIN \`${this.userDb}\`.currency_master cm_sa
          ON cm_sa.currency_key = sa.currency_key
          AND (CAST(IFNULL(cm_sa.delete_flag, 0) AS UNSIGNED) = 0)
      LEFT JOIN \`${this.userDb}\`.currency_master cm_pwl
          ON cm_pwl.currency_key = pwl.currency_key
          AND (CAST(IFNULL(cm_pwl.delete_flag, 0) AS UNSIGNED) = 0)
      WHERE pwl.payment_waiting_id = ?
        AND pwl.against_type = 'AGENT_INVOICE'
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [paymentWaitingId]);
    if (!rows[0]) return null;
    const row = rows[0];
    return {
      ...row,
      currency_code: row.currency_code
        ? String(row.currency_code).trim().toUpperCase()
        : null,
    };
  }

  /**
   * Prefer payment_waiting_list.currency_key, else supporting_accounts.currency_key.
   * Returns null when unresolved (caller falls back to company local currency).
   */
  async getInvoiceCurrency(paymentWaitingId: number): Promise<string | null> {
    const sql = `
      SELECT
          COALESCE(
            UPPER(TRIM(cm_pwl.currency_code)),
            UPPER(TRIM(cm_sa.currency_code))
          ) AS currency_code
      FROM ${this.inventoryDb}.payment_waiting_list pwl
      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
          ON sa.supporting_accounts_key = pwl.forwarding_agent_key
      LEFT JOIN \`${this.userDb}\`.currency_master cm_sa
          ON cm_sa.currency_key = sa.currency_key
          AND (CAST(IFNULL(cm_sa.delete_flag, 0) AS UNSIGNED) = 0)
      LEFT JOIN \`${this.userDb}\`.currency_master cm_pwl
          ON cm_pwl.currency_key = pwl.currency_key
          AND (CAST(IFNULL(cm_pwl.delete_flag, 0) AS UNSIGNED) = 0)
      WHERE pwl.payment_waiting_id = ?
        AND pwl.against_type = 'AGENT_INVOICE'
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [paymentWaitingId]);
    const code = rows[0]?.currency_code;
    if (!code) {
      this.logger.warn(
        `No currency resolved for agent invoice payment_waiting_id=${paymentWaitingId}; caller will use company local currency.`,
      );
      return null;
    }
    return String(code).trim().toUpperCase();
  }

  async findCurrencyCode(agentKey: number): Promise<string | null> {
    const sql = `
      SELECT UPPER(TRIM(cm.currency_code)) AS currency_code
      FROM ${this.inventoryDb}.supporting_accounts sa
      LEFT JOIN \`${this.userDb}\`.currency_master cm
          ON cm.currency_key = sa.currency_key
          AND (CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0)
      WHERE sa.supporting_accounts_key = ?
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [agentKey]);
    const code = rows[0]?.currency_code;
    return code ? String(code).trim().toUpperCase() : null;
  }

  async markAsAccounted(paymentWaitingId: number): Promise<void> {
    await this.inventoryDataSource.query(
      `
      UPDATE ${this.inventoryDb}.payment_waiting_list
      SET payment_status = 'ACCOUNTED', updated_at = NOW()
      WHERE payment_waiting_id = ?
      `,
      [paymentWaitingId],
    );
  }

  async getPendingCount(): Promise<number> {
    const rows = await this.inventoryDataSource.query(
      `
      SELECT COUNT(*) AS total
      FROM ${this.inventoryDb}.payment_waiting_list p
      WHERE p.against_type = 'AGENT_INVOICE'
        AND (CAST(p.deleted AS UNSIGNED) = 0 OR p.deleted IS NULL)
        AND p.status = 'APPROVED'
        AND IFNULL(p.payment_status, '') <> 'ACCOUNTED'
      `,
    );
    return Number(rows[0]?.total ?? 0);
  }
}