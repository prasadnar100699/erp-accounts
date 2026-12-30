// src/modules/accounting/sync/repositories/ap-sync.repository.ts
import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { ApInvoiceState } from '../../entities/ap-invoice-state.entity';
import { ApSupplierAccount } from '../../entities/ap-supplier-account.entity';
import { AccountingSyncLog } from '../../entities/accounting-sync-log.entity';
@Injectable()
export class ApSyncRepository {
  private readonly logger = new Logger(ApSyncRepository.name);

  constructor(
    @InjectDataSource('default')
    private readonly dataSource: DataSource,

    @InjectDataSource('inventory')
    private readonly inventoryDs: DataSource,

    @InjectDataSource('users')
    private readonly usersDs: DataSource,
  ) {}

  private get userDb(): string {
    return (
      process.env.USER_DB_NAME?.trim() ||
      process.env.USER_SERVICE_DB_NAME?.trim() ||
      'alchem_user_service'
    );
  }

  public async getCompanyLocalCurrency(companyKey?: number): Promise<string> {
    const params: any[] = [];
    let sql = `
      SELECT company_key, default_currency
      FROM \`${this.userDb}\`.company_master
    `;
    if (companyKey != null) {
      sql += ` WHERE company_key = ?`;
      params.push(companyKey);
    }
    sql += ` LIMIT 1`;

    const rows = await this.usersDs.query(sql, params);
    const row = rows?.[0];

    if (!row) {
      throw new BadRequestException(
        'Company profile not found in company_master. Configure the company before posting.',
      );
    }

    const raw = row.default_currency;
    if (raw == null || String(raw).trim() === '') {
      throw new BadRequestException(
        'Company local currency (default_currency) is not configured in company_master. ' +
          'Set default_currency (currency_key) on the company profile, then retry posting.',
      );
    }

    const asString = String(raw).trim();

    // Code form (rare — column is usually currency_key)
    if (/^[A-Za-z]{3,10}$/.test(asString)) {
      return asString.toUpperCase();
    }

    const key = Number(asString);
    if (!Number.isFinite(key) || key <= 0) {
      throw new BadRequestException(
        `Invalid company default_currency value "${asString}". Expected currency_key.`,
      );
    }

    const currencyRows = await this.usersDs.query(
      `
      SELECT currency_code
      FROM \`${this.userDb}\`.currency_master
      WHERE currency_key = ?
        AND CAST(IFNULL(delete_flag, 0) AS UNSIGNED) = 0
      LIMIT 1
      `,
      [key],
    );

    const code = currencyRows?.[0]?.currency_code;
    if (!code) {
      throw new BadRequestException(
        `Company default_currency key ${key} has no matching active row in currency_master.`,
      );
    }

    return String(code).trim().toUpperCase();
  }

  public async createSyncLogProcessing(data: {
    sourceModule: string;
    sourceId: string;
    eventCode: string;
    referenceNo: string;
    payloadJson: Record<string, any>;
  }): Promise<AccountingSyncLog> {
    const repo = this.dataSource.getRepository(AccountingSyncLog);
    const entity = repo.create({ ...data, status: 'PROCESSING' });
    return repo.save(entity);
  }

  public async markSyncLogStatus(
    id: string,
    status: 'POSTED' | 'FAILED' | 'DUPLICATE',
    extra?: {
      journalEntryId?: string;
      errorMessage?: string;
      responseJson?: Record<string, any>;
    },
  ): Promise<void> {
    await this.dataSource
      .createQueryBuilder()
      .update(AccountingSyncLog)
      .set({ status, ...extra })
      .where('id = :id', { id })
      .execute();
  }

  // ───────────────────────── FX Daily Rate ─────────────────────────

  public async getInvoiceFxRate(
    currencyCode: string,
    invoiceDate: Date | string,
    companyKey?: number,
  ): Promise<number | null> {
    if (!currencyCode) return null;

    const localCurrency = await this.getCompanyLocalCurrency(companyKey);
    const code = currencyCode.trim().toUpperCase();
    if (code === localCurrency) return 1;

    const date = this.toRateDate(invoiceDate);

    // currency_key from users DB
    const ckRows = await this.usersDs.query(
      `
      SELECT currency_key
      FROM currency_master
      WHERE UPPER(TRIM(currency_code)) = ?
        AND CAST(IFNULL(delete_flag, 0) AS UNSIGNED) = 0
      LIMIT 1
      `,
      [code],
    );
    const currencyKey = ckRows?.[0]?.currency_key;
    if (currencyKey == null) return null;

    const rows = await this.inventoryDs.query(
      `
      SELECT
        COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      WHERE f.currency_key = ?
        AND DATE(f.forex_rate_date) <= ?
        AND IFNULL(f.is_delete, 0) = 0
        AND COALESCE(f.market_rate, f.forex_rate_avg) IS NOT NULL
        AND COALESCE(f.market_rate, f.forex_rate_avg) > 0
      ORDER BY f.forex_rate_date DESC, f.forex_rate_key DESC
      LIMIT 1
      `,
      [currencyKey, date],
    );

    if (!rows[0]?.exchange_rate) return null;
    return Number(rows[0].exchange_rate);
  }

  /** Purchase posting uses the exact invoice date and forex_rate_avg only. */
  public async getPurchaseInvoiceFxRate(
    currencyCode: string,
    invoiceDate: Date | string,
    companyKey?: number,
  ): Promise<number | null> {
    if (!currencyCode) return null;
    const localCurrency = await this.getCompanyLocalCurrency(companyKey);
    const code = currencyCode.trim().toUpperCase();
    if (code === localCurrency) return 1;

    const currencyRows = await this.usersDs.query(
      `SELECT currency_key FROM currency_master
       WHERE UPPER(TRIM(currency_code)) = ?
         AND CAST(IFNULL(delete_flag, 0) AS UNSIGNED) = 0
       LIMIT 1`,
      [code],
    );
    const currencyKey = currencyRows?.[0]?.currency_key;
    if (currencyKey == null) return null;

    const rateDate = this.toRateDate(invoiceDate);
    const rows = await this.inventoryDs.query(
      `SELECT f.forex_rate_avg AS exchange_rate
         FROM forex_rate_master f
        WHERE f.currency_key = ?
          AND f.company_key = ?
          AND DATE(f.forex_rate_date) = ?
          AND IFNULL(f.active_status, 1) = 1
          AND IFNULL(f.is_delete, 0) = 0
          AND f.forex_rate_avg IS NOT NULL
          AND f.forex_rate_avg > 0
        ORDER BY f.forex_rate_key DESC
        LIMIT 1`,
      [currencyKey, companyKey ?? 1, rateDate],
    );
    const rate = rows?.[0]?.exchange_rate;
    return rate == null || Number(rate) <= 0 ? null : Number(rate);
  }

