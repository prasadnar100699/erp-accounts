// src/modules/accounting/sync/repositories/ap-sync.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { ApInvoiceState } from '../../entities/ap-invoice-state.entity';
import { ApSupplierAccount } from '../../entities/ap-supplier-account.entity';
import { AccountingSyncLog } from '../../entities/accounting-sync-log.entity';
import { FxDailyRate } from '../../fx/entities/fx-daily-rate.entity';

@Injectable()
export class ApSyncRepository {
  private readonly logger = new Logger(ApSyncRepository.name);

  constructor(
    @InjectDataSource('default')
    private readonly dataSource: DataSource,
  ) {}

  // ───────────────────────── Accounting Sync Log ─────────────────────────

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
    invoiceDate: Date,
  ): Promise<number | null> {

    if (!currencyCode) {
      return null;
    }

    if (currencyCode.toUpperCase() === 'BIF') {
      return 1;
    }

    const date =
      invoiceDate instanceof Date
        ? invoiceDate.toISOString().split('T')[0]
        : String(invoiceDate).substring(0, 10);

    const row = await this.dataSource
      .createQueryBuilder(FxDailyRate, 'rate')
      .where('UPPER(rate.currency_code)=UPPER(:currencyCode)', {
        currencyCode,
      })
      .andWhere('DATE(rate.rate_date) <= :date', {
        date,
      })
      .orderBy('rate.rate_date', 'DESC')
      .limit(1)
      .getOne();

    return row ? Number(row.exchange_rate) : null;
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