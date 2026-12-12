// reports/repositories/daily-cash-report.repository.ts
// One database connection per query; results are merged in JavaScript.
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { fetchUserNames } from '../../../../common/utils/user-key.util';

const ph = (a: unknown[]) => a.map(() => '?').join(',');

/** cash book row is "cash in hand" when it has no payment mode or the mode is CASH */
const CASH_MODE_SQL = `(pm.id IS NULL
  OR UPPER(TRIM(COALESCE(pm.category,''))) = 'CASH'
  OR UPPER(TRIM(COALESCE(pm.code,''))) = 'CASH')`;

export interface CashBookRow {
  id: number;
  source_type: string;
  direction: 'IN' | 'OUT';
  source_id: number;
  source_ref: string | null;
  payment_date: Date | string;
  amount: number;
  currency_code?: string | null;
  narration: string | null;
  receiver_name: string | null;
  voucher_number: string | null;
  pm_code: string | null;
  pm_name: string | null;
  pm_category: string | null;
}

@Injectable()
export class DailyCashReportRepository {
  private readonly logger = new Logger(DailyCashReportRepository.name);
  private readonly userDb = process.env.USER_DB_NAME?.trim() || 'alchem_user_service';
  /** ASSUMPTION: change if your sales-return / credit-note table is named differently. */
  private readonly returnTable = process.env.SALES_RETURN_TABLE?.trim() || 'sales_return_head';
  private readonly hrmsDb = process.env.HRMS_DB_NAME?.trim() || 'alchem_hrms';

  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
    @InjectDataSource('inventory') private readonly hrmsDataSource: DataSource,
  ) {}

  /** Cash book rows (Accounts DB) for one direction. */
  cashBook(direction: 'IN' | 'OUT', from: string, to: string, companyKey?: number): Promise<CashBookRow[]> {
    const params: any[] = [direction, from, to];
    let sql = `
      SELECT ct.id, ct.source_type, ct.direction, ct.source_id, ct.source_ref, ct.payment_date,
             COALESCE(ct.local_amount, ct.amount) AS amount,
             COALESCE(ct.local_currency, ct.currency_code) AS currency_code,
             ct.narration, ct.receiver_name,
             ct.voucher_number, pm.code AS pm_code, pm.name AS pm_name, pm.category AS pm_category
      FROM cash_transactions ct
      LEFT JOIN payment_mode pm ON pm.id = ct.payment_mode_id
      WHERE ct.status <> 'CANCELLED' AND ct.direction = ?
        AND DATE(ct.payment_date) BETWEEN ? AND ?`;
    if (companyKey != null) { sql += ` AND (ct.company_key = ? OR ct.company_key IS NULL)`; params.push(companyKey); }
    sql += ` ORDER BY ct.payment_date, ct.id`;
    return this.accountsDs.query(sql, params);
  }

  /** Net cash in hand (IN - OUT) before `from`. */
  async openingCash(from: string, companyKey?: number): Promise<number> {
    const params: any[] = [from];
    let sql = `
      SELECT COALESCE(SUM(CASE WHEN ct.direction='IN' THEN 1 ELSE -1 END * COALESCE(ct.local_amount, ct.amount)),0) AS bal
      FROM cash_transactions ct
      LEFT JOIN payment_mode pm ON pm.id = ct.payment_mode_id
      WHERE ct.status <> 'CANCELLED' AND DATE(ct.payment_date) < ? AND ${CASH_MODE_SQL}`;
    if (companyKey != null) { sql += ` AND (ct.company_key = ? OR ct.company_key IS NULL)`; params.push(companyKey); }
    const rows = await this.accountsDs.query(sql, params);
    return Number(rows?.[0]?.bal ?? 0);
  }

  /** sales_inv_id -> department_id (Sales DB). */
  async invoiceDepartments(ids: number[]): Promise<Map<number, number | null>> {
    const out = new Map<number, number | null>();
    if (!ids.length) return out;
    const rows = await this.salesDs.query(
      `SELECT sales_inv_id, department_id FROM sales_head WHERE sales_inv_id IN (${ph(ids)})`, ids);
    for (const r of rows) out.set(Number(r.sales_inv_id), r.department_id != null ? Number(r.department_id) : null);
    return out;
  }

  /**
   * Credit client receipts -> allocated amount per invoice number (Accounts DB).
   * ASSUMPTION: ar_invoice_state.invoice_no equals sales_head.sales_inv_no.
   */
  async receiptAllocations(receiptIds: number[]) {
    if (!receiptIds.length) return [] as { receipt_id: number; invoice_no: string; amount: number }[];
    const rows = await this.accountsDs.query(
      `SELECT a.receipt_id, s.invoice_no, a.allocated_amount AS amount
       FROM ar_receipt_allocation a
       JOIN ar_invoice_state s ON s.invoice_state_id = a.invoice_state_id
       WHERE a.receipt_id IN (${ph(receiptIds)})`, receiptIds);
    return rows.map((r: any) => ({ receipt_id: Number(r.receipt_id), invoice_no: String(r.invoice_no), amount: Number(r.amount) }));
  }

  /** sales_inv_no -> department_id (Sales DB). */
  async departmentsByInvoiceNo(nos: string[]): Promise<Map<string, number | null>> {
    const out = new Map<string, number | null>();
    const uniq = [...new Set(nos)];
    if (!uniq.length) return out;
    const rows = await this.salesDs.query(
      `SELECT sales_inv_no, department_id FROM sales_head WHERE sales_inv_no IN (${ph(uniq)})`, uniq);
    for (const r of rows) out.set(String(r.sales_inv_no), r.department_id != null ? Number(r.department_id) : null);
    return out;
  }

  async departmentNames(ids: number[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    if (!ids.length) return out;
    const rows = await this.usersDs.query(
      `SELECT department_key, department_name FROM \`${this.userDb}\`.department_master
       WHERE department_key IN (${ph(ids)})`, ids);
    for (const r of rows) out.set(Number(r.department_key), String(r.department_name ?? ''));
    return out;
  }


  /** Credit-client invoices issued during the selected period (not cash receipts). */
  async creditClientSales(from: string, to: string, companyKey?: number) {
    const params: any[] = [from, to];
    let sql = `
      SELECT sh.sales_inv_id AS invoice_id, sh.sales_inv_no AS invoice_no,
             COALESCE(sh.invoice_date, sh.entry_date) AS invoice_date,
             sh.department_id, COALESCE(sh.final_total, 0) AS sale_amount,
             COALESCE(sh.tax_amount, 0) AS tax_amount,
             COALESCE(NULLIF(sh.final_amount, 0), COALESCE(sh.final_total,0) + COALESCE(sh.tax_amount,0)) AS invoice_total
      FROM sales_head sh
      WHERE UPPER(TRIM(COALESCE(sh.client_payment_mode,''))) <> 'CASH'
        AND DATE(COALESCE(sh.invoice_date, sh.entry_date)) BETWEEN ? AND ?
        AND UPPER(TRIM(COALESCE(sh.approval_status,''))) = 'APPROVED'`;
    if (companyKey != null) { sql += ` AND sh.company_key = ?`; params.push(companyKey); }
    sql += ` ORDER BY COALESCE(sh.invoice_date, sh.entry_date), sh.sales_inv_id`;
    return this.salesDs.query(sql, params);
  }

  /** HRMS expense details joined to paid cash-book source records. */
  async hrmsExpenseDetails(kind: 'ADVANCE' | 'CLAIM', ids: number[]) {
    if (!ids.length) return [];
    const db = `\`${this.hrmsDb}\``;
    const table = kind === 'CLAIM' ? 'expense_claim' : 'expense_advance_request';
    const idColumn = kind === 'CLAIM' ? 'id' : 'id';
    const lineTable = kind === 'CLAIM' ? 'expense_line_item' : 'expense_advance_line_item';
    const fk = kind === 'CLAIM' ? 'expense_claim_id' : 'expense_advance_id';
    const lineName = kind === 'CLAIM'
      ? `COALESCE(NULLIF(TRIM(li.expense_name),''), NULLIF(TRIM(li.expense_category),''), NULLIF(TRIM(li.description),''))`
      : `COALESCE(NULLIF(TRIM(li.expense_name),''), NULLIF(TRIM(li.remark),''))`;
    const lineDesc = kind === 'CLAIM' ? `li.description` : `li.remark`;
    const schemaRows = await this.hrmsDataSource.query(
      `SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?`,
      [this.hrmsDb, table],
    );
    const columns = new Set(schemaRows.map((r: any) => String(r.COLUMN_NAME ?? r.column_name).toLowerCase()));
    const approverCol = ['approved_by','approver_id','approved_by_user_id'].find((c) => columns.has(c));
    const approvedBy = approverCol ? `r.\`${approverCol}\`` : `NULL`;
    const rows = await this.hrmsDataSource.query(
      `SELECT r.id, ${approvedBy} AS approved_by,
              GROUP_CONCAT(DISTINCT ${lineName} ORDER BY li.id SEPARATOR ', ') AS expense_name,
              GROUP_CONCAT(DISTINCT NULLIF(TRIM(${lineDesc}), '') ORDER BY li.id SEPARATOR '; ') AS expense_description
       FROM ${db}.${table} r
       LEFT JOIN ${db}.${lineTable} li ON li.${fk} = r.${idColumn}
       WHERE r.id IN (${ph(ids)}) GROUP BY r.id`, ids,
    );
    const keys: number[] = rows
      .map((r: any) => String(r.approved_by ?? '').trim())
      .filter((v: string) => /^\d+$/.test(v))
      .map((v: string) => Number(v));
    const uniqueKeys: number[] = Array.from(new Set<number>(keys));
    const names = await fetchUserNames(this.usersDs, uniqueKeys);
    return rows.map((r: any) => ({ ...r, approved_by: /^\d+$/.test(String(r.approved_by ?? '').trim()) ? names.get(Number(r.approved_by)) ?? String(r.approved_by) : r.approved_by }));
  }

  async hrmsExpenseAttachments(kind: 'ADVANCE' | 'CLAIM', ids: number[]) {
    if (!ids.length) return [];
    const categories = kind === 'CLAIM' ? ['EXPENSE_CLAIM'] : ['EXPENSE_ADVANCE'];
    const lineTable = kind === 'CLAIM' ? 'expense_line_item' : 'expense_advance_line_item';
    const fk = kind === 'CLAIM' ? 'expense_claim_id' : 'expense_advance_id';
    const rows = await this.usersDs.query(
      `SELECT d.document_key, d.document_name, d.transaction_key,
              COALESCE(li.${fk}, d.transaction_key) AS expense_id
       FROM \`${this.userDb}\`.documents d
       JOIN \`${this.userDb}\`.document_category dc ON dc.category_key = d.doc_category_key
       LEFT JOIN \`${this.hrmsDb}\`.${lineTable} li ON li.id = d.transaction_key
       WHERE dc.doc_category = ? AND (d.transaction_key IN (${ph(ids)}) OR li.${fk} IN (${ph(ids)}))
       ORDER BY d.document_key`, [categories[0], ...ids, ...ids],
    );
    return rows;
  }

  /**
   * Credit notes (sales returns) per department and client payment mode (Sales DB).
   * ASSUMPTION: table `sales_return_head(return_amount, return_date, sales_inv_id)` joined to sales_head.
   * Adjust here if your schema differs; failures are reported to the UI as a warning.
   */
  async creditNotes(from: string, to: string, companyKey?: number) {
    const params: any[] = [from, to];
    let sql = `
      SELECT sh.department_id,
             UPPER(TRIM(COALESCE(sh.client_payment_mode,''))) AS pay_mode,
             COALESCE(SUM(r.return_amount),0) AS amount
      FROM \`${this.returnTable}\` r
      JOIN sales_head sh ON sh.sales_inv_id = r.sales_inv_id
      WHERE DATE(r.return_date) BETWEEN ? AND ?`;
    if (companyKey != null) { sql += ` AND sh.company_key = ?`; params.push(companyKey); }
    sql += ` GROUP BY sh.department_id, UPPER(TRIM(COALESCE(sh.client_payment_mode,'')))`;
    const rows = await this.salesDs.query(sql, params);
    return rows.map((r: any) => ({
      departmentId: r.department_id != null ? Number(r.department_id) : 0,
      isCash: r.pay_mode === 'CASH',
      amount: Number(r.amount),
    }));
  }

  /** STI approver (sti_invoice.pending_by, same rule as the voucher print). */
  async stiApprovers(expenseIds: number[]): Promise<Map<number, string>> {
    const out = new Map<number, string>();
    if (!expenseIds.length) return out;
    const rows = await this.salesDs.query(
      `SELECT sti_invoice AS id, pending_by FROM sti_invoice
       WHERE sti_invoice IN (${ph(expenseIds)}) AND UPPER(TRIM(approval_status)) = 'APPROVED'`, expenseIds);
    const keys: number[] = [];
    for (const r of rows) {
      const raw = String(r.pending_by ?? '').trim();
      if (!raw) continue;
      if (/^\d+$/.test(raw)) keys.push(Number(raw));
    }
    const names = await fetchUserNames(this.usersDs, [...new Set(keys)]);
    for (const r of rows) {
      const raw = String(r.pending_by ?? '').trim();
      if (!raw) continue;
      out.set(Number(r.id), /^\d+$/.test(raw) ? names.get(Number(raw)) ?? `User #${raw}` : raw);
    }
    return out;
  }

  /** Purchase expenses that have a bill attached (Users DB documents). */
  async expensesWithBills(expenseIds: number[]): Promise<Set<number>> {
    const out = new Set<number>();
    if (!expenseIds.length) return out;
    const rows = await this.usersDs.query(
      `SELECT DISTINCT d.transaction_key
       FROM \`${this.userDb}\`.documents d
       JOIN \`${this.userDb}\`.document_category dc ON dc.category_key = d.doc_category_key
       WHERE dc.doc_category = 'PURCHASE_EXPENSE_DOCUMENT' AND d.transaction_key IN (${ph(expenseIds)})`, expenseIds);
    for (const r of rows) out.add(Number(r.transaction_key));
    return out;
  }
}