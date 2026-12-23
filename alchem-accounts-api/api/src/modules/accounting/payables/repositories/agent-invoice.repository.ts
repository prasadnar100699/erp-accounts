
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

  /**
   * Agent invoice payment waiting list.
   *
   * IMPORTANT:
   * payment_waiting_list.bank_key is preserved as the selected bank
   * reference. It is resolved against bank_details below.
   *
   * The forwarding agent's own bank details are returned separately
   * and must not be used as the company's payment ledger.
   */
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

          -- Preserve the bank selected in payment_waiting_list.
          p.bank_key AS bank_key,

          -- Resolved company bank details.
          company_bd.bank_details_key AS company_bank_details_key,
          company_bd.bank_key AS bank_master_key,
          company_bm.bank_name AS bank_name,

          -- Forwarding agent's own bank details.
          agent_bd.bank_details_key AS agent_bank_details_key,
          agent_bd.account_holder_name,
          agent_bd.account_number,
          agent_bd.bank_branch_name,
          agent_bd.bank_currency,
          agent_bd.ifsc_code,
          agent_bd.swift_code,
          agent_bd.iban_code,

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

          GROUP_CONCAT(
            DISTINCT sm.supplier_name SEPARATOR ', '
          ) AS supplier_name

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

      -- Forwarding agent's own bank details.
      LEFT JOIN ${this.inventoryDb}.bank_details agent_bd
          ON agent_bd.bank_details_key = (
              SELECT bd2.bank_details_key
              FROM ${this.inventoryDb}.bank_details bd2
              WHERE bd2.module_key = p.forwarding_agent_key
                AND bd2.module_name = 'SUPPORTING-ACCOUNTS'
                AND bd2.company_key = p.company_key
                AND CAST(IFNULL(bd2.active_status, 1) AS UNSIGNED) = 1
              ORDER BY
                  CAST(IFNULL(bd2.is_primary, 0) AS UNSIGNED) DESC,
                  bd2.bank_details_key DESC
              LIMIT 1
          )

      -- Company's selected beneficiary bank.
      -- Match the stored payment_waiting_list bank reference first
      -- against bank_details_key, then bank_key for compatibility.
      LEFT JOIN ${this.inventoryDb}.bank_details company_bd
          ON company_bd.bank_details_key = (
              SELECT bd2.bank_details_key
              FROM ${this.inventoryDb}.bank_details bd2
              WHERE bd2.company_key = p.company_key
                AND bd2.module_key = 0
                AND bd2.module_name = 'BENEFICIARY'
                AND (
                    bd2.active_status = 1
                    OR bd2.active_status IS NULL
                )
                AND (
                    bd2.bank_details_key = p.bank_key
                    OR bd2.bank_key = p.bank_key
                )
              ORDER BY
                  CASE
                      WHEN bd2.bank_details_key = p.bank_key THEN 0
                      ELSE 1
                  END,
                  CAST(IFNULL(bd2.is_primary, 0) AS UNSIGNED) DESC,
                  bd2.bank_details_key ASC
              LIMIT 1
          )

      LEFT JOIN ${this.userDb}.bank_master company_bm
          ON company_bm.bank_key = company_bd.bank_key

      WHERE p.against_type = 'AGENT_INVOICE'
        AND (
            CAST(p.deleted AS UNSIGNED) = 0
            OR p.deleted IS NULL
        )

      GROUP BY p.payment_waiting_id

      ORDER BY
          p.invoice_date DESC,
          p.payment_waiting_id DESC
    `;

    return this.inventoryDataSource.query(sql);
  }

  async findAgentInvoiceRaw(
    paymentWaitingId: number,
  ): Promise<any | null> {
    const sql = `
      SELECT
          pwl.*,

          -- Selected company bank.
          company_bd.bank_details_key AS company_bank_details_key,
          company_bd.bank_key AS bank_master_key,
          company_bm.bank_name AS bank_name,

          -- Forwarding agent's own bank details.
          agent_bd.bank_details_key AS agent_bank_details_key,
          agent_bd.account_holder_name,
          agent_bd.account_number,
          agent_bd.bank_branch_name,
          agent_bd.bank_currency,
          agent_bd.ifsc_code,
          agent_bd.swift_code,
          agent_bd.iban_code,

          sa.name AS agent_name,
          sa.supporting_account_type AS transaction_type,

          cm.currency_code,

          fap.description AS fap_description,
          fap.type AS fap_type,
          fap.payment_date AS fap_payment_date,
          fap.shipment_details_key AS fap_shipment_details_key,
          fap.supplier_keys AS fap_supplier_keys

      FROM ${this.inventoryDb}.payment_waiting_list pwl

      LEFT JOIN ${this.inventoryDb}.supporting_accounts sa
          ON sa.supporting_accounts_key = pwl.forwarding_agent_key

      LEFT JOIN ${this.userDb}.currency_master cm
          ON cm.currency_key = sa.currency_key

      -- Forwarding agent's own bank details.
      LEFT JOIN ${this.inventoryDb}.bank_details agent_bd
          ON agent_bd.bank_details_key = (
              SELECT bd2.bank_details_key
              FROM ${this.inventoryDb}.bank_details bd2
              WHERE bd2.module_key = pwl.forwarding_agent_key
                AND bd2.module_name = 'SUPPORTING-ACCOUNTS'
                AND bd2.company_key = pwl.company_key
                AND CAST(IFNULL(bd2.active_status, 1) AS UNSIGNED) = 1
              ORDER BY
                  CAST(IFNULL(bd2.is_primary, 0) AS UNSIGNED) DESC,
                  bd2.bank_details_key DESC
              LIMIT 1
          )

      -- Resolve the company bank selected on the waiting-list row.
      LEFT JOIN ${this.inventoryDb}.bank_details company_bd
          ON company_bd.bank_details_key = (
              SELECT bd2.bank_details_key
              FROM ${this.inventoryDb}.bank_details bd2
              WHERE bd2.company_key = pwl.company_key
                AND bd2.module_key = 0
                AND bd2.module_name = 'BENEFICIARY'
                AND (
                    bd2.active_status = 1
                    OR bd2.active_status IS NULL
                )
                AND (
                    bd2.bank_details_key = pwl.bank_key
                    OR bd2.bank_key = pwl.bank_key
                )
              ORDER BY
                  CASE
                      WHEN bd2.bank_details_key = pwl.bank_key THEN 0
                      ELSE 1
                  END,
                  CAST(IFNULL(bd2.is_primary, 0) AS UNSIGNED) DESC,
                  bd2.bank_details_key ASC
              LIMIT 1
          )

      LEFT JOIN ${this.userDb}.bank_master company_bm
          ON company_bm.bank_key = company_bd.bank_key

      LEFT JOIN ${this.inventoryDb}.forwarding_agent_payment fap
          ON fap.forwarding_agent_key = pwl.forwarding_agent_key

      WHERE pwl.payment_waiting_id = ?
        AND pwl.against_type = 'AGENT_INVOICE'

      LIMIT 1
    `;

    const rows = await this.inventoryDataSource.query(sql, [
      paymentWaitingId,
    ]);

    return rows[0] ?? null;
  }

  async findCommercialInvoiceByNumber(
    invoiceNumber: string,
  ): Promise<any | null> {
    const sql = `
      SELECT *
      FROM ${this.inventoryDb}.commercial_invoice
      WHERE invoice_number = ?
      LIMIT 1
    `;

    const rows = await this.inventoryDataSource.query(sql, [
      invoiceNumber,
    ]);

    return rows[0] ?? null;
  }

  async findCommercialInvoiceItems(
    commercialInvoiceKey: number,
  ): Promise<any[]> {
    const sql = `
      SELECT *
      FROM ${this.inventoryDb}.commercial_invoice_details
      WHERE commercial_invoice_key = ?
      ORDER BY comm_inv_details_key
    `;

    return this.inventoryDataSource.query(sql, [
      commercialInvoiceKey,
    ]);
  }

  async findPaymentWaitingById(
    paymentWaitingId: number,
  ): Promise<any | null> {
    const sql = `
      SELECT *
      FROM ${this.inventoryDb}.payment_waiting_list
      WHERE payment_waiting_id = ?
        AND against_type = 'AGENT_INVOICE'
      LIMIT 1
    `;

    const rows = await this.inventoryDataSource.query(sql, [
      paymentWaitingId,
    ]);

    return rows[0] ?? null;
  }

  async findAgentCurrencyCode(
    agentKey: number,
  ): Promise<string | null> {
    const sql = `
      SELECT cm.currency_code
      FROM ${this.inventoryDb}.supporting_accounts sa
      LEFT JOIN ${this.userDb}.currency_master cm
          ON cm.currency_key = sa.currency_key
      WHERE sa.supporting_accounts_key = ?
      LIMIT 1
    `;

    const rows = await this.inventoryDataSource.query(sql, [
      agentKey,
    ]);

    return rows[0]?.currency_code ?? null;
  }

  async findAccountedInvoice(
    paymentWaitingId: number,
  ): Promise<any | null> {
    const sql = `
      SELECT
          payment_waiting_id AS id,
          payment_status AS status,
          invoice_number AS voucher_number
      FROM ${this.inventoryDb}.payment_waiting_list
      WHERE payment_waiting_id = ?
        AND payment_status = 'ACCOUNTED'
      LIMIT 1
    `;

    const rows = await this.inventoryDataSource.query(sql, [
      paymentWaitingId,
    ]);

    return rows[0] ?? null;
  }

  async markInvoiceAsAccounted(
    paymentWaitingId: number,
  ): Promise<void> {
    const sql = `
      UPDATE ${this.inventoryDb}.payment_waiting_list
      SET payment_status = 'ACCOUNTED',
          updated_at = NOW()
      WHERE payment_waiting_id = ?
    `;

    await this.inventoryDataSource.query(sql, [
      paymentWaitingId,
    ]);
  }
}
