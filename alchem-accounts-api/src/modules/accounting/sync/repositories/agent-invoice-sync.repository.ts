// src/modules/accounting/sync/repositories/agent-invoice-sync.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class AgentInvoiceSyncRepository {
  private readonly logger = new Logger(AgentInvoiceSyncRepository.name);
  private readonly inventoryDb = process.env.INVENTORY_DB_NAME;
  private readonly userDb = process.env.USER_DB_NAME;

  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
  ) {}

  /** Pending agent invoices ready to post (not yet ACCOUNTED). */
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
          p.currency_key,
          p.created_at,
          p.updated_at,
          c.gross_amount AS invoice_amount,
          c.commercial_invoice_key,
          sa.name AS agent_name,
          sa.supporting_account_type AS transaction_type,
          cm.currency_code
      FROM ${this.inventoryDb}.payment_waiting_list p
      LEFT JOIN ${this.inventoryDb}.commercial_invoice c
          ON c.invoice_number = p.invoice_number
      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
          ON sa.supporting_accounts_key = p.forwarding_agent_key
      LEFT JOIN ${this.userDb}.currency_master cm
          ON cm.currency_key = sa.currency_key
      WHERE p.against_type = 'AGENT_INVOICE'
          AND (CAST(p.deleted AS UNSIGNED) = 0 OR p.deleted IS NULL)
          AND p.status = 'APPROVED'
      ORDER BY p.invoice_date DESC, p.payment_waiting_id DESC
    `;
    return this.inventoryDataSource.query(sql);
  }

  async findById(paymentWaitingId: number): Promise<any | null> {
    const sql = `
      SELECT
          pwl.*,
          sa.name AS agent_name,
          sa.supporting_account_type AS transaction_type,
          cm.currency_code
      FROM ${this.inventoryDb}.payment_waiting_list pwl
      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
          ON sa.supporting_accounts_key = pwl.forwarding_agent_key
      LEFT JOIN ${this.userDb}.currency_master cm
          ON cm.currency_key = sa.currency_key
      WHERE pwl.payment_waiting_id = ?
        AND pwl.against_type = 'AGENT_INVOICE'
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [paymentWaitingId]);
    return rows[0] ?? null;
  }

  async findCurrencyCode(agentKey: number): Promise<string | null> {
    const sql = `
      SELECT cm.currency_code
      FROM ${this.inventoryDb}.supporting_accounts sa
      LEFT JOIN ${this.userDb}.currency_master cm
          ON cm.currency_key = sa.currency_key
      WHERE sa.supporting_accounts_key = ?
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [agentKey]);
    return rows[0]?.currency_code ?? null;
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
      `,
    );
    return Number(rows[0]?.total ?? 0);
  }
}