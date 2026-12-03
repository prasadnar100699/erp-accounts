// src/modules/accounting/payables/services/purchase-expense.service.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { PurchaseExpenseRepository } from '../repositories/purchase-expense.repository';
import { ExonerationPaymentController } from '../controllers/exoneration-payment.controller';
import { ExonerationPaymentService } from '../services/exoneration-payment.service';
import { ExonerationPaymentRepository } from '../repositories/exoneration-payment.repository';
import { PurchaseExpenseFilterDto } from '../dto/filters/purchase-expense-filter.dto';
import { ExpenseAttributeFilterDto } from '../dto/filters/expense-attribute-filter.dto';
import { assertDateRange, toBit } from '../utils/filter.util';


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


  async getFilterOptions(companyKey?: number) {
    return this.repo.findFilterOptions(companyKey);
  }

  async getList(companyKey?: number, filters: PurchaseExpenseFilterDto = {}) {
    assertDateRange(filters.date_from, filters.date_to);

    const includeExpenses = filters.type !== 'Exoneration';
    const includeExonerations =
      filters.type !== 'Purchase Expense' && this.canMatchExoneration(filters);

    const [peRows, exoRows] = await Promise.all([
      includeExpenses
        ? this.repo.findPurchaseExpenses(companyKey, filters)
        : Promise.resolve([] as any[]),
      includeExonerations
        ? this.repo.findExonerations(companyKey, filters)
        : Promise.resolve([] as any[]),
    ]);

    const purchaseExpenses = await this.mapRows(peRows, companyKey);

    const peItems = purchaseExpenses.map((item) => ({
      ...item,
      type: 'Purchase Expense' as const,
    }));

    const localCurrency = await this.resolveLocalCurrency(companyKey);

    // ── Exoneration accounting + payment status ───────────────────
    const exoIds = exoRows
      .map((ex) => Number(ex.exonaration_id))
      .filter(Boolean);

    let exoAccMap = new Map<number, any>();
    let exoPayMap = new Map<number, any>();
    let exoJournalMap = new Map<number, any>();

    if (exoIds.length) {
      const placeholders = exoIds.map(() => '?').join(',');
      const [accRows, payRows, journalRows] = await Promise.all([
        this.accountsDataSource
          .query(
            `
            SELECT exoneration_id, expense_journal_entry_id, expense_voucher_number, payment_id
            FROM exoneration_accounting
            WHERE exoneration_id IN (${placeholders})
            `,
            exoIds,
          )
          .catch(() => []),
        this.accountsDataSource
          .query(
            `
            SELECT id, exoneration_id, payment_status, is_posted, voucher_number
            FROM exoneration_payments
            WHERE exoneration_id IN (${placeholders})
            `,
            exoIds,
          )
          .catch(() => []),
        this.accountsDataSource
          .query(
            `
            SELECT
              id,
              is_posted,
              posted_at,
              posted_by,
              voucher_number
            FROM journal_entries
            WHERE id IN (
              SELECT expense_journal_entry_id
              FROM exoneration_accounting
              WHERE exoneration_id IN (${placeholders})
                AND expense_journal_entry_id IS NOT NULL
            )
            `,
            exoIds,
          )
          .catch(() => []),
      ]);
      exoAccMap = new Map(
        (accRows as any[]).map((a) => [Number(a.exoneration_id), a]),
      );
      exoPayMap = new Map(
        (payRows as any[]).map((p) => [Number(p.exoneration_id), p]),
      );

      exoJournalMap = new Map(
        (journalRows as any[]).map((j) => [Number(j.id), j]),
      );
    }

    const exoItems = exoRows.map((ex) => {
      const exoId = Number(ex.exonaration_id);
      const amount = ex.amount != null ? Number(ex.amount) : null;
      const penalty = ex.penalty_amount != null ? Number(ex.penalty_amount) : 0;
      const totalAmount = (amount ?? 0) + penalty;
      const now = new Date();
      const expiry = ex.exoneration_expiry_date
        ? new Date(ex.exoneration_expiry_date)
        : null;
      const displayAmount = totalAmount > 0 ? totalAmount : (amount ?? 0);

      const acc = exoAccMap.get(exoId);
      const pay = exoPayMap.get(exoId);

      const expenseJournalEntryId =
        acc?.expense_journal_entry_id != null
          ? Number(acc.expense_journal_entry_id)
          : null;

      const expenseBooked = expenseJournalEntryId != null;

      const expenseJournal = expenseJournalEntryId
        ? exoJournalMap.get(expenseJournalEntryId)
        : null;

      const expenseJournalPosted =
        !!expenseJournal &&
        Number(expenseJournal.is_posted) === 1;

      const paymentPosted =
        !!pay &&
        (
          Number(pay.is_posted) === 1 ||
          String(pay.payment_status || '').toUpperCase() === 'PAID'
        );

      let accountingStatus:
        | 'CANCELLED'
        | 'NOT_BOOKED'
        | 'EXPENSE_BOOKED'
        | 'POSTED';

      // `is_active` can legitimately be NULL for exoneration records.
      // Do not treat NULL as inactive: Number(null) === 0 in JavaScript.
      if (ex.is_active != null && Number(ex.is_active) === 0) {
        accountingStatus = 'CANCELLED';
      } else if (!expenseBooked) {
        accountingStatus = 'NOT_BOOKED';
      } else if (!expenseJournalPosted) {
        accountingStatus = 'EXPENSE_BOOKED';
      } else {
        accountingStatus = 'POSTED';
      }

      const paymentStatus = pay
        ? String(pay.payment_status || '').toUpperCase()
        : 'UNPAID';

      let status: string = accountingStatus;
      if (paymentPosted) status = 'PAID';

      return {
        expenseId: -exoId, // keep list key unique vs PE
        type: 'Exoneration' as const,
        accountType: null,
        active: ex.is_active,
        amount: displayAmount,
        chequeAmount: null,
        chequeNumber: ex.check_no ?? null,
        companyKey: toNumberOrNull(ex.company_key),
        containerNo: ex.container_number ?? null,
        date: ex.date,
        invoiceNumber: null,
        invoiceOrVoucherNumber: ex.check_no
          ? `EXO-${ex.check_no}`
          : `EXO-${exoId}`,
        paymentMethod: 'CHEQUE', // drives non-cash action path on FE
        remarks: penalty > 0 ? `Penalty: ${penalty}` : null,
        supportingAccountsKey: null,
        transportMode: null,
        currencyKey: null,
        parameterKeys: null,
        userId: null,
        bankKey: null,

        supportingAccountName: null,
        currencyCode: localCurrency,
        bankName: null,
        isLocal: true,
        status,
        accountingStatus,
        paymentStatus,
        paymentId: pay?.id != null ? Number(pay.id) : null,
        outstandingAmount: paymentPosted ? 0 : displayAmount,

        localCurrency,
        fxRate: 1,
        fxRateMissing: false,
        amountLocal: displayAmount,
        outstandingAmountLocal: paymentPosted ? 0 : displayAmount,

        isReimbursementClaim: false,
        reimbursementStatus: 'Normal',
        reimbursableAmount: 0,

        expenseBooked,
        expenseVoucherNumber: acc?.expense_voucher_number ?? null,
        expenseJournalEntryId,
        expenseJournalPosted,
        expenseBookedAt: acc?.expense_booked_at ?? null,
        expenseJournalPostedAt: expenseJournal?.posted_at ?? null,
        paymentPosted,

        hasExoneration: true,
        exonerationAmount: amount ?? 0,
        exonerationPenaltyAmount: penalty,
        exonerationExpiryDate: expiry,
        exonerationExpired: expiry ? expiry < now : false,
        exonerations: [
          {
            exonerationId: exoId,
            amount: amount,
            checkNo: ex.check_no,
            date: ex.date,
            penaltyAmount: penalty > 0 ? penalty : null,
            penaltyCheckNo: ex.penalty_check_no,
            penaltyDate: ex.penalty_date,
            expiryDate: ex.exoneration_expiry_date,
          },
        ],
        exonerationId: exoId,
      };
    });

    const all = [...peItems, ...exoItems].sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      return db - da;
    });

    // Filters on values that only exist after the accounts-DB lookup.
    return all.filter((item) => this.matchesComputedFilters(item, filters));
  }

  /**
   * Exonerations have no account type, supporting account, bank or transport,
   * are never reimbursement claims, and are treated as cheque payments.
   */
  private canMatchExoneration(filters: PurchaseExpenseFilterDto): boolean {
    return (
      !filters.account_type &&
      !filters.supporting_account_key &&
      !filters.bank_key &&
      !filters.transport_mode &&
      filters.reimbursement !== 'YES' &&
      (!filters.payment_method ||
        filters.payment_method.trim().toUpperCase() === 'CHEQUE')
    );
  }

  private matchesComputedFilters(
    item: {
      status: string;
      paymentStatus: string;
      paymentPosted: boolean;
      expenseBooked: boolean;
      currencyCode: string;
    },
    filters: PurchaseExpenseFilterDto,
  ): boolean {
    if (filters.status && item.status !== filters.status) return false;

    if (filters.payment_status) {
      const paymentStatus = item.paymentPosted ? 'PAID' : item.paymentStatus;
      if (paymentStatus !== filters.payment_status) return false;
    }

    if (
      filters.expense_booked &&
      item.expenseBooked !== (filters.expense_booked === 'YES')
    ) {
      return false;
    }

    if (
      filters.currency_code &&
      String(item.currencyCode).toUpperCase() !==
        filters.currency_code.trim().toUpperCase()
    ) {
      return false;
    }

    return true;
  }

  async getCashList(companyKey?: number, filters: ExpenseAttributeFilterDto = {}) {
    assertDateRange(filters.date_from, filters.date_to);
    const rows = await this.repo.findCashPurchaseExpenses(companyKey, filters);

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
    const items = await this.mapRows(unpaid, companyKey);
    return items.filter((item) => this.matchesComputedFilters(item, filters));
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
    let journalMap = new Map<number, any>();

    if (expenseIds.length) {
      const placeholders = expenseIds.map(() => '?').join(',');

      const [accountingRows, paymentRows, journalRows] =
        await Promise.all([
          this.accountsDataSource.query(
            `
            SELECT
              expense_id,
              company_key,
              expense_journal_entry_id,
              expense_voucher_number,
              expense_booked_at,
              payment_id
            FROM purchase_expense_accounting
            WHERE expense_id IN (${placeholders})
            `,
            expenseIds,
          ).catch(() => []),

          this.accountsDataSource.query(
            `
            SELECT
              id,
              expense_id,
              payment_status,
              is_posted,
              journal_entry_id,
              voucher_number
            FROM purchase_expense_payments
            WHERE expense_id IN (${placeholders})
            `,
            expenseIds,
          ).catch(() => []),

          this.accountsDataSource.query(
            `
            SELECT
              id,
              is_posted,
              posted_at,
              posted_by,
              voucher_number
            FROM journal_entries
            WHERE id IN (
              SELECT expense_journal_entry_id
              FROM purchase_expense_accounting
              WHERE expense_id IN (${placeholders})
                AND expense_journal_entry_id IS NOT NULL
            )
            `,
            expenseIds,
          ).catch(() => []),
        ]);

      accountingMap = new Map(
        (accountingRows as any[]).map((a) => [
          Number(a.expense_id),
          a,
        ]),
      );

      paymentMap = new Map(
        (paymentRows as any[]).map((p) => [
          Number(p.expense_id),
          p,
        ]),
      );

      journalMap = new Map(
        (journalRows as any[]).map((j) => [
          Number(j.id),
          j,
        ]),
      );
    }

    // ── Exoneration lookup (by container_no + company_key) ─────────────
    const exonerationRows = await this.repo
      .findExonerationsByContainers(rows.map((r) => r.container_no))
      .catch(() => []);

    const exonerationMap = new Map<string, any[]>();
    for (const ex of exonerationRows as any[]) {
      const key = `${Number(ex.company_key)}|${String(ex.container_number).trim()}`;
      const list = exonerationMap.get(key) ?? [];
      list.push(ex);
      exonerationMap.set(key, list);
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

        const expenseJournalEntryId =
          acc?.expense_journal_entry_id != null
            ? Number(acc.expense_journal_entry_id)
            : null;

        const expenseBooked = expenseJournalEntryId != null;

        const expenseJournal = expenseJournalEntryId
          ? journalMap.get(expenseJournalEntryId)
          : null;

        const expenseJournalPosted =
          !!expenseJournal &&
          Number(expenseJournal.is_posted) === 1;

        const paymentPosted =
          !!pay &&
          (
            Number(pay.is_posted) === 1 ||
            String(pay.payment_status || '').toUpperCase() === 'PAID'
          );

        let accountingStatus:
          | 'CANCELLED'
          | 'NOT_BOOKED'
          | 'EXPENSE_BOOKED'
          | 'POSTED';

        if (Number(row.active) === 0) {
          accountingStatus = 'CANCELLED';
        } else if (!expenseBooked) {
          accountingStatus = 'NOT_BOOKED';
        } else if (!expenseJournalPosted) {
          accountingStatus = 'EXPENSE_BOOKED';
        } else {
          accountingStatus = 'POSTED';
        }

        const paymentStatus = pay
          ? String(pay.payment_status || '').toUpperCase()
          : 'UNPAID';

        let status:
          | 'CANCELLED'
          | 'NOT_BOOKED'
          | 'EXPENSE_BOOKED'
          | 'POSTED'
          | 'PAID' = accountingStatus;

        if (paymentPosted) {
          status = 'PAID';
        }

        // ── Exoneration for this expense ──
        const exKey = `${Number(row.company_key)}|${String(row.container_no ?? '').trim()}`;
        const exRecords = exonerationMap.get(exKey) ?? [];
        const now = new Date();

        const exonerationAmount = exRecords.reduce(
          (s, e) => s + Number(e.amount ?? 0),
          0,
        );
        const exonerationPenaltyAmount = exRecords.reduce(
          (s, e) => s + Number(e.penalty_amount ?? 0),
          0,
        );
        const latestExpiry =
          exRecords
            .map((e) =>
              e.exoneration_expiry_date
                ? new Date(e.exoneration_expiry_date)
                : null,
            )
            .filter((d): d is Date => !!d)
            .sort((a, b) => b.getTime() - a.getTime())[0] ?? null;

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
          accountingStatus,
          paymentStatus,
          paymentId: pay?.id != null ? Number(pay.id) : null,
          outstandingAmount: paymentPosted ? 0 : (amount ?? 0),

          localCurrency,
          fxRate,
          fxRateMissing,
          amountLocal,
          outstandingAmountLocal: paymentPosted ? 0 : amountLocal,

          isReimbursementClaim: toBit(row.is_reimbursement_claim),
          reimbursementStatus: row.reimbursement_status ?? 'Normal',
          reimbursableAmount:
            row.reimbursable_amount != null
              ? Number(row.reimbursable_amount)
              : 0,

          expenseBooked,
          expenseVoucherNumber: acc?.expense_voucher_number ?? null,
          expenseJournalEntryId,
          expenseJournalPosted,
          expenseBookedAt: acc?.expense_booked_at ?? null,
          expenseJournalPostedAt: expenseJournal?.posted_at ?? null,
          paymentPosted,

          // ── Exoneration ──
          hasExoneration: exRecords.length > 0,
          exonerationAmount,
          exonerationPenaltyAmount,
          exonerationExpiryDate: latestExpiry,
          exonerationExpired: latestExpiry ? latestExpiry < now : false,
          exonerations: exRecords.map((e) => ({
            exonerationId: Number(e.exonaration_id),
            amount: e.amount != null ? Number(e.amount) : null,
            checkNo: e.check_no,
            date: e.date,
            penaltyAmount:
              e.penalty_amount != null ? Number(e.penalty_amount) : null,
            penaltyCheckNo: e.penalty_check_no,
            penaltyDate: e.penalty_date,
            expiryDate: e.exoneration_expiry_date,
          })),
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
