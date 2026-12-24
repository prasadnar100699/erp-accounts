// src/modules/accounting/sales-reports/credit/repositories/credit-sales-report.repository.ts
//
// RULE (same as the cash report): every SQL statement touches ONE database.
//   * Sales DB    -> invoices, collections, aging, credit-limit maths (one SQL)
//   * Accounts DB -> credit-note map, receipts, manual adjustments, journal lines
// Credit notes live in the Accounts DB (ar_invoice_state), so they are resolved
// first and injected into the Sales SQL as a literal CASE map.
//
// "Credit" invoices = every approved-or-not invoice whose client_payment_mode is
// not CASH (Credit / Both / NULL) -- identical to the AR module's rule.
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CreditSalesReportQueryDto } from '../dto/credit-sales-report.dto';
import {
  AdjustmentView,
  CreditInvoiceRaw,
  CreditSalesReportSummary,
  JournalLineView,
  ReceiptView,
} from '../interfaces/credit-sales-report.interface';
import { notCashPaymentModeSql } from '../../../ar/utils/payment-mode.util';
import { ARInvoiceState } from '../../../entities/ar-invoice-state.entity';
import { ARReceipt } from '../../../entities/ar-receipt.entity';
import { ARReceiptAllocation } from '../../../entities/ar-receipt-allocation.entity';
import { ARManualAdjustment } from '../../../entities/ar-manual-adjustment.entity';

const ph = (a: unknown[]) => a.map(() => '?').join(',');
const MAX_CN_ROWS = 5000;

/** Request-scoped inputs that get baked into the SQL text. */
export interface ReportCtx {
  /** validated YYYY-MM-DD, safe to inline */
  asOf: string;
  /** sales_inv_id -> credit note amount */
  cn: Map<number, number>;
}

const AGING_SQL: Record<string, string> = {
  NOT_DUE: 'not_due',
  D1_30: '0-30',
  D31_60: '31-60',
  D61_90: '61-90',
  D90_PLUS: '90+',
};

const SORT_SQL = (f: Frag, key?: string) => {
  switch (key) {
    case 'DUE_DATE': return f.DUE;
    case 'NET': return `(${f.NET} + ${f.DISCOUNT})`;
    case 'OUTSTANDING': return f.OUT;
    case 'DAYS_OVERDUE': return f.DAYS_OVERDUE;
    case 'CUSTOMER': return 'cm.client_name';
    default: return f.INV_DATE;
  }
};

interface Frag {
  IS_APPROVED: string;
  INV_DATE: string;
  NET: string;
  TAX: string;
  TOTAL_AMT: string;
  DISCOUNT: string;
  COLLECTED: string;
  CN: string;
  OUT: string;
  DAYS: string;
  DUE: string;
  DIFF: string;
  DAYS_OVERDUE: string;
  BUCKET: string;
  PSTATUS: string;
  LSTATUS: string;
}

@Injectable()
export class CreditSalesReportRepository {
  private readonly logger = new Logger(CreditSalesReportRepository.name);
  private readonly userDb = process.env.USER_DB_NAME?.trim() || 'alchem_user_service';

  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  // ───────────────────────── context (Accounts DB) ──────────────────────────

