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

  private get inventoryDbName(): string {
    return String((this.inventoryDataSource.options as any).database || '');
  }

  private get userDbName(): string {
    return String((this.usersDataSource.options as any).database || '');
  }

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
  async getPaymentWaiting(waitingId: number): Promise<any | null> {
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
  async getSupplier(supplierKey: number): Promise<any | null> {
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
   * Fetch company bank details from inventory.bank_details
   *
   * Prefer an exact match on bank_details_key first (the PK),
   * fall back to bank_key only if nothing matched.
   */
  async getCompanyBank(
    bankId: number,
    companyKey?: number | string | null,
  ): Promise<any | null> {
    const companyFilter = companyKey != null ? ' AND company_key = ?' : '';
    const byPkParams = companyKey != null ? [bankId, companyKey] : [bankId];
    const byPk = await this.inventoryDataSource.manager.query(
      `SELECT * FROM ${this.inventoryDbName}.bank_details
       WHERE bank_details_key = ?${companyFilter}
       LIMIT 1`,
      byPkParams,
    );
    if (byPk.length) {
      return this.enrichWithBankName(byPk[0]);
    }

    const byBankKeyParams = companyKey != null ? [bankId, companyKey] : [bankId];
    const byBankKey = await this.inventoryDataSource.manager.query(
      `SELECT * FROM ${this.inventoryDbName}.bank_details
       WHERE bank_key = ?${companyFilter}
         AND (active_status = 1 OR active_status IS NULL)
       ORDER BY is_primary DESC, bank_details_key ASC
       LIMIT 1`,
      byBankKeyParams,
    );
    if (!byBankKey.length) return null;

    return this.enrichWithBankName(byBankKey[0]);
  }

  /** Legacy payments may store bank_master.bank_key in ap_payments.bank_id. */
  async getBeneficiaryDetailsKeysByBankKey(bankKey: number): Promise<number[]> {
    const rows: Array<{ bank_details_key: number | string }> =
      await this.inventoryDataSource.manager.query(
        `SELECT bank_details_key
         FROM ${this.inventoryDbName}.bank_details
         WHERE bank_key = ?
           AND module_name = 'BENEFICIARY'
           AND (active_status = 1 OR active_status IS NULL)
         ORDER BY is_primary DESC, bank_details_key ASC`,
        [bankKey],
      );

    return rows.map((row) => Number(row.bank_details_key));
  }

  /**
   * Attach bank_name from users.bank_master (not stored on bank_details).
   * Also normalise column aliases used by bank-slip builder.
   */
  private async enrichWithBankName(row: any): Promise<any> {
    const nameRows: any[] = await this.usersDataSource.manager.query(
      `SELECT bank_name
       FROM ${this.userDbName}.bank_master
       WHERE bank_key = ?
         AND (delete_flag = 0 OR delete_flag IS NULL)
       LIMIT 1`,
      [row.bank_key],
    );

    return {
      ...row,
      bank_name: nameRows.length ? nameRows[0].bank_name : null,
      // Aliases expected by bank-slip-generator buildSlipData()
      account_number: row.account_number,
      company_name: row.account_holder_name ?? null,
      company_address: row.bank_address ?? null,
      bif_account: row.account_number ?? null,
    };
  }

  /**
   * Fetch bank master (users DB)
   */
  async getBankMaster(bankId: number): Promise<any | null> {
    const rows = await this.usersDataSource.manager.query(
      `
      SELECT *
      FROM ${this.userDbName}.bank_master
      WHERE bank_key = ?
        AND (delete_flag = 0 OR delete_flag IS NULL)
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
  async getCompletePaymentContext(waitingId: number): Promise<any | null> {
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
    companyKey?: number | null,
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
        AND (? IS NULL OR company_key = ?)
      LIMIT 1
      `,
      ['BANK_SLIP_CREATED', invoiceNumber, supplierKey, companyKey ?? null, companyKey ?? null],
    );
  }
}