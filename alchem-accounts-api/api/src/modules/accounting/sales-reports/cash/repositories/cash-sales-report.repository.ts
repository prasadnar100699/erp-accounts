// src/modules/sales-reports/cash/repositories/cash-sales-report.repository.ts
//
// RULE (same as the cashier module): every SQL statement touches ONE database.
// Cross-DB filters are resolved first (Accounts DB -> invoice id set) and then
// handed to the Sales query as `sales_inv_id IN (...)`.
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { CashSalesReportQueryDto } from '../dto/cash-sales-report.dto';
import { CashInvoiceRaw, CashSalesReportSummary } from '../interfaces/cash-sales-report.interface';

export const LOCAL_CURRENCY = process.env.LOCAL_CURRENCY?.trim().toUpperCase() || 'BIF';
const CASH_SOURCE = 'CASH_SALES_INVOICE';

// ── sales_head fragments ─────────────────────────────────────────────────────
const IS_CASH = `UPPER(TRIM(COALESCE(sh.client_payment_mode, ''))) = 'CASH'`;
const IS_APPROVED = `UPPER(TRIM(COALESCE(sh.approval_status, ''))) = 'APPROVED'`;
const IS_POSTED = `COALESCE(sh.accounting_posted, 0) = 1`;
const INV_DATE = `COALESCE(sh.invoice_date, sh.entry_date)`;
const NET = `COALESCE(sh.final_total, 0)`;
const TAX = `COALESCE(sh.tax_amount, 0)`;
const TOTAL_AMT = `COALESCE(NULLIF(sh.final_amount, 0), ${NET} + ${TAX})`;
const DISCOUNT = `COALESCE(
  NULLIF(sh.discount_amount, 0),
  (SELECT SUM((spd.product_qty * spd.product_rate) * spd.discount / 100)
     FROM sales_product_details spd
    WHERE spd.product_price_category = 'WHOLESALE'
      AND spd.sales_inv_details = sh.sales_inv_id),
  0)`;

const ph = (a: unknown[]) => a.map(() => '?').join(',');

export interface CashBookRow {
  id: number;
  source_id: number;
  payment_date: Date | string;
  amount: number;
  currency_code: string;
  narration: string | null;
  receiver_name: string | null;
  paid_by: number | null;
  voucher_number: string | null;
  journal_entry_id: number | null;
}

@Injectable()
export class CashSalesReportRepository {
  private readonly logger = new Logger(CashSalesReportRepository.name);
  private readonly userDb = process.env.USER_DB_NAME?.trim() || 'alchem_user_service';

  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  // ───────────────────────── cross-DB pre-filters (Accounts DB) ─────────────

  /**
   * Invoice ids that satisfy cash-book based filters (receipt date, currency,
   * cashier, cash account). Returns null when none of those filters is active.
   */
  async resolveCashBookIds(q: CashSalesReportQueryDto): Promise<number[] | null> {
    const where = [
      `ct.direction = 'IN'`,
      `ct.source_type = '${CASH_SOURCE}'`,
      `ct.status <> 'CANCELLED'`,
    ];
    const params: any[] = [];
    let constrained = false;

    if (q.dateBasis === 'RECEIPT') {
      if (q.fromDate) {
        where.push(`DATE(ct.payment_date) >= ?`);
        params.push(q.fromDate);
        constrained = true;
      }
      if (q.toDate) {
        where.push(`DATE(ct.payment_date) <= ?`);
        params.push(q.toDate);
        constrained = true;
      }
    }
    // Unreceived invoices are always in local currency, so only a foreign
    // currency actually narrows the set.
    if (q.currency && q.currency !== LOCAL_CURRENCY) {
      where.push(`UPPER(COALESCE(ct.currency_code, '${LOCAL_CURRENCY}')) = ?`);
      params.push(q.currency);
      constrained = true;
    }
    if (q.receivedBy) {
      where.push(`ct.paid_by = ?`);
      params.push(q.receivedBy);
      constrained = true;
    }
    if (q.cashAccountId) {
      where.push(`EXISTS (
        SELECT 1 FROM journal_lines jl
         WHERE jl.journal_id = ct.journal_entry_id
           AND jl.account_id = ? AND jl.debit > 0)`);
      params.push(q.cashAccountId);
      constrained = true;
    }
    if (!constrained) return null;

    const rows = await this.accountsDs.query(
      `SELECT DISTINCT ct.source_id FROM cash_transactions ct WHERE ${where.join(' AND ')}`,
      params,
    );
    return rows.map((r: any) => Number(r.source_id));
  }