  private todayLocal(): string {
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  /**
   * Credit notes applied to invoices. ARInvoiceStateRepository.applyCreditNote
   * lowers invoice_amount but leaves book_value untouched, so the difference
   * is the credit note total for that invoice.
   */
  private async loadCreditNotes(): Promise<Map<number, number>> {
    const out = new Map<number, number>();
    try {
      const table = this.accountsDs.getMetadata(ARInvoiceState).tableName;
      const rows = await this.accountsDs.query(
        `SELECT source_invoice_id, (book_value - invoice_amount) AS cn
           FROM \`${table}\`
          WHERE source_invoice_id IS NOT NULL
            AND book_value IS NOT NULL
            AND (book_value - invoice_amount) > 0.005
          LIMIT ${MAX_CN_ROWS}`,
      );
      for (const r of rows) out.set(Number(r.source_invoice_id), Number(r.cn));
    } catch (e) {
      this.logger.warn(`Credit-note lookup failed, continuing without it: ${(e as Error).message}`);
    }
    return out;
  }

  async buildCtx(asOfDate?: string): Promise<ReportCtx> {
    const asOf = asOfDate && /^\d{4}-\d{2}-\d{2}$/.test(asOfDate) ? asOfDate : this.todayLocal();
    return { asOf, cn: await this.loadCreditNotes() };
  }

  // ───────────────────────── SQL fragments ──────────────────────────────────

  private cnSql(ctx: ReportCtx, a: string): string {
    if (!ctx.cn.size) return '0';
    const whens = [...ctx.cn.entries()]
      .map(([id, v]) => `WHEN ${Math.trunc(Number(id))} THEN ${Number(v).toFixed(2)}`)
      .join(' ');
    return `(CASE ${a}.sales_inv_id ${whens} ELSE 0 END)`;
  }

  /** All derived SQL expressions for a sales_head alias. `cm` must be joined for DAYS/LSTATUS. */
  private frag(a: string, ctx: ReportCtx): Frag {
    const IS_APPROVED = `UPPER(TRIM(COALESCE(${a}.approval_status, ''))) = 'APPROVED'`;
    const INV_DATE = `COALESCE(${a}.invoice_date, ${a}.entry_date)`;
    const NET = `COALESCE(${a}.final_total, 0)`;
    const TAX = `COALESCE(${a}.tax_amount, 0)`;
    const TOTAL_AMT = `COALESCE(NULLIF(${a}.final_amount, 0), ${NET} + ${TAX})`;
    const DISCOUNT = `COALESCE(
      NULLIF(${a}.discount_amount, 0),
      (SELECT SUM((spd.product_qty * spd.product_rate) * spd.discount / 100)
         FROM sales_product_details spd
        WHERE spd.product_price_category = 'WHOLESALE'
          AND spd.sales_inv_details = ${a}.sales_inv_id),
      0)`;
    const COLLECTED = `COALESCE(${a}.received_amount, 0)`;
    const CN = this.cnSql(ctx, a);
    const BAL = `(${TOTAL_AMT} - ${COLLECTED} - ${CN})`;
    const OUT = `(CASE WHEN ${IS_APPROVED} AND ${BAL} > 0.005 THEN ${BAL} ELSE 0 END)`;

    // client_master.credit_period: leading digits -> N days; immediate terms -> 0; blank -> 30.
    const DAYS = `(CASE
      WHEN TRIM(COALESCE(cm.credit_period, '')) REGEXP '^[0-9]+'
        THEN CAST(TRIM(cm.credit_period) AS UNSIGNED)
      WHEN UPPER(TRIM(COALESCE(cm.credit_period, ''))) IN ('IMMEDIATE', 'COD', 'CASH', 'DUE ON RECEIPT')
        THEN 0
      ELSE 30
    END)`;
    const DUE = `DATE_ADD(DATE(${INV_DATE}), INTERVAL ${DAYS} DAY)`;
    const DIFF = `DATEDIFF('${ctx.asOf}', ${DUE})`;
    const DAYS_OVERDUE = `(CASE WHEN ${OUT} > 0 THEN GREATEST(${DIFF}, 0) ELSE 0 END)`;

    const BUCKET = `(CASE
      WHEN NOT (${IS_APPROVED}) THEN 'NA'
      WHEN ${OUT} <= 0 THEN 'SETTLED'
      WHEN ${DIFF} <= 0 THEN 'not_due'
      WHEN ${DIFF} <= 30 THEN '0-30'
      WHEN ${DIFF} <= 60 THEN '31-60'
      WHEN ${DIFF} <= 90 THEN '61-90'
      ELSE '90+' END)`;

    const PSTATUS = `(CASE
      WHEN NOT (${IS_APPROVED}) THEN 'NOT_APPROVED'
      WHEN ${OUT} <= 0 THEN 'PAID'
      WHEN (${COLLECTED} + ${CN}) > 0.01 THEN 'PARTIAL'
      ELSE 'UNPAID' END)`;

    const LIMIT = `COALESCE(cm.credit_amount, 0)`;
    const LSTATUS = `(CASE
      WHEN ${LIMIT} <= 0 THEN 'NO_LIMIT'
      WHEN COALESCE(co.client_out, 0) > ${LIMIT} THEN 'EXCEEDED'
      WHEN COALESCE(co.client_out, 0) >= ${LIMIT} * 0.8 THEN 'NEAR_LIMIT'
      ELSE 'WITHIN_LIMIT' END)`;

    return {
      IS_APPROVED, INV_DATE, NET, TAX, TOTAL_AMT, DISCOUNT, COLLECTED, CN, OUT,
      DAYS, DUE, DIFF, DAYS_OVERDUE, BUCKET, PSTATUS, LSTATUS,
    };
  }

  /** Customer's open balance on earlier invoices (current balances, ordered by date then id). */
  private prevSql(ctx: ReportCtx, F: Frag): string {
    const P = this.frag('p', ctx);
    return `(SELECT COALESCE(SUM(${P.OUT}), 0)
               FROM sales_head p
              WHERE p.client_id = sh.client_id
                AND ${notCashPaymentModeSql('p')}
                AND ${P.IS_APPROVED}
                AND (${P.INV_DATE} < ${F.INV_DATE}
                     OR (${P.INV_DATE} = ${F.INV_DATE} AND p.sales_inv_id < sh.sales_inv_id)))`;
  }

  /** FROM + per-customer outstanding derived table (used for credit-limit status). */
  private fromSql(ctx: ReportCtx): string {
    const P = this.frag('p', ctx);
    return `FROM sales_head sh
      LEFT JOIN client_master cm ON cm.client_id = sh.client_id
      LEFT JOIN (
        SELECT p.client_id, SUM(${P.OUT}) AS client_out
          FROM sales_head p
         WHERE ${notCashPaymentModeSql('p')} AND ${P.IS_APPROVED}
         GROUP BY p.client_id
      ) co ON co.client_id = sh.client_id`;
  }

  private ids(csv?: string): number[] {
    return (csv ?? '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isSafeInteger(n) && n > 0);
  }

  private buildWhere(q: CreditSalesReportQueryDto, ctx: ReportCtx) {
    const F = this.frag('sh', ctx);
    const where: string[] = [notCashPaymentModeSql('sh')];
    const params: any[] = [];

    if (q.companyKey != null) { where.push(`sh.company_key = ?`); params.push(q.companyKey); }

    const deptIds = this.ids(q.departmentIds);
    if (deptIds.length) { where.push(`sh.department_id IN (${ph(deptIds)})`); params.push(...deptIds); }
    const clientIds = this.ids(q.clientIds);
    if (clientIds.length) { where.push(`sh.client_id IN (${ph(clientIds)})`); params.push(...clientIds); }

    if (q.customerCategory && q.customerCategory !== 'ALL') {
      where.push(`UPPER(TRIM(COALESCE(cm.client_type, ''))) = ?`);
      params.push(q.customerCategory);
    }

    const ap = q.approvalStatus ?? 'APPROVED';
    if (ap !== 'ALL') {
      where.push(`UPPER(TRIM(COALESCE(sh.approval_status, ''))) = ?`);
      params.push(ap);
    }
    if (q.obrStatus && q.obrStatus !== 'ALL') {
      where.push(`UPPER(TRIM(COALESCE(sh.obr_status, ''))) = ?`);
      params.push(q.obrStatus);
    }
    if (q.createdBy) { where.push(`sh.user_id = ?`); params.push(q.createdBy); }
    if (q.approvedBy) {
      where.push(`${F.IS_APPROVED} AND TRIM(sh.pending_by) = ?`);
      params.push(String(q.approvedBy));
    }

    if (q.paymentStatus && q.paymentStatus !== 'ALL') {
      where.push(`${F.PSTATUS} = ?`);
      params.push(q.paymentStatus);
    }
    if (q.creditLimitStatus && q.creditLimitStatus !== 'ALL') {
      where.push(`${F.LSTATUS} = ?`);
      params.push(q.creditLimitStatus);
    }
    if (q.agingBucket && q.agingBucket !== 'ALL') {
      if (q.agingBucket === 'OVERDUE') where.push(`${F.DAYS_OVERDUE} > 0`);
      else if (q.agingBucket === 'SETTLED') where.push(`${F.BUCKET} = 'SETTLED'`);
      else if (AGING_SQL[q.agingBucket]) { where.push(`${F.BUCKET} = ?`); params.push(AGING_SQL[q.agingBucket]); }
    }
    if (q.minOutstanding) { where.push(`${F.OUT} >= ?`); params.push(q.minOutstanding); }

    if (q.fromDate) { where.push(`DATE(${F.INV_DATE}) >= ?`); params.push(q.fromDate); }
    if (q.toDate) { where.push(`DATE(${F.INV_DATE}) <= ?`); params.push(q.toDate); }
    if (q.dueFromDate) { where.push(`${F.DUE} >= ?`); params.push(q.dueFromDate); }
    if (q.dueToDate) { where.push(`${F.DUE} <= ?`); params.push(q.dueToDate); }

    const s = q.search?.trim();
    if (s) {
      const like = `%${s}%`;
      where.push(`(sh.sales_inv_no LIKE ? OR sh.obr_invoice_no LIKE ? OR cm.client_name LIKE ?
                   OR CAST(sh.client_id AS CHAR) LIKE ?)`);
      params.push(like, like, like, like);
    }

    return { whereSql: `WHERE ${where.join(' AND ')}`, params, F };
  }

  private selectSql(ctx: ReportCtx, F: Frag) {
    return `SELECT
      sh.sales_inv_id AS invoice_id,
      sh.sales_inv_no AS invoice_no,
      COALESCE(sh.client_payment_mode, '') AS payment_mode,
      ${F.INV_DATE} AS invoice_date,
      sh.client_id, cm.client_name, cm.client_type,
      sh.company_key, sh.department_id,
      sh.approval_status, sh.approve_date, sh.pending_by, sh.user_id,
      sh.obr_status, sh.obr_invoice_no, sh.obr_date,
      CASE WHEN COALESCE(sh.accounting_posted, 0) = 1 THEN 1 ELSE 0 END AS posted,
      sh.accounting_posted_at AS posted_at,
      sh.journal_entry_id,
      ${F.DAYS} AS credit_days,
      ${F.DUE} AS due_date,
      ${F.DAYS_OVERDUE} AS days_overdue,
      ${F.BUCKET} AS aging_category,
      ${F.PSTATUS} AS payment_status,
      ${F.LSTATUS} AS limit_status,
      COALESCE(cm.credit_amount, 0) AS credit_limit,
      COALESCE(co.client_out, 0) AS customer_outstanding,
      ${this.prevSql(ctx, F)} AS previous_outstanding,
      ${F.NET} AS net_amount,
      ${F.TAX} AS tax_amount,
      ${F.TOTAL_AMT} AS total_amount,
      ${F.DISCOUNT} AS discount_amount,
      ${F.COLLECTED} AS collected_amount,
      ${F.CN} AS credit_note_amount,
      ${F.OUT} AS outstanding_amount
    ${this.fromSql(ctx)}`;
  }

  // ───────────────────────── Sales DB queries ───────────────────────────────

  async findInvoices(
    q: CreditSalesReportQueryDto,
    ctx: ReportCtx,
    paging?: { page: number; limit: number },
  ): Promise<{ rows: CreditInvoiceRaw[]; total: number }> {
    const { whereSql, params, F } = this.buildWhere(q, ctx);

    const countRows = await this.salesDs.query(
      `SELECT COUNT(*) AS total ${this.fromSql(ctx)} ${whereSql}`,
      params,
    );
    const total = Number(countRows?.[0]?.total ?? 0);

    const dir = q.sortOrder === 'asc' ? 'ASC' : 'DESC';
    let sql = `${this.selectSql(ctx, F)} ${whereSql}
               ORDER BY ${SORT_SQL(F, q.sortBy)} ${dir}, sh.sales_inv_id ${dir}`;
    const dataParams = [...params];
    if (paging) {
      sql += ` LIMIT ? OFFSET ?`;
      dataParams.push(paging.limit, (paging.page - 1) * paging.limit);
    }
    const rows = await this.salesDs.query(sql, dataParams);
    return { rows: rows.map((r: any) => this.mapRaw(r)), total };
  }

  async findInvoiceById(invoiceId: number, ctx: ReportCtx): Promise<CreditInvoiceRaw | null> {
    const F = this.frag('sh', ctx);
    const rows = await this.salesDs.query(
      `${this.selectSql(ctx, F)} WHERE sh.sales_inv_id = ? AND ${notCashPaymentModeSql('sh')} LIMIT 1`,
      [invoiceId],
    );
    return rows?.[0] ? this.mapRaw(rows[0]) : null;
  }

  async getSummary(q: CreditSalesReportQueryDto, ctx: ReportCtx): Promise<CreditSalesReportSummary> {
    const { whereSql, params, F } = this.buildWhere(q, ctx);
    const bucketSum = (b: string) =>
      `COALESCE(SUM(CASE WHEN ${F.BUCKET} = '${b}' THEN ${F.OUT} ELSE 0 END), 0)`;

    const rows = await this.salesDs.query(
      `SELECT
         COUNT(*) AS cnt,
         COUNT(DISTINCT sh.client_id) AS customers,
         COALESCE(SUM(${F.NET} + ${F.DISCOUNT}), 0) AS gross,
         COALESCE(SUM(${F.DISCOUNT}), 0) AS discount,
         COALESCE(SUM(${F.TAX}), 0) AS tax,
         COALESCE(SUM(${F.NET} + ${F.DISCOUNT}), 0) AS net,
         COALESCE(SUM(${F.TOTAL_AMT}), 0) AS total,
         COALESCE(SUM(${F.COLLECTED}), 0) AS collected,
         COALESCE(SUM(${F.CN}), 0) AS cn,
         COALESCE(SUM(${F.OUT}), 0) AS outstanding,
         COALESCE(SUM(CASE WHEN ${F.DAYS_OVERDUE} > 0 THEN ${F.OUT} ELSE 0 END), 0) AS overdue_amt,
         COALESCE(SUM(CASE WHEN ${F.DAYS_OVERDUE} > 0 THEN 1 ELSE 0 END), 0) AS overdue_cnt,
         COUNT(DISTINCT CASE WHEN ${F.LSTATUS} = 'EXCEEDED' THEN sh.client_id END) AS over_limit,
         ${bucketSum('not_due')} AS b_nd,
         ${bucketSum('0-30')} AS b_30,
         ${bucketSum('31-60')} AS b_60,
         ${bucketSum('61-90')} AS b_90,
         ${bucketSum('90+')} AS b_90p
       ${this.fromSql(ctx)} ${whereSql}`,
      params,
    );
    const s = rows?.[0] ?? {};
    const n = (v: any) => Number(v ?? 0);
    const net = n(s.net);
    const total = n(s.total);
    const cn = n(s.cn);
    const collected = n(s.collected);
    const base = total - cn;
    return {
      invoiceCount: n(s.cnt),
      customerCount: n(s.customers),
      grossAmount: n(s.gross),
      discountAmount: n(s.discount),
      taxAmount: n(s.tax),
      netAmount: net,
      totalAmount: total,
      collectedAmount: collected,
      creditNoteAmount: cn,
      outstandingAmount: n(s.outstanding),
      overdueAmount: n(s.overdue_amt),
      overdueCount: n(s.overdue_cnt),
      collectionRate: base > 0 ? Math.min(100, Math.round((collected / base) * 1000) / 10) : 0,
      overLimitCustomers: n(s.over_limit),
      aging: {
        notDue: n(s.b_nd),
        d1_30: n(s.b_30),
        d31_60: n(s.b_60),
        d61_90: n(s.b_90),
        d90Plus: n(s.b_90p),
      },
    };
  }

  private mapRaw(r: any): CreditInvoiceRaw {
    const n = (v: any) => Number(v ?? 0);
    const nn = (v: any) => (v != null ? Number(v) : null);
    return {
      invoice_id: Number(r.invoice_id),
      invoice_no: r.invoice_no ?? null,
      payment_mode: String(r.payment_mode ?? ''),
      invoice_date: r.invoice_date ?? null,
      client_id: nn(r.client_id),
      client_name: r.client_name ?? null,
      client_type: r.client_type ?? null,
      company_key: nn(r.company_key),
      department_id: nn(r.department_id),
      approval_status: r.approval_status ?? null,
      approve_date: r.approve_date ?? null,
      pending_by: r.pending_by ?? null,
      user_id: nn(r.user_id),
      obr_status: r.obr_status ?? null,
      obr_invoice_no: r.obr_invoice_no ?? null,
      obr_date: r.obr_date ?? null,
      posted: n(r.posted),
      posted_at: r.posted_at ?? null,
      journal_entry_id: nn(r.journal_entry_id),
      credit_days: n(r.credit_days),
      due_date: r.due_date ?? null,
      days_overdue: n(r.days_overdue),
      aging_category: r.aging_category,
      payment_status: r.payment_status,
      limit_status: r.limit_status,
      credit_limit: n(r.credit_limit),
      customer_outstanding: n(r.customer_outstanding),
      previous_outstanding: n(r.previous_outstanding),
      net_amount: n(r.net_amount),
      tax_amount: n(r.tax_amount),
      total_amount: n(r.total_amount),
      discount_amount: n(r.discount_amount),
      collected_amount: n(r.collected_amount),
      credit_note_amount: n(r.credit_note_amount),
      outstanding_amount: n(r.outstanding_amount),
    };
  }

  // ───────────────────────── Accounts DB (tracking drawer) ──────────────────

  async findReceiptModes(invoiceIds: number[]): Promise<Map<number, string>> {
    const result = new Map<number, string>();
    const ids = [...new Set(invoiceIds.map(Number).filter((id) => Number.isSafeInteger(id) && id > 0))];
    if (!ids.length) return result;
    try {
      const rec = this.accountsDs.getMetadata(ARReceipt).tableName;
      const alloc = this.accountsDs.getMetadata(ARReceiptAllocation).tableName;
      const state = this.accountsDs.getMetadata(ARInvoiceState).tableName;
      const rows = await this.accountsDs.query(
        `SELECT s.source_invoice_id, GROUP_CONCAT(DISTINCT r.receipt_mode ORDER BY r.receipt_mode SEPARATOR ', ') AS payment_modes
           FROM \`${alloc}\` a
           JOIN \`${rec}\` r ON r.receipt_id = a.receipt_id
           JOIN \`${state}\` s ON s.invoice_state_id = a.invoice_state_id
          WHERE s.source_invoice_id IN (${ph(ids)})
            AND UPPER(COALESCE(r.receipt_status, '')) = 'RECEIPT_CONFIRMED'
          GROUP BY s.source_invoice_id`,
        ids,
      );
      for (const row of rows) result.set(Number(row.source_invoice_id), String(row.payment_modes ?? ''));
    } catch (e) {
      this.logger.warn(`Credit sales receipt-mode lookup failed: ${(e as Error).message}`);
    }
    return result;
  }

  async findReceipts(invoiceId: number): Promise<ReceiptView[]> {
    try {
      const rec = this.accountsDs.getMetadata(ARReceipt).tableName;
      const alloc = this.accountsDs.getMetadata(ARReceiptAllocation).tableName;
      const state = this.accountsDs.getMetadata(ARInvoiceState).tableName;
      const rows = await this.accountsDs.query(
        `SELECT r.receipt_no, r.receipt_date, r.receipt_mode, r.receipt_status, a.allocated_amount
           FROM \`${alloc}\` a
           JOIN \`${rec}\` r ON r.receipt_id = a.receipt_id
           JOIN \`${state}\` s ON s.invoice_state_id = a.invoice_state_id
          WHERE s.source_invoice_id = ?
          ORDER BY r.receipt_date ASC, r.receipt_id ASC`,
        [invoiceId],
      );
      return rows.map((r: any) => ({
        receiptNo: r.receipt_no,
        receiptDate: r.receipt_date instanceof Date ? r.receipt_date.toISOString() : String(r.receipt_date ?? ''),
        mode: r.receipt_mode ?? '',
        status: r.receipt_status ?? '',
        allocatedAmount: Number(r.allocated_amount ?? 0),
      }));
    } catch (e) {
      this.logger.warn(`Receipt lookup failed for invoice ${invoiceId}: ${(e as Error).message}`);
      return [];
    }
  }

  async findAdjustments(invoiceId: number): Promise<AdjustmentView[]> {
    try {
      const adj = this.accountsDs.getMetadata(ARManualAdjustment).tableName;
      const state = this.accountsDs.getMetadata(ARInvoiceState).tableName;
      const rows = await this.accountsDs.query(
        `SELECT m.adjustment_date, m.from_type, m.adjusted_amount, m.remarks, m.created_by
           FROM \`${adj}\` m
           JOIN \`${state}\` s ON s.invoice_state_id = m.to_invoice_state_id
          WHERE s.source_invoice_id = ?
          ORDER BY m.adjustment_date ASC`,
        [invoiceId],
      );
      return rows.map((r: any) => ({
        date: r.adjustment_date instanceof Date ? r.adjustment_date.toISOString() : String(r.adjustment_date ?? ''),
        fromType: r.from_type ?? '',
        amount: Number(r.adjusted_amount ?? 0),
        remarks: r.remarks ?? '',
        by: r.created_by ?? '',
      }));
    } catch (e) {
      this.logger.warn(`Adjustment lookup failed for invoice ${invoiceId}: ${(e as Error).message}`);
      return [];
    }
  }

  async findJournalLines(journalId: number): Promise<JournalLineView[]> {
    const rows = await this.accountsDs.query(
      `SELECT coa.code AS accountCode, coa.name AS accountName, jl.debit, jl.credit
         FROM journal_lines jl
         JOIN chart_of_accounts coa ON coa.id = jl.account_id
        WHERE jl.journal_id = ? ORDER BY jl.id ASC`,
      [journalId],
    );
    return rows.map((l: any) => ({
      accountCode: l.accountCode,
      accountName: l.accountName,
      debit: Number(l.debit ?? 0),
      credit: Number(l.credit ?? 0),
    }));
  }

  // ───────────────────────── Users DB ───────────────────────────────────────

  async getDepartmentNames(ids: (number | null | undefined)[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    const uniq = [...new Set(ids.filter((i): i is number => i != null))];
    if (!uniq.length) return out;
    try {
      const rows = await this.usersDs.query(
        `SELECT department_key, department_name FROM \`${this.userDb}\`.department_master
          WHERE department_key IN (${ph(uniq)})`,
        uniq,
      );
      for (const r of rows) out.set(Number(r.department_key), String(r.department_name ?? ''));
    } catch (e) {
      this.logger.warn(`Department lookup failed: ${(e as Error).message}`);
    }
    return out;
  }

  // ───────────────────────── Filter options ─────────────────────────────────

  async getFilterSources() {
    const NC = notCashPaymentModeSql('sh');
    const base = `FROM sales_head sh WHERE ${NC}`;
    const [depts, clients, categories, approvals, obrs, creators, approvers] = await Promise.all([
      this.salesDs.query(`SELECT DISTINCT sh.department_id AS id ${base} AND sh.department_id IS NOT NULL`),
      this.salesDs.query(
        `SELECT DISTINCT sh.client_id AS id, cm.client_name AS name
           FROM sales_head sh JOIN client_master cm ON cm.client_id = sh.client_id
          WHERE ${NC} ORDER BY cm.client_name`,
      ),
      this.salesDs.query(
        `SELECT DISTINCT TRIM(cm.client_type) AS v
           FROM sales_head sh JOIN client_master cm ON cm.client_id = sh.client_id
          WHERE ${NC} AND cm.client_type IS NOT NULL AND TRIM(cm.client_type) <> ''
          ORDER BY v`,
      ),
      this.salesDs.query(`SELECT DISTINCT UPPER(TRIM(sh.approval_status)) AS v ${base} AND sh.approval_status IS NOT NULL`),
      this.salesDs.query(`SELECT DISTINCT UPPER(TRIM(sh.obr_status)) AS v ${base} AND sh.obr_status IS NOT NULL AND TRIM(sh.obr_status) <> ''`),
      this.salesDs.query(`SELECT DISTINCT sh.user_id AS id ${base} AND sh.user_id IS NOT NULL`),
      this.salesDs.query(
        `SELECT DISTINCT TRIM(sh.pending_by) AS id ${base}
            AND UPPER(TRIM(COALESCE(sh.approval_status, ''))) = 'APPROVED'
            AND TRIM(sh.pending_by) REGEXP '^[0-9]+$'`,
      ),
    ]);
    return { depts, clients, categories, approvals, obrs, creators, approvers };
  }
}
