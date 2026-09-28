// src/modules/accounting/payables/services/purchase-expense.service.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PurchaseExpenseRepository } from '../repositories/purchase-expense.repository';

const toNumberOrNull = (value: unknown): number | null =>
  value === null || value === undefined || value === '' ? null : Number(value);

@Injectable()
export class PurchaseExpenseService {
  constructor(
    private readonly repo: PurchaseExpenseRepository,
    @InjectDataSource()
    private readonly accountsDataSource: DataSource,
    @InjectDataSource('inventory')
    private readonly inventoryDataSource: DataSource,
  ) {}

  async getList(companyKey?: number) {
    const rows = await this.repo.findPurchaseExpenses(companyKey);
    return this.mapRows(rows, companyKey);
  }

  async getCashList(companyKey?: number) {
    const rows = await this.repo.findCashPurchaseExpenses(companyKey);

    const [paidPayments, cashBook] = await Promise.all([
      this.accountsDataSource.query(
        `SELECT expense_id FROM purchase_expense_payments`,
      ),
      this.accountsDataSource.query(
        `SELECT source_id FROM cash_transactions
         WHERE source_type = 'PURCHASE_EXPENSE' AND status <> 'CANCELLED'`,
      ),
    ]);

    const paidSet = new Set<number>([
      ...(paidPayments as any[]).map((r) => Number(r.expense_id)),
      ...(cashBook as any[]).map((r) => Number(r.source_id)),
    ]);

    const unpaid = rows.filter((r) => !paidSet.has(Number(r.expense_id)));
    return this.mapRows(unpaid, companyKey);
  }

  async getDetail(expenseId: number) {
    const row = await this.repo.findById(expenseId);
    if (!row) return null;
    const [mapped] = await this.mapRows([row]);
    return mapped;
  }

  private async mapRows(rows: any[], companyKey?: number) {
    const localCurrency = await this.resolveLocalCurrency(companyKey);
    const expenseIds = rows.map((r) => Number(r.expense_id)).filter(Boolean);

    let accountingMap = new Map<number, any>();
    let paymentMap = new Map<number, any>();

    if (expenseIds.length) {
      const placeholders = expenseIds.map(() => '?').join(',');
      const [accountingRows, paymentRows] = await Promise.all([
        this.accountsDataSource.query(
          `
          SELECT expense_id, expense_journal_entry_id, expense_voucher_number, payment_id
          FROM purchase_expense_accounting
          WHERE expense_id IN (${placeholders})
          `,
          expenseIds,
        ).catch(() => []),
        this.accountsDataSource.query(
          `
          SELECT id, expense_id, payment_status, is_posted, voucher_number
          FROM purchase_expense_payments
          WHERE expense_id IN (${placeholders})
          `,
          expenseIds,
        ).catch(() => []),
      ]);

      accountingMap = new Map(
        (accountingRows as any[]).map((a) => [Number(a.expense_id), a]),
      );
      paymentMap = new Map(
        (paymentRows as any[]).map((p) => [Number(p.expense_id), p]),
      );
    }

    return Promise.all(
      rows.map(async (row) => {
        const expenseId = Number(row.expense_id);
        const acc = accountingMap.get(expenseId);
        const pay = paymentMap.get(expenseId);

        const isLocal =
          !row.transport_mode ||
          ['LOCAL', 'ROAD', 'LOCAL_PURCHASE'].includes(
            String(row.transport_mode).toUpperCase(),
          );

        const currencyCode = (row.currency_code || localCurrency || 'BIF')
          .toString()
          .trim()
          .toUpperCase();
        const amount = row.amount != null ? Number(row.amount) : null;
        const invoiceDate = row.date ? new Date(row.date) : new Date();

        let fxRate: number | null = null;
        let fxRateMissing = false;

        if (currencyCode === localCurrency) {
          fxRate = 1;
        } else {
          fxRate = await this.resolveFxRate(
            currencyCode,
            invoiceDate,
            localCurrency,
          );
          fxRateMissing = fxRate == null;
        }

        const amountLocal =
          amount != null && fxRate != null
            ? Math.round(amount * fxRate * 100) / 100
            : null;

        const expenseBooked = !!acc?.expense_journal_entry_id;
        const isPaid =
          !!pay &&
          (Number(pay.is_posted) === 1 ||
            String(pay.payment_status || '').toUpperCase() === 'PAID');

        let status = row.status ?? (row.active === 0 ? 'CANCELLED' : 'POSTED');
        if (isPaid) status = 'PAID';
        else if (expenseBooked) status = 'EXPENSE_BOOKED';

        return {
          expenseId,
          accountType: row.account_type,
          active: row.active,
          amount,
          chequeAmount:
            row.cheque_amount != null ? Number(row.cheque_amount) : null,
          chequeNumber: row.cheque_number,
          companyKey: toNumberOrNull(row.company_key),
          containerNo: row.container_no,
          date: row.date,
          invoiceNumber: row.invoice_number,
          invoiceOrVoucherNumber: row.invoice_or_voucher_number,
          paymentMethod: row.payment_method,
          remarks: row.remarks,
          supportingAccountsKey: row.supporting_accounts_key,
          transportMode: row.transport_mode,
          currencyKey: toNumberOrNull(row.currency_key),
          parameterKeys: row.parameter_keys,
          userId: toNumberOrNull(row.user_id),
          bankKey: toNumberOrNull(row.bank_key),

          supportingAccountName: row.supporting_account_name,
          currencyCode,
          bankName: row.bank_name,
          isLocal,
          status,
          paymentStatus: isPaid
            ? 'PAID'
            : pay?.payment_status ?? undefined,
          paymentId: pay?.id != null ? Number(pay.id) : null,
          outstandingAmount: isPaid ? 0 : amount ?? 0,

          localCurrency,
          fxRate,
          fxRateMissing,
          amountLocal,
          outstandingAmountLocal: isPaid ? 0 : amountLocal,

          isReimbursementClaim: !!row.is_reimbursement_claim,
          reimbursementStatus: row.reimbursement_status ?? 'Normal',
          reimbursableAmount:
            row.reimbursable_amount != null
              ? Number(row.reimbursable_amount)
              : 0,

          expenseBooked,
          expenseVoucherNumber: acc?.expense_voucher_number ?? null,
          expenseJournalEntryId:
            acc?.expense_journal_entry_id != null
              ? Number(acc.expense_journal_entry_id)
              : null,
        };
      }),
    );
  }

  private async resolveLocalCurrency(
    _companyKey?: number | string | null,
  ): Promise<string> {
    try {
      const rows = await this.accountsDataSource.query(
        `SELECT default_currency FROM company_fiscal_settings ORDER BY id ASC LIMIT 1`,
      );
      const code = rows?.[0]?.default_currency;
      if (code && String(code).trim()) return String(code).trim().toUpperCase();
    } catch {}
    return 'BIF';
  }

  private async resolveFxRate(
    currencyCode: string,
    rateDate: Date,
    localCurrency: string,
  ): Promise<number | null> {
    const code = (currencyCode || localCurrency).toUpperCase();
    if (code === localCurrency.toUpperCase()) return 1;

    const dateStr =
      rateDate instanceof Date
        ? rateDate.toISOString().slice(0, 10)
        : String(rateDate).substring(0, 10);

    const userDb = process.env.USER_DB_NAME?.trim() || 'alchem_user_service';

    const exact = await this.inventoryDataSource.query(
      `
      SELECT COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
       AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE UPPER(TRIM(cm.currency_code)) = ?
        AND DATE(f.forex_rate_date) = DATE(?)
        AND IFNULL(f.is_delete, 0) = 0
        AND IFNULL(f.active_status, 1) = 1
      ORDER BY f.forex_rate_key DESC
      LIMIT 1
      `,
      [code, dateStr],
    );
    if (exact?.length && Number(exact[0].exchange_rate) > 0) {
      return Number(exact[0].exchange_rate);
    }

    const fallback = await this.inventoryDataSource.query(
      `
      SELECT COALESCE(f.market_rate, f.forex_rate_avg) AS exchange_rate
      FROM forex_rate_master f
      INNER JOIN \`${userDb}\`.currency_master cm
        ON cm.currency_key = f.currency_key
       AND CAST(IFNULL(cm.delete_flag, 0) AS UNSIGNED) = 0
      WHERE UPPER(TRIM(cm.currency_code)) = ?
        AND DATE(f.forex_rate_date) <= DATE(?)
        AND IFNULL(f.is_delete, 0) = 0
        AND IFNULL(f.active_status, 1) = 1
      ORDER BY f.forex_rate_date DESC, f.forex_rate_key DESC
      LIMIT 1
      `,
      [code, dateStr],
    );
    if (fallback?.length && Number(fallback[0].exchange_rate) > 0) {
      return Number(fallback[0].exchange_rate);
    }
    return null;
  }
}