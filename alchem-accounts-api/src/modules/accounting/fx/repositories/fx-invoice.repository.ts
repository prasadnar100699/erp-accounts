// src/modules/accounting/fx/repositories/fx-invoice.repository.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

@Injectable()
export class FxInvoiceRepository {
  constructor(
    @InjectDataSource() private readonly accountsDataSource: DataSource,
    @InjectDataSource('inventory') private readonly inventoryDataSource: DataSource,
    @InjectDataSource('sales') private readonly salesDataSource: DataSource,
  ) {}

  private assertCompany(companyKey: number): void {
    if (!Number.isSafeInteger(Number(companyKey)) || Number(companyKey) <= 0) {
      throw new BadRequestException('A valid authenticated company is required');
    }
  }

  async countApInvoiceState(companyKey: number): Promise<number> {
    this.assertCompany(companyKey);
    const result = await this.accountsDataSource.query(
      `SELECT COUNT(*) AS cnt FROM ap_invoice_state WHERE company_key = ?`,
      [companyKey],
    );
    return Number(result[0]?.cnt ?? 0);
  }

  async findApInvoiceStateRows(skip: number, limit: number, companyKey: number) {
    this.assertCompany(companyKey);
    return this.accountsDataSource.query(
      `SELECT source_invoice_id, supplier_key, invoice_number, invoice_date,
              currency_code, total_amount, outstanding_amount, invoice_fx_rate,
              payment_fx_rate, payment_date, status
       FROM ap_invoice_state
       WHERE company_key = ?
       ORDER BY invoice_date DESC
       LIMIT ? OFFSET ?`,
      [companyKey, limit, skip],
    );
  }

  async findSupplierName(supplierKey: number): Promise<string | null> {
    const supplierRows = await this.inventoryDataSource.query(
      `SELECT supplier_name FROM supplier_master WHERE supplier_key = ?`,
      [supplierKey],
    );
    if (supplierRows[0]?.supplier_name) return supplierRows[0].supplier_name;
    const agentRows = await this.inventoryDataSource.query(
      `SELECT name FROM supporting_accounts WHERE supporting_accounts_key = ?`,
      [supplierKey],
    );
    return agentRows[0]?.name ?? null;
  }

  async countArInvoiceState(companyKey: number): Promise<number> {
    this.assertCompany(companyKey);
    const result = await this.accountsDataSource.query(
      `SELECT COUNT(*) AS cnt FROM ar_invoice_state WHERE company_key = ?`,
      [companyKey],
    );
    return Number(result[0]?.cnt ?? 0);
  }

  async findArInvoiceStateRows(skip: number, limit: number, companyKey: number) {
    this.assertCompany(companyKey);
    return this.accountsDataSource.query(
      `SELECT source_invoice_id, client_id, invoice_no, invoice_date, currency_code,
              invoice_amount, received_amount, outstanding_amount, exchange_rate,
              payment_status
       FROM ar_invoice_state
       WHERE company_key = ?
       ORDER BY invoice_date DESC
       LIMIT ? OFFSET ?`,
      [companyKey, limit, skip],
    );
  }

  async findClientName(clientId: number): Promise<string | null> {
    const rows = await this.salesDataSource.query(
      `SELECT client_name FROM client_master WHERE client_id = ?`,
      [clientId],
    );
    return rows[0]?.client_name ?? null;
  }

  async findLatestReceiptForInvoice(invoiceId: number, companyKey: number) {
    this.assertCompany(companyKey);
    const rows = await this.accountsDataSource.query(
      `SELECT MAX(receipt_date) AS payment_date, MAX(exchange_rate) AS payment_rate
       FROM ar_receipts
       WHERE source_invoice_id = ? AND company_key = ?`,
      [invoiceId, companyKey],
    );
    return rows[0] ?? null;
  }

  async findAllApInvoiceStateForValidation(companyKey: number) {
    this.assertCompany(companyKey);
    return this.accountsDataSource.query(
      `SELECT source_invoice_id, invoice_number, invoice_date, payment_date,
              currency_code, outstanding_amount, invoice_fx_rate, payment_fx_rate, status
       FROM ap_invoice_state WHERE company_key = ?`,
      [companyKey],
    );
  }

  async findAllArInvoiceStateForValidation(companyKey: number) {
    this.assertCompany(companyKey);
    return this.accountsDataSource.query(
      `SELECT source_invoice_id, invoice_no AS invoice_number, invoice_date, payment_date,
              currency_code, outstanding_amount, invoice_fx_rate, payment_fx_rate,
              payment_status AS status
       FROM ar_invoice_state WHERE company_key = ?`,
      [companyKey],
    );
  }

  async findApInvoiceStateById(invoiceId: number, companyKey: number) {
    this.assertCompany(companyKey);
    const rows = await this.accountsDataSource.query(
      `SELECT source_invoice_id, currency_code, invoice_fx_rate, payment_fx_rate
       FROM ap_invoice_state
       WHERE source_invoice_id = ? AND company_key = ? LIMIT 1`,
      [invoiceId, companyKey],
    );
    return rows[0] ?? null;
  }

  async updateApInvoiceFxRate(invoiceId: number, rate: number, companyKey: number) {
    this.assertCompany(companyKey);
    const result = await this.accountsDataSource.query(
      `UPDATE ap_invoice_state
       SET invoice_fx_rate = ?, updated_at = NOW()
       WHERE source_invoice_id = ? AND company_key = ?`,
      [rate, invoiceId, companyKey],
    );
    return result;
  }

  async updateApPaymentFxRate(
    invoiceId: number, rate: number, paymentDate: string | null, companyKey: number,
  ) {
    this.assertCompany(companyKey);
    return this.accountsDataSource.query(
      `UPDATE ap_invoice_state
       SET payment_fx_rate = ?, payment_date = COALESCE(?, payment_date), updated_at = NOW()
       WHERE source_invoice_id = ? AND company_key = ?`,
      [rate, paymentDate, invoiceId, companyKey],
    );
  }

  async findApInvoicesForRevaluationPreview(localCurrency: string, companyKey: number) {
    this.assertCompany(companyKey);
    return this.accountsDataSource.query(
      `SELECT source_invoice_id, invoice_number, supplier_key, invoice_date, payment_date,
              currency_code, total_amount, outstanding_amount, invoice_fx_rate,
              payment_fx_rate, status
       FROM ap_invoice_state
       WHERE company_key = ?
         AND currency_code <> ?
         AND invoice_fx_rate IS NOT NULL
         AND payment_fx_rate IS NOT NULL`,
      [companyKey, localCurrency],
    );
  }
}