  private toRateDate(invoiceDate: Date | string): string {
    if (typeof invoiceDate === 'string' && /^\d{4}-\d{2}-\d{2}/.test(invoiceDate)) {
      return invoiceDate.substring(0, 10);
    }
    const d = invoiceDate instanceof Date ? invoiceDate : new Date(invoiceDate);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  // ───────────────────────── AP Invoice State ─────────────────────────

  public async findInvoiceState(sourceInvoiceId: number): Promise<ApInvoiceState | null> {
    return this.dataSource
      .createQueryBuilder(ApInvoiceState, 'state')
      .where('state.source_invoice_id = :sourceInvoiceId', { sourceInvoiceId })
      .getOne();
  }

  public async createInvoiceStateIfNotExists(data: {
    source_invoice_id: number;
    supplier_key: number;
    invoice_number?: string;
    invoice_date?: Date;
    currency_code: string;
    total_amount: number;
    outstanding_amount: number;
    exchange_rate?: number | null;
    invoice_fx_rate?: number | null;
    payment_fx_rate?: number | null;
    payment_date?: Date | null;
    base_outstanding: number;
    status?: string;
    is_closed?: string;
    company_key?: number;
  }): Promise<ApInvoiceState | null> {
    const existing = await this.findInvoiceState(data.source_invoice_id);
    if (existing) {
      this.logger.log(
        `ApInvoiceState already exists for source_invoice_id=${data.source_invoice_id}`,
      );
      return existing;
    }

    const repo = this.dataSource.getRepository(ApInvoiceState);
    const entity = repo.create({
      source_invoice_id: data.source_invoice_id,
      supplier_key: data.supplier_key,
      invoice_number: data.invoice_number,
      invoice_date: data.invoice_date,
      currency_code: data.currency_code,
      total_amount: data.total_amount,
      outstanding_amount: data.outstanding_amount,
      exchange_rate: data.exchange_rate ?? undefined,
      invoice_fx_rate: data.invoice_fx_rate ?? undefined,
      payment_fx_rate: data.payment_fx_rate ?? undefined,
      payment_date: data.payment_date ?? undefined,
      base_outstanding: data.base_outstanding,
      status: data.status ?? 'OPEN',
      is_closed: data.is_closed ?? 'N',
      company_key: data.company_key,
    });

    return repo.save(entity);
  }

  // ───────────────────────── AP Ledger ─────────────────────────

    public async findExistingLedgerEntry(
    supplierKey: number,
    sourceId: number,
    ): Promise<any | null> {
    const rows = await this.dataSource.query(
        `SELECT * FROM ap_ledger WHERE supplier_key = ? AND source_id = ? AND source_type = 'INVOICE' LIMIT 1`,
        [supplierKey, sourceId],
    );
    return rows?.[0] ?? null;
    }

    private async getLastRunningBalance(
    supplierKey: number,
    companyKey: string,
    ): Promise<number> {
    const rows = await this.dataSource.query(
        `
        SELECT running_balance
        FROM ap_ledger
        WHERE supplier_key = ? AND company_key = ?
        ORDER BY entry_date DESC, id DESC
        LIMIT 1
        `,
        [supplierKey, companyKey],
    );
    return rows?.[0]?.running_balance != null ? Number(rows[0].running_balance) : 0;
    }

    public async createLedgerEntryIfNotExists(data: {
    supplierKey: number;
    companyKey: string;
    invoiceDate: Date;
    invoiceNumber: string;
    invoiceAmount: number;
    sourceId: number;
    }): Promise<void> {
    const existing = await this.findExistingLedgerEntry(data.supplierKey, data.sourceId);
    if (existing) {
        this.logger.log(`AP Ledger already exists for source_id=${data.sourceId}`);
        return;
    }

    const previousBalance = await this.getLastRunningBalance(data.supplierKey, data.companyKey);
    const newRunningBalance = previousBalance + data.invoiceAmount;

    await this.dataSource.query(
        `
        INSERT INTO ap_ledger
        (supplier_key, company_key, entry_date, particulars, description, debit, credit, running_balance, source_type, source_id)
        VALUES (?, ?, ?, ?, ?, 0.0000, ?, ?, 'INVOICE', ?)
        `,
        [
        data.supplierKey,
        data.companyKey,
        data.invoiceDate,
        `Purchase Invoice ${data.invoiceNumber}`,
        `Invoice ${data.invoiceNumber} posted to AP`,
        data.invoiceAmount,
        newRunningBalance,
        data.sourceId,
        ],
    );
    this.logger.log(`AP Ledger created for source_id=${data.sourceId}, running_balance=${newRunningBalance}`);
    }

  // ───────────────────────── AP Supplier Account ─────────────────────────

  public async findSupplierAccount(
    supplierKey: number,
    companyKey: string,
  ): Promise<ApSupplierAccount | null> {
    return this.dataSource
      .createQueryBuilder(ApSupplierAccount, 'acct')
      .where('acct.supplierKey = :supplierKey', { supplierKey })
      .andWhere('acct.companyKey = :companyKey', { companyKey })
      .getOne();
  }

  public async upsertSupplierOutstanding(
    supplierKey: number,
    companyKey: string,
    amount: number,
  ): Promise<ApSupplierAccount> {
    const repo = this.dataSource.getRepository(ApSupplierAccount);
    const existing = await this.findSupplierAccount(supplierKey, companyKey);

    if (!existing) {
      const entity = repo.create({
        supplierKey,
        companyKey,
        outstandingAmount: String(amount),
      });
      return repo.save(entity);
    }

    existing.outstandingAmount = String(Number(existing.outstandingAmount ?? 0) + amount);
    return repo.save(existing);
  }
}