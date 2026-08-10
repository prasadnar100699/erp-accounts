// src/modules/accounting/ap/repositories/purchase.repository.ts

import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export interface InvoiceWithSupplierContext {
  supplier_name?: string;
  supplier_address?: string;
  swift_code?: string;
  account_number?: string;
  invoice_number?: string;
  amount_letters?: string;
  company_address?: string;
  license_number?: string;
}

@Injectable()
export class PurchaseRepository {
  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,

    @InjectDataSource('users')
    private readonly usersDataSource: DataSource,
  ) {}

  /**
   * Fetch invoice + supplier details
   */
  async getInvoiceWithSupplier(
    waitingId: number | null | undefined,
  ): Promise<InvoiceWithSupplierContext | null> {
    if (!waitingId) {
      return null;
    }

    const rows = await this.inventoryDataSource.manager.query(
      `
      SELECT
          pw.invoice_number,
          pw.license_number,
          sm.supplier_name,
          sm.supplier_address,
          sm.swift_code,
          sm.account_number
      FROM payment_waiting_list pw
      LEFT JOIN supplier_master sm
             ON pw.supplier_key = sm.supplier_key
      WHERE pw.payment_waiting_id = ?
      LIMIT 1
      `,
      [waitingId],
    );

    return rows.length ? rows[0] : null;
  }

  /**
   * Fetch payment waiting record
   */
  async getPaymentWaiting(
    waitingId: number,
  ): Promise<any | null> {
    const rows = await this.inventoryDataSource.manager.query(
      `
      SELECT *
      FROM payment_waiting_list
      WHERE payment_waiting_id = ?
      LIMIT 1
      `,
      [waitingId],
    );

    return rows.length ? rows[0] : null;
  }

  /**
   * Fetch supplier
   */
  async getSupplier(
    supplierKey: number,
  ): Promise<any | null> {
    const rows = await this.inventoryDataSource.manager.query(
      `
      SELECT *
      FROM supplier_master
      WHERE supplier_key = ?
      LIMIT 1
      `,
      [supplierKey],
    );

    return rows.length ? rows[0] : null;
  }

  /**
   * Fetch company bank details
   */
  async getCompanyBank(bankId: number): Promise<any | null> {
    // Prefer an exact match on company_bank_details_key first (the PK),
    // fall back to bank_key only if nothing matched — avoids two different
    // rows silently satisfying the same OR clause.
    const byPk = await this.usersDataSource.manager.query(
      `SELECT * FROM company_bank_details WHERE company_bank_details_key = ? LIMIT 1`,
      [bankId],
    );
    if (byPk.length) return byPk[0];

    const byBankKey = await this.usersDataSource.manager.query(
      `SELECT * FROM company_bank_details WHERE bank_key = ? LIMIT 1`,
      [bankId],
    );
    return byBankKey.length ? byBankKey[0] : null;
  }

  /**
   * Fetch bank master
   */
  async getBankMaster(
    bankId: number,
  ): Promise<any | null> {
    const rows = await this.usersDataSource.manager.query(
      `
      SELECT *
      FROM bank_master
      WHERE bank_key = ?
      LIMIT 1
      `,
      [bankId],
    );

    return rows.length ? rows[0] : null;
  }

  /**
   * Fetch invoice + supplier together
   * Used during bank slip generation
   */
  async getCompletePaymentContext(
    waitingId: number,
  ): Promise<any | null> {
    const rows = await this.inventoryDataSource.manager.query(
      `
      SELECT
          pw.*,
          sm.supplier_name,
          sm.supplier_address,
          sm.swift_code,
          sm.account_number
      FROM payment_waiting_list pw
      LEFT JOIN supplier_master sm
             ON pw.supplier_key = sm.supplier_key
      WHERE pw.payment_waiting_id = ?
      LIMIT 1
      `,
      [waitingId],
    );

    return rows.length ? rows[0] : null;
  }

  /**
   * Soft-update commercial_invoice when a bank slip is generated.
   * Match is done on the natural key (invoice_number + supplier_key).
   * Best-effort — does nothing if no matching row exists.
   */
  async markBankSlipGeneratedOnCommercialInvoice(
    invoiceNumber: string | null | undefined,
    supplierKey: number | null | undefined,
  ): Promise<void> {
    if (!invoiceNumber || supplierKey == null) {
      return;
    }

    await this.inventoryDataSource.manager.query(
      `
      UPDATE commercial_invoice
      SET payment_approval_status = ?
      WHERE invoice_number = ?
        AND supplier_key = ?
      LIMIT 1
      `,
      ['BANK_SLIP_CREATED', invoiceNumber, supplierKey],
    );
  }
}