  /** Invoice ids whose receipt voucher number matches the search text. */
  async findInvoiceIdsByVoucher(search: string): Promise<number[]> {
    const rows = await this.accountsDs.query(
      `SELECT DISTINCT source_id FROM cash_transactions
        WHERE direction = 'IN' AND source_type = '${CASH_SOURCE}'
          AND status <> 'CANCELLED' AND voucher_number LIKE ?`,
      [`%${search}%`],
    );
    return rows.map((r: any) => Number(r.source_id));
  }

  // ───────────────────────── Sales DB ───────────────────────────────────────

  private buildWhere(q: CashSalesReportQueryDto, cashBookIds: number[] | null, voucherIds: number[]) {
    const where: string[] = [IS_CASH];
    const params: any[] = [];

    if (q.companyKey != null) { where.push(`sh.company_key = ?`); params.push(q.companyKey); }

    const deptIds = this.ids(q.departmentIds);
    if (deptIds.length) { where.push(`sh.department_id IN (${ph(deptIds)})`); params.push(...deptIds); }
    const clientIds = this.ids(q.clientIds);
    if (clientIds.length) { where.push(`sh.client_id IN (${ph(clientIds)})`); params.push(...clientIds); }

    if (q.approvalStatus && q.approvalStatus !== 'ALL') {
      where.push(`UPPER(TRIM(COALESCE(sh.approval_status, ''))) = ?`);
      params.push(q.approvalStatus);
    }
    if (q.obrStatus && q.obrStatus !== 'ALL') {
      where.push(`UPPER(TRIM(COALESCE(sh.obr_status, ''))) = ?`);
      params.push(q.obrStatus);
    }
    if (q.createdBy) { where.push(`sh.user_id = ?`); params.push(q.createdBy); }
    if (q.approvedBy) {
      where.push(`${IS_APPROVED} AND TRIM(sh.pending_by) = ?`);
      params.push(String(q.approvedBy));
    }
    if (q.collectionStatus === 'RECEIVED') where.push(IS_POSTED);
    if (q.collectionStatus === 'PENDING_RECEIPT') where.push(`NOT (${IS_POSTED}) AND ${IS_APPROVED}`);

    if (q.dateBasis !== 'RECEIPT') {
      if (q.fromDate) { where.push(`DATE(${INV_DATE}) >= ?`); params.push(q.fromDate); }
      if (q.toDate) { where.push(`DATE(${INV_DATE}) <= ?`); params.push(q.toDate); }
    }

    if (cashBookIds !== null) {
      if (cashBookIds.length) { where.push(`sh.sales_inv_id IN (${ph(cashBookIds)})`); params.push(...cashBookIds); }
      else where.push('1 = 0');
    }

    const s = q.search?.trim();
    if (s) {
      const like = `%${s}%`;
      let clause = `sh.sales_inv_no LIKE ? OR sh.obr_invoice_no LIKE ? OR cm.client_name LIKE ?`;
      params.push(like, like, like);
      if (voucherIds.length) {
        clause += ` OR sh.sales_inv_id IN (${ph(voucherIds)})`;
        params.push(...voucherIds);
      }
      where.push(`(${clause})`);
    }

    return { whereSql: `WHERE ${where.join(' AND ')}`, params };
  }

  private ids(csv?: string): number[] {
    return (csv ?? '')
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isSafeInteger(n) && n > 0);
  }

  private readonly SELECT = `
    SELECT
      sh.sales_inv_id AS invoice_id,
      sh.sales_inv_no AS invoice_no,
      ${INV_DATE} AS invoice_date,
      sh.client_id, cm.client_name, cm.client_type,
      sh.company_key, sh.department_id,
      sh.approval_status, sh.approve_date, sh.pending_by, sh.user_id,
      sh.obr_status, sh.obr_invoice_no, sh.obr_date,
      CASE WHEN ${IS_POSTED} THEN 1 ELSE 0 END AS posted,
      sh.accounting_posted_at AS posted_at,
      sh.journal_entry_id,
      ${NET} AS net_amount,
      ${TAX} AS tax_amount,
      ${TOTAL_AMT} AS total_amount,
      ${DISCOUNT} AS discount_amount
    FROM sales_head sh
    LEFT JOIN client_master cm ON cm.client_id = sh.client_id`;

  async findInvoices(
    q: CashSalesReportQueryDto,
    cashBookIds: number[] | null,
    voucherIds: number[],
    paging?: { page: number; limit: number },
  ): Promise<{ rows: CashInvoiceRaw[]; total: number }> {
    const { whereSql, params } = this.buildWhere(q, cashBookIds, voucherIds);

    const countRows = await this.salesDs.query(
      `SELECT COUNT(*) AS total FROM sales_head sh
         LEFT JOIN client_master cm ON cm.client_id = sh.client_id ${whereSql}`,
      params,
    );
    const total = Number(countRows?.[0]?.total ?? 0);

    let sql = `${this.SELECT} ${whereSql} ORDER BY ${INV_DATE} DESC, sh.sales_inv_id DESC`;
    const dataParams = [...params];
    if (paging) {
      sql += ` LIMIT ? OFFSET ?`;
      dataParams.push(paging.limit, (paging.page - 1) * paging.limit);
    }
    const rows = await this.salesDs.query(sql, dataParams);
    return { rows: rows.map((r: any) => this.mapRaw(r)), total };
  }

  async findInvoiceById(invoiceId: number): Promise<CashInvoiceRaw | null> {
    const rows = await this.salesDs.query(
      `${this.SELECT} WHERE sh.sales_inv_id = ? AND ${IS_CASH} LIMIT 1`,
      [invoiceId],
    );
    return rows?.[0] ? this.mapRaw(rows[0]) : null;
  }

  async getSummary(
    q: CashSalesReportQueryDto,
    cashBookIds: number[] | null,
    voucherIds: number[],
  ): Promise<CashSalesReportSummary> {
    const { whereSql, params } = this.buildWhere(q, cashBookIds, voucherIds);
    const total = TOTAL_AMT;
    const rows = await this.salesDs.query(
      `SELECT
         COUNT(*) AS cnt,
         COALESCE(SUM(${NET} + ${DISCOUNT}), 0) AS gross,
         COALESCE(SUM(${DISCOUNT}), 0) AS discount,
         COALESCE(SUM(${NET}), 0) AS net,
         COALESCE(SUM(${TAX}), 0) AS tax,
         COALESCE(SUM(${total}), 0) AS total,
         COALESCE(SUM(CASE WHEN ${IS_POSTED} THEN 1 ELSE 0 END), 0) AS rec_cnt,
         COALESCE(SUM(CASE WHEN ${IS_POSTED} THEN ${total} ELSE 0 END), 0) AS rec_amt,
         COALESCE(SUM(CASE WHEN NOT (${IS_POSTED}) AND ${IS_APPROVED} THEN 1 ELSE 0 END), 0) AS pen_cnt,
         COALESCE(SUM(CASE WHEN NOT (${IS_POSTED}) AND ${IS_APPROVED} THEN ${total} ELSE 0 END), 0) AS pen_amt,
         COALESCE(SUM(CASE WHEN NOT (${IS_POSTED}) AND NOT (${IS_APPROVED}) THEN 1 ELSE 0 END), 0) AS na_cnt,
         COALESCE(SUM(CASE WHEN NOT (${IS_POSTED}) AND NOT (${IS_APPROVED}) THEN ${total} ELSE 0 END), 0) AS na_amt
       FROM sales_head sh
       LEFT JOIN client_master cm ON cm.client_id = sh.client_id
       ${whereSql}`,
      params,
    );
    const s = rows?.[0] ?? {};
    const n = (v: any) => Number(v ?? 0);
    return {
      invoiceCount: n(s.cnt),
      grossAmount: n(s.gross),
      discountAmount: n(s.discount),
      netSales: n(s.net),
      taxAmount: n(s.tax),
      invoiceTotal: n(s.total),
      receivedCount: n(s.rec_cnt),
      receivedAmount: n(s.rec_amt),
      pendingCount: n(s.pen_cnt),
      pendingAmount: n(s.pen_amt),
      notApprovedCount: n(s.na_cnt),
      notApprovedAmount: n(s.na_amt),
    };
  }

  private mapRaw(r: any): CashInvoiceRaw {
    const num = (v: any) => (v != null ? Number(v) : null);
    return {
      invoice_id: Number(r.invoice_id),
      invoice_no: r.invoice_no ?? null,
      invoice_date: r.invoice_date ?? null,
      client_id: num(r.client_id),
      client_name: r.client_name ?? null,
      client_type: r.client_type ?? null,
      company_key: num(r.company_key),
      department_id: num(r.department_id),
      approval_status: r.approval_status ?? null,
      approve_date: r.approve_date ?? null,
      pending_by: r.pending_by ?? null,
      user_id: num(r.user_id),
      obr_status: r.obr_status ?? null,
      obr_invoice_no: r.obr_invoice_no ?? null,
      obr_date: r.obr_date ?? null,
      posted: Number(r.posted),
      posted_at: r.posted_at ?? null,
      journal_entry_id: num(r.journal_entry_id),
      net_amount: Number(r.net_amount ?? 0),
      tax_amount: Number(r.tax_amount ?? 0),
      total_amount: Number(r.total_amount ?? 0),
      discount_amount: Number(r.discount_amount ?? 0),
    };
  }

  // ───────────────────────── Accounts DB lookups for a page ─────────────────

  /** Newest cash-book receipt per invoice. */
  async findCashBook(invoiceIds: number[]): Promise<Map<number, CashBookRow>> {
    const out = new Map<number, CashBookRow>();
    if (!invoiceIds.length) return out;
    const rows = await this.accountsDs.query(
      `SELECT id, source_id, payment_date,
              COALESCE(local_amount, amount) AS amount,
              COALESCE(local_currency, currency_code, '${LOCAL_CURRENCY}') AS currency_code,
              narration, receiver_name, paid_by, voucher_number, journal_entry_id
         FROM cash_transactions
        WHERE direction = 'IN' AND source_type = '${CASH_SOURCE}'
          AND status <> 'CANCELLED' AND source_id IN (${ph(invoiceIds)})
        ORDER BY id DESC`,
      invoiceIds,
    );
    for (const r of rows) {
      const k = Number(r.source_id);
      if (!out.has(k)) out.set(k, { ...r, id: Number(r.id), source_id: k, amount: Number(r.amount) });
    }
    return out;
  }

  /** Cash (asset) ledger debited by each journal. */
  async findCashAccounts(journalIds: number[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    if (!journalIds.length) return out;
    const rows = await this.accountsDs.query(
      `SELECT jl.journal_id, coa.code, coa.name
         FROM journal_lines jl
         JOIN chart_of_accounts coa ON coa.id = jl.account_id
        WHERE jl.journal_id IN (${ph(journalIds)})
          AND jl.debit > 0 AND UPPER(coa.account_type) = 'ASSET'
        ORDER BY jl.id ASC`,
      journalIds,
    );
    for (const r of rows) {
      const k = Number(r.journal_id);
      if (!out.has(k)) out.set(k, `${r.code} - ${r.name}`);
    }
    return out;
  }

  async findJournalLines(journalId: number) {
    return this.accountsDs.query(
      `SELECT coa.code AS accountCode, coa.name AS accountName, jl.debit, jl.credit
         FROM journal_lines jl
         JOIN chart_of_accounts coa ON coa.id = jl.account_id
        WHERE jl.journal_id = ? ORDER BY jl.id ASC`,
      [journalId],
    );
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
    const base = `FROM sales_head sh WHERE ${IS_CASH}`;
    const [depts, clients, approvals, obrs, creators, approvers, accts, currencies, cashiers] =
      await Promise.all([
        this.salesDs.query(`SELECT DISTINCT sh.department_id AS id ${base} AND sh.department_id IS NOT NULL`),
        this.salesDs.query(
          `SELECT DISTINCT sh.client_id AS id, cm.client_name AS name
             FROM sales_head sh JOIN client_master cm ON cm.client_id = sh.client_id
            WHERE ${IS_CASH} ORDER BY cm.client_name`,
        ),
        this.salesDs.query(`SELECT DISTINCT UPPER(TRIM(sh.approval_status)) AS v ${base} AND sh.approval_status IS NOT NULL`),
        this.salesDs.query(`SELECT DISTINCT UPPER(TRIM(sh.obr_status)) AS v ${base} AND sh.obr_status IS NOT NULL AND TRIM(sh.obr_status) <> ''`),
        this.salesDs.query(`SELECT DISTINCT sh.user_id AS id ${base} AND sh.user_id IS NOT NULL`),
        this.salesDs.query(
          `SELECT DISTINCT TRIM(sh.pending_by) AS id ${base} AND ${IS_APPROVED}
              AND TRIM(sh.pending_by) REGEXP '^[0-9]+$'`,
        ),
        this.accountsDs.query(
          `SELECT DISTINCT coa.id, coa.code, coa.name
             FROM cash_transactions ct
             JOIN journal_lines jl ON jl.journal_id = ct.journal_entry_id AND jl.debit > 0
             JOIN chart_of_accounts coa ON coa.id = jl.account_id AND UPPER(coa.account_type) = 'ASSET'
            WHERE ct.direction = 'IN' AND ct.source_type = '${CASH_SOURCE}'
            ORDER BY coa.code`,
        ),
        this.accountsDs.query(
          `SELECT DISTINCT UPPER(COALESCE(local_currency, currency_code)) AS v FROM cash_transactions
            WHERE direction = 'IN' AND source_type = '${CASH_SOURCE}'`,
        ),
        this.accountsDs.query(
          `SELECT DISTINCT paid_by AS id FROM cash_transactions
            WHERE direction = 'IN' AND source_type = '${CASH_SOURCE}' AND paid_by IS NOT NULL`,
        ),
      ]);
    return { depts, clients, approvals, obrs, creators, approvers, accts, currencies, cashiers };
  }
}
