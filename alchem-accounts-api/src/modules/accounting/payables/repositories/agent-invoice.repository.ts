// src/modules/accounting/expenses/repositories/agent-invoice.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class AgentInvoiceRepository {
  private readonly inventoryDb = process.env.INVENTORY_DB_NAME;
  private readonly userDb = process.env.USER_DB_NAME;

  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
  ) {}

  async findAgentInvoices(): Promise<any[]> {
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
          p.bank_key,
          bm.bank_name,
          p.forwarding_agent_key,
          p.tax_amount,
          p.currency_key,
          p.created_at,
          p.updated_at,
          c.gross_amount AS invoice_amount,
          c.commercial_invoice_key,
          sa.name AS agent_name,
          sa.supporting_account_type AS transaction_type,
          cm.currency_code,
          GROUP_CONCAT(DISTINCT sm.supplier_name SEPARATOR ', ') AS supplier_name
      FROM ${this.inventoryDb}.payment_waiting_list p
      LEFT JOIN ${this.inventoryDb}.commercial_invoice c
          ON c.invoice_number = p.invoice_number
      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
          ON sa.supporting_accounts_key = p.forwarding_agent_key
      LEFT JOIN ${this.userDb}.currency_master cm
          ON cm.currency_key = sa.currency_key
      LEFT JOIN ${this.inventoryDb}.forwarding_agent_payment fap
          ON fap.forwarding_agent_key = p.forwarding_agent_key
      LEFT JOIN ${this.inventoryDb}.supplier_master sm
          ON FIND_IN_SET(sm.supplier_key, fap.supplier_keys)
      LEFT JOIN ${this.userDb}.bank_master bm
          ON bm.bank_key = p.bank_key
      WHERE p.against_type = 'AGENT_INVOICE'
      AND (
          CAST(p.deleted AS UNSIGNED) = 0
          OR p.deleted IS NULL
      )
      GROUP BY p.payment_waiting_id
      ORDER BY p.invoice_date DESC, p.payment_waiting_id DESC
    `;
    return this.inventoryDataSource.query(sql);
  }

  async findAgentInvoiceRaw(paymentWaitingId: number): Promise<any | null> {
    // NOTE: assumes `forwarding_agent_payment` has columns `description`,
    // `type`, `payment_date`, `shipment_details_key`, `supplier_keys` — the
    // same table/alias (`fap`) findAgentInvoices() already joins on for
    // supplier_name. Verify with `DESC forwarding_agent_payment` and adjust
    // the fap.* column names below if they differ.
    const sql = `
      SELECT
          pwl.*,
          bm.bank_name,
          sa.name AS agent_name,
          sa.supporting_account_type AS transaction_type,
          cm.currency_code,
          fap.description        AS fap_description,
          fap.type                AS fap_type,
          fap.payment_date        AS fap_payment_date,
          fap.shipment_details_key AS fap_shipment_details_key,
          fap.supplier_keys        AS fap_supplier_keys
      FROM ${this.inventoryDb}.payment_waiting_list pwl
      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
          ON sa.supporting_accounts_key = pwl.forwarding_agent_key
      LEFT JOIN ${this.userDb}.currency_master cm
          ON cm.currency_key = sa.currency_key
      LEFT JOIN ${this.userDb}.bank_master bm
          ON bm.bank_key = pwl.bank_key
      LEFT JOIN ${this.inventoryDb}.forwarding_agent_payment fap
          ON fap.forwarding_agent_key = pwl.forwarding_agent_key
      WHERE pwl.payment_waiting_id = ?
      AND pwl.against_type = 'AGENT_INVOICE'
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [paymentWaitingId]);
    return rows[0] ?? null;
  }

  async findCommercialInvoiceByNumber(invoiceNumber: string): Promise<any | null> {
    const sql = `
      SELECT * FROM ${this.inventoryDb}.commercial_invoice
      WHERE invoice_number = ? LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [invoiceNumber]);
    return rows[0] ?? null;
  }

  async findCommercialInvoiceItems(commercialInvoiceKey: number): Promise<any[]> {
    const sql = `
      SELECT * FROM ${this.inventoryDb}.commercial_invoice_details
      WHERE commercial_invoice_key = ?
      ORDER BY comm_inv_details_key
    `;
    return this.inventoryDataSource.query(sql, [commercialInvoiceKey]);
  }

  async findPaymentWaitingById(paymentWaitingId: number): Promise<any | null> {
    const sql = `
      SELECT * FROM ${this.inventoryDb}.payment_waiting_list
      WHERE payment_waiting_id = ? AND against_type = 'AGENT_INVOICE'
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [paymentWaitingId]);
    return rows[0] ?? null;
  }

  async findAgentCurrencyCode(agentKey: number): Promise<string | null> {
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

  async findAccountedInvoice(paymentWaitingId: number): Promise<any | null> {
    const sql = `
      SELECT payment_waiting_id AS id, payment_status AS status, invoice_number AS voucher_number
      FROM ${this.inventoryDb}.payment_waiting_list
      WHERE payment_waiting_id = ?
      AND payment_status = 'ACCOUNTED'
      LIMIT 1
    `;
    const rows = await this.inventoryDataSource.query(sql, [paymentWaitingId]);
    return rows[0] ?? null;
  }

  async markInvoiceAsAccounted(paymentWaitingId: number): Promise<void> {
    const sql = `
      UPDATE ${this.inventoryDb}.payment_waiting_list
      SET payment_status = 'ACCOUNTED', updated_at = NOW()
      WHERE payment_waiting_id = ?
    `;
    await this.inventoryDataSource.query(sql, [paymentWaitingId]);
  }
}