// alchem-accounts-api/src/modules/accounting/ap/services/purchase-invoice.service.ts
//
// Flat list of purchase invoices across ALL suppliers (replaces the
// Suppliers -> Supplier Detail drill-down).
//
// Source of truth: inventory.payment_waiting_list (same as getSuppliers /
// getSupplierDetail), joined with supplier_master and commercial_invoice
// (for accounting posting status).

import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { CurrenciesService } from '../../currency/services/currencies.service';
import { BankConfigurationService } from '../../bank/services/bank-configuration.service';

export interface PurchaseInvoiceQuery {
  page?: string;
  limit?: string;
  companyKey?: string;
  supplierIds?: string; // csv of supplier_key
  category?: string; // domestic | international
  postingStatus?: string; // POSTED | NOT_POSTED
  paymentStatus?: string; // csv, e.g. READY_FOR_PAYMENT,PAID
  fromDate?: string; // YYYY-MM-DD (invoice date)
  toDate?: string;
  search?: string; // invoice no or supplier name
}

/** Treat NULL / '' / PENDING as "no voucher yet". */
const PAY_STATUS = `(CASE
  WHEN pw.payment_status IS NULL
    OR UPPER(TRIM(pw.payment_status)) IN ('', 'PENDING') THEN 'READY_FOR_PAYMENT'
  WHEN UPPER(TRIM(pw.payment_status)) = 'BANK_SLIP_GENERATED' THEN 'BANK_SLIP_CREATED'
  ELSE UPPER(TRIM(pw.payment_status)) END)`;

const POSTED = `(CASE WHEN COALESCE(ci.posted, 0) = 1 OR ci.je IS NOT NULL THEN 1 ELSE 0 END)`;
const AMOUNT = `COALESCE(pw.amount_need_to_pay, 0)`;

const FROM_SQL = `
  FROM payment_waiting_list pw
  INNER JOIN supplier_master sm ON sm.supplier_key = pw.supplier_key
  LEFT JOIN (
    SELECT invoice_number, supplier_key,
           MAX(COALESCE(accounting_posted + 0, 0)) AS posted,
           MAX(journal_entry_id)                   AS je
      FROM commercial_invoice
     GROUP BY invoice_number, supplier_key
  ) ci ON ci.invoice_number = pw.invoice_number AND ci.supplier_key = pw.supplier_key
`;

const INTERNATIONAL = `LOWER(COALESCE(sm.supplier_category, 'domestic')) IN ('international','foreign','import')`;

const toNumList = (csv?: string): number[] =>
  (csv ?? '')
    .split(',')
    .map((v) => Number(v.trim()))
    .filter((n) => Number.isFinite(n) && n > 0);

const toStrList = (csv?: string): string[] =>
  (csv ?? '')
    .split(',')
    .map((v) => v.trim().toUpperCase())
    .filter(Boolean);

@Injectable()
export class PurchaseInvoiceService {
  private readonly logger = new Logger(PurchaseInvoiceService.name);

  constructor(
    @InjectDataSource('inventory')
    private readonly inventoryDs: DataSource,
    private readonly currenciesService: CurrenciesService,
    private readonly bankConfigurationService: BankConfigurationService,
  ) {}

  private buildWhere(q: PurchaseInvoiceQuery) {
    const where: string[] = [
      `pw.supplier_key IS NOT NULL`,
      `(pw.deleted = b'0' OR pw.deleted IS NULL)`,
      `(sm.is_delete = 0 OR sm.is_delete IS NULL)`,
      // Only approved payment requests (status values are APPROVED / PENDING_APPROVAL / ...)
      `UPPER(TRIM(COALESCE(pw.status, ''))) = 'APPROVED'`,
    ];
    const params: any[] = [];

    const companyKey = Number(q.companyKey);
    if (Number.isFinite(companyKey) && companyKey > 0) {
      where.push(`pw.company_key = ?`);
      params.push(companyKey);
    }

    const supplierIds = toNumList(q.supplierIds);
    if (supplierIds.length) {
      where.push(`pw.supplier_key IN (${supplierIds.map(() => '?').join(',')})`);
      params.push(...supplierIds);
    }

    const cat = (q.category ?? '').toLowerCase();
    if (cat === 'international') where.push(INTERNATIONAL);
    else if (cat === 'domestic') where.push(`NOT (${INTERNATIONAL})`);

    const posting = (q.postingStatus ?? '').toUpperCase();
    if (posting === 'POSTED') where.push(`${POSTED} = 1`);
    else if (posting === 'NOT_POSTED') where.push(`${POSTED} = 0`);

    const payStatuses = toStrList(q.paymentStatus);
    if (payStatuses.length) {
      where.push(`${PAY_STATUS} IN (${payStatuses.map(() => '?').join(',')})`);
      params.push(...payStatuses);
    }

    if (q.fromDate) {
      where.push(`DATE(pw.invoice_date) >= DATE(?)`);
      params.push(q.fromDate);
    }
    if (q.toDate) {
      where.push(`DATE(pw.invoice_date) <= DATE(?)`);
      params.push(q.toDate);
    }

    const search = (q.search ?? '').trim();
    if (search) {
      where.push(`(pw.invoice_number LIKE ? OR sm.supplier_name LIKE ?)`);
      params.push(`%${search}%`, `%${search}%`);
    }

    return { whereSql: `WHERE ${where.join(' AND ')}`, params };
  }

  private async currencyMap(): Promise<Record<string, string>> {
    const map: Record<string, string> = {};
    const currencies = await this.currenciesService.getCurrencies();
    for (const c of currencies) map[String(c.currency_key)] = c.currency_code;
    return map;
  }

  async list(q: PurchaseInvoiceQuery) {
    const page = Math.max(1, Number(q.page) || 1);
    const limit = Math.min(5000, Math.max(1, Number(q.limit) || 20));
    const offset = (page - 1) * limit;
    const { whereSql, params } = this.buildWhere(q);

    const [rows, summaryRows, ccyMap] = await Promise.all([
      this.inventoryDs.query(
        `
        SELECT
          pw.payment_waiting_id,
          pw.invoice_number,
          pw.invoice_date,
          pw.supplier_key,
          pw.status                  AS approval_status,
          ${PAY_STATUS}              AS payment_status,
          pw.total_amount,
          pw.partial_paid_amount,
          pw.amount_need_to_pay,
          pw.bank_key,
          pw.remark,
          sm.supplier_name,
          sm.supplier_category,
          sm.supplier_currency,
          ${POSTED}                  AS posted,
          ci.je                      AS journal_entry_id
        ${FROM_SQL}
        ${whereSql}
        ORDER BY pw.invoice_date DESC, pw.payment_waiting_id DESC
        LIMIT ${limit} OFFSET ${offset}
        `,
        params,
      ),
      this.inventoryDs.query(
        `
        SELECT
          sm.supplier_currency                                              AS currency_key,
          COUNT(*)                                                          AS total_count,
          COALESCE(SUM(${AMOUNT}), 0)                                       AS total_amount,
          COALESCE(SUM(CASE WHEN ${POSTED} = 0 THEN 1 ELSE 0 END), 0)       AS not_posted_count,
          COALESCE(SUM(CASE WHEN ${POSTED} = 0 THEN ${AMOUNT} ELSE 0 END), 0) AS not_posted_amount,
          COALESCE(SUM(CASE WHEN ${PAY_STATUS} = 'READY_FOR_PAYMENT' THEN 1 ELSE 0 END), 0) AS unpaid_count,
          COALESCE(SUM(CASE WHEN ${PAY_STATUS} = 'READY_FOR_PAYMENT' THEN ${AMOUNT} ELSE 0 END), 0) AS unpaid_amount,
          COALESCE(SUM(CASE WHEN ${PAY_STATUS} = 'PAID' THEN 1 ELSE 0 END), 0) AS paid_count,
          COALESCE(SUM(CASE WHEN ${PAY_STATUS} = 'PAID' THEN ${AMOUNT} ELSE 0 END), 0) AS paid_amount
        ${FROM_SQL}
        ${whereSql}
        GROUP BY sm.supplier_currency
        `,
        params,
      ),
      this.currencyMap(),
    ]);

    // Bank configuration (ledger mapping / slip template) per unique bank on this page
    const bankKeys = Array.from(
      new Set(rows.map((r: any) => (r.bank_key != null ? Number(r.bank_key) : null)).filter(Boolean)),
    ) as number[];
    const bankCfg = new Map<number, any>();
    await Promise.all(
      bankKeys.map(async (key) => {
        try {
          bankCfg.set(key, await this.bankConfigurationService.getBankConfiguration(key));
        } catch (e: any) {
          this.logger.warn(`Bank config failed for bank ${key}: ${e?.message}`);
        }
      }),
    );

    const data = rows.map((r: any) => {
      const bankKey = r.bank_key != null ? Number(r.bank_key) : null;
      const cfg = bankKey ? bankCfg.get(bankKey) : null;
      const cat = String(r.supplier_category ?? 'domestic').toLowerCase();
      return {
        id: Number(r.payment_waiting_id),
        invoiceNumber: r.invoice_number,
        invoiceDate: r.invoice_date,
        supplierId: Number(r.supplier_key),
        supplierName: r.supplier_name ?? '—',
        supplierCategory: ['international', 'foreign', 'import'].includes(cat)
          ? 'INTERNATIONAL'
          : 'DOMESTIC',
        currency: ccyMap[String(r.supplier_currency)] || 'N/A',
        totalAmount: Number(r.total_amount ?? 0),
        paidAmount: Number(r.partial_paid_amount ?? 0),
        payableAmount: Number(r.amount_need_to_pay ?? 0),
        approvalStatus: String(r.approval_status ?? '').toUpperCase(),
        paymentStatus: r.payment_status,
        postingStatus: Number(r.posted) === 1 ? 'POSTED' : 'NOT_POSTED',
        journalEntryId: r.journal_entry_id != null ? Number(r.journal_entry_id) : null,
        remark: r.remark ?? null,
        bankKey,
        bankName: cfg?.bankName ?? null,
        ledgerAccountId: cfg?.ledgerAccountId ?? null,
        ledgerName: cfg?.ledgerName ?? null,
        ledgerCode: cfg?.ledgerCode ?? null,
        bankMappingExists: cfg?.hasLedgerMapping ?? false,
        slipTemplateExists: cfg?.hasSlipTemplate ?? false,
      };
    });

    // Amounts are never added across currencies: one entry per currency.
    const sum = {
      totalCount: 0, notPostedCount: 0, unpaidCount: 0, paidCount: 0,
    };
    const byCurrency = summaryRows.map((s: any) => {
      sum.totalCount += Number(s.total_count ?? 0);
      sum.notPostedCount += Number(s.not_posted_count ?? 0);
      sum.unpaidCount += Number(s.unpaid_count ?? 0);
      sum.paidCount += Number(s.paid_count ?? 0);
      return {
        currency: ccyMap[String(s.currency_key)] || 'N/A',
        totalAmount: Number(s.total_amount ?? 0),
        notPostedAmount: Number(s.not_posted_amount ?? 0),
        unpaidAmount: Number(s.unpaid_amount ?? 0),
        paidAmount: Number(s.paid_amount ?? 0),
      };
    });
    const total = sum.totalCount;

    return {
      data,
      pagination: { page, limit, total },
      summary: { ...sum, byCurrency },
    };
  }

  /** Supplier dropdown options (suppliers that have at least one invoice). */
  async filters(companyKey?: string) {
    const params: any[] = [];
    let companySql = '';
    const ck = Number(companyKey);
    if (Number.isFinite(ck) && ck > 0) {
      companySql = ` AND pw.company_key = ?`;
      params.push(ck);
    }
    const rows = await this.inventoryDs.query(
      `
      SELECT sm.supplier_key AS id, sm.supplier_name AS name, COUNT(*) AS cnt
        FROM payment_waiting_list pw
        INNER JOIN supplier_master sm ON sm.supplier_key = pw.supplier_key
       WHERE pw.supplier_key IS NOT NULL
         AND (pw.deleted = b'0' OR pw.deleted IS NULL)
         AND (sm.is_delete = 0 OR sm.is_delete IS NULL)
         AND UPPER(TRIM(COALESCE(pw.status, ''))) = 'APPROVED'
         ${companySql}
       GROUP BY sm.supplier_key, sm.supplier_name
       ORDER BY sm.supplier_name ASC
      `,
      params,
    );
    return {
      suppliers: rows.map((r: any) => ({
        id: Number(r.id),
        name: r.name,
        count: Number(r.cnt),
      })),
    };
  }
}