// src/modules/accounting/sync/services/purchase-expense-sync.service.ts
import {
  Injectable,
  Logger,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { PurchaseExpenseSyncRepository } from '../repositories/purchase-expense-sync.repository';
import { EventPostingService } from '../../posting/services/event-posting.service';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { PostingContext } from '../../posting/interfaces/posting-context.interface';
import { ApSyncRepository } from '../repositories/ap-sync.repository';

const PE_EXPENSE_EVENT_CODE = 'PURCHASE_EXPENSE'; // create this event later

@Injectable()
export class PurchaseExpenseSyncService {
  private readonly logger = new Logger(PurchaseExpenseSyncService.name);

  constructor(
    private readonly repo: PurchaseExpenseSyncRepository,
    private readonly eventPostingService: EventPostingService,
    private readonly fiscalPeriodService: FiscalPeriodService,
    private readonly apSyncRepository: ApSyncRepository,
    @InjectDataSource()
    private readonly dataSource: DataSource,
  ) {}

  async getPendingQueue() {
    const rows = await this.repo.getPendingQueue();
    // Enrich with local currency + FX (same pattern as Agent)
    const enriched: any[] = [];
    for (const row of rows) {
      const companyId = Number(row.company_key) || 1;
      const localCurrency =
        await this.apSyncRepository.getCompanyLocalCurrency(companyId);
      const currencyCode = (row.currency_code || localCurrency).toUpperCase();
      const invoiceDate = row.invoice_date
        ? new Date(row.invoice_date)
        : new Date();

      const fx = await this.apSyncRepository.getInvoiceFxRate(
        currencyCode,
        invoiceDate,
        companyId,
      );

      enriched.push({
        expenseId: row.expense_id,
        invoiceNumber: row.invoice_number || row.invoice_or_voucher_number,
        invoiceDate: row.invoice_date,
        supportingAccountName: row.supporting_account_name,
        supportingAccountsKey: row.supporting_accounts_key,
        amount: Number(row.amount ?? 0),
        transportMode: row.transport_mode,
        paymentMethod: row.payment_method,
        companyKey: row.company_key,
        currencyCode,
        localCurrency,
        invoiceFxRate: fx,
        fxRateMissing: fx == null && currencyCode !== localCurrency,
        isLocal:
          !row.transport_mode ||
          ['LOCAL', 'ROAD', 'LOCAL_PURCHASE'].includes(
            String(row.transport_mode).toUpperCase(),
          ),
      });
    }
    return enriched;
  }

  async getPendingCount(): Promise<number> {
    return this.repo.getPendingCount();
  }

  async getInvoiceDetails(expenseId: number) {
    const expense = await this.repo.findById(expenseId);
    if (!expense) {
      throw new NotFoundException(`Purchase Expense ${expenseId} not found`);
    }

    const companyId = Number(expense.company_key) || 1;
    const localCurrency =
      await this.apSyncRepository.getCompanyLocalCurrency(companyId);
    const currencyCode = (expense.currency_code || localCurrency).toUpperCase();
    const invoiceDate = expense.date ? new Date(expense.date) : new Date();

    const fx = await this.apSyncRepository.getInvoiceFxRate(
      currencyCode,
      invoiceDate,
      companyId,
    );

    const amount = Number(expense.amount ?? 0);
    const amountLocal = fx != null ? amount * fx : null;

    return {
      expense: {
        expense_id: expense.expense_id,
        invoice_number: expense.invoice_number,
        invoice_date: expense.date,
        supporting_account_name: expense.supporting_account_name,
        amount,
        amount_local: amountLocal,
        currency_code: currencyCode,
        local_currency: localCurrency,
        invoice_fx_rate: fx,
        fx_rate_missing: fx == null && currencyCode !== localCurrency,
        transport_mode: expense.transport_mode,
        payment_method: expense.payment_method,
      },
      accountingPreview:
        fx != null
          ? [
              {
                entry_type: 'DEBIT',
                account: 'Purchase Expense / Landing Cost',
                amount: amountLocal,
                description: 'Debit Expense',
              },
              {
                entry_type: 'CREDIT',
                account: 'Accounts Payable / Supporting Account',
                amount: amountLocal,
                description: `Credit ${expense.supporting_account_name}`,
              },
            ]
          : [],
      message:
        fx == null && currencyCode !== localCurrency
          ? `Exchange rate missing for ${currencyCode}`
          : undefined,
    };
  }

  async syncInvoice(expenseId: number) {
    const expense = await this.repo.findById(expenseId);
    if (!expense) {
      throw new NotFoundException(`Purchase Expense ${expenseId} not found`);
    }

    const amount = Number(expense.amount ?? 0);
    if (amount <= 0) {
      throw new BadRequestException('Amount must be > 0');
    }

    const period = await this.fiscalPeriodService.getCurrentFiscalPeriod();
    if (!period) {
      throw new BadRequestException('No active fiscal period');
    }

    const companyId = Number(expense.company_key) || 1;
    const localCurrency =
      await this.apSyncRepository.getCompanyLocalCurrency(companyId);
    const currencyCode = (expense.currency_code || localCurrency).toUpperCase();
    const invoiceDate = expense.date ? new Date(expense.date) : new Date();

    const fx = await this.apSyncRepository.getInvoiceFxRate(
      currencyCode,
      invoiceDate,
      companyId,
    );
    if (fx == null && currencyCode !== localCurrency) {
      throw new BadRequestException(
        `FX rate missing for ${currencyCode} on ${invoiceDate.toISOString().slice(0, 10)}`,
      );
    }
    const effectiveFx = fx ?? 1;
    const amountLocal = Math.round(amount * effectiveFx * 100) / 100;

    const context: PostingContext = {
      reference_type: 'PURCHASE_EXPENSE',
      reference_id: expenseId,
      reference_no: expense.invoice_number || String(expenseId),
      invoice_number: expense.invoice_number,
      date: invoiceDate,
      supplier_key: expense.supporting_accounts_key,
      company_key: expense.company_key ? String(expense.company_key) : undefined,
      company_id: companyId,
      amount: amountLocal,
      total_amount: amountLocal,
      net_amount: amountLocal,
      fiscal_period_id: period.id,
      currency: localCurrency,
      exchange_rate: effectiveFx,
      foreign_currency:
        currencyCode !== localCurrency ? currencyCode : undefined,
      foreign_amount:
        currencyCode !== localCurrency ? amount : undefined,
      narration: `Purchase Expense ${expense.invoice_number}`,
      created_by: 1,
    } as PostingContext;

    const result = await this.eventPostingService.postEvent(
      PE_EXPENSE_EVENT_CODE,
      context,
    );

    if (result.status !== 'SUCCESS' || result.journalEntryId == null) {
      throw new BadRequestException(`Posting failed: ${JSON.stringify(result)}`);
    }

    await this.repo.markAsAccounted(expenseId);

    return {
      expenseId,
      invoiceNo: expense.invoice_number,
      status: 'SUCCESS',
      journalEntryId: result.journalEntryId,
      voucherNumber: result.voucherNumber,
      currency: currencyCode,
      local_currency: localCurrency,
      invoice_fx_rate: effectiveFx,
      total_amount: amount,
      total_amount_local: amountLocal,
    };
  }

  async syncPending() {
    const queue = await this.repo.getPendingQueue();
    const results: any[] = [];
    let success = 0;
    let failed = 0;

    for (const row of queue) {
      try {
        const res = await this.syncInvoice(row.expense_id);
        results.push(res);
        success++;
      } catch (err: any) {
        results.push({
          expenseId: row.expense_id,
          invoiceNo: row.invoice_number,
          status: 'FAILED',
          error: err?.message || 'Unknown error',
        });
        failed++;
      }
    }

    return {
      success,
      failed,
      total: queue.length,
      results,
    };
  }
}