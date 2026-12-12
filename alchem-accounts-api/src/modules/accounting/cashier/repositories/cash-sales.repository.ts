// src/modules/accounting/cashier/repositories/cash-sales.repository.ts
import { ConflictException, Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

const IS_CASH_MODE_SQL = `UPPER(TRIM(COALESCE(sh.client_payment_mode, ''))) = 'CASH'`;
const IS_APPROVED_SQL = `sh.approval_status IN ('Approved', 'APPROVED')`;
const DISCOUNT_SQL = `COALESCE(
  NULLIF(sh.discount_amount, 0),
  (SELECT SUM((spd.product_qty * spd.product_rate) * spd.discount / 100)
     FROM sales_product_details spd
    WHERE spd.product_price_category = 'WHOLESALE'
      AND spd.sales_inv_details = sh.sales_inv_id),
  0)`;
const IS_POSTED_SQL = `COALESCE(sh.accounting_posted, 0) = 1`;
const INVOICE_DATE_SQL =
  `COALESCE(sh.receipt_date, sh.payment_date, sh.invoice_date, sh.entry_date)`;
const AMOUNT_SQL = `(COALESCE(sh.final_total, 0) + COALESCE(sh.tax_amount, 0))`;


export interface CashInvoiceListQuery {
  companyKey?: number;
  departmentIds?: number[];
  clientIds?: number[];
  status?: 'RECEIVED' | 'NOT_RECEIVED';
  search?: string;
  fromDate?: string;
  toDate?: string;
  page: number;
  limit: number;
}

export interface CashInvoicePaidInfo {
  receivedAmount: number;      // cash collected (final_total + tax_amount)
  receiptNo: string | null;    // cash voucher number, e.g. CR-000012-2026
  receiptDate: string;         // dto.receiptDate (YYYY-MM-DD)
}

export interface CashInvoiceListRow extends CashInvoiceRow {
  department_id: number | null;
  received: boolean;
}

export interface CashInvoiceListSummary {
  totalCount: number;
  totalAmount: number;
  receivedCount: number;
  receivedAmount: number;
  pendingCount: number;
  pendingAmount: number;
}

export interface CashInvoiceRow {
  invoice_id: number;
  invoice_no: string | null;
  invoice_date: Date | string | null;
  client_id: number | null;
  client_name: string | null;
  company_key: number | null;
  /** Cash to collect = final_total + tax_amount (same figure the posting debits to Cash) */
  amount: number;
  subtotal_amount: number;
  discount_amount: number;
  net_amount: number;
  tax_amount: number;
}

export interface CashInvoiceNames {
  invoiceNo: string;
  clientName: string;
  netAmount: number;
  taxAmount: number;
  discountAmount: number;
}

export interface CashInvoicePostingData {
  invoiceId: number;
  invoiceNo: string | null;
  invoiceDate: Date | string | null;
  clientId: number;
  companyKey: number | null;
  warehouseId: string | null;
  totalAmount: number;
  netAmount: number;
  taxAmount: number;
  discountAmount: number;
}

@Injectable()
export class CashSalesRepository {
  constructor(
    @InjectDataSource('sales')
    private readonly salesDs: DataSource,
  ) {}

  /** Approved, not yet posted, client_payment_mode = Cash. */
  async findPending(companyKey?: number): Promise<CashInvoiceRow[]> {
    let sql = `
      SELECT
        sh.sales_inv_id AS invoice_id,
        sh.sales_inv_no AS invoice_no,
        COALESCE(sh.invoice_date, sh.entry_date) AS invoice_date,
        sh.client_id,
        cm.client_name,
        sh.company_key,
        COALESCE(sh.final_total, 0) + COALESCE(sh.tax_amount, 0) AS amount,
        COALESCE(sh.final_total, 0) AS net_amount,
        COALESCE(sh.tax_amount, 0)  AS tax_amount,
        ${DISCOUNT_SQL}             AS discount_amount
      FROM sales_head sh
      LEFT JOIN client_master cm ON cm.client_id = sh.client_id
      WHERE ${IS_APPROVED_SQL}
        AND COALESCE(sh.accounting_posted, 0) = 0
        AND COALESCE(sh.final_total, 0) > 0
        AND ${IS_CASH_MODE_SQL}
    `;
    const params: any[] = [];
    if (companyKey != null) {
      sql += ` AND sh.company_key = ?`;
      params.push(companyKey);
    }
    sql += ` ORDER BY COALESCE(sh.invoice_date, sh.entry_date) DESC, sh.sales_inv_id DESC`;

    const rows = await this.salesDs.query(sql, params);
    return rows.map((r: any) => this.map(r));
  }

  /** Same rules as findPending, for one invoice. Null when it is not receivable. */
  async findReceivable(invoiceId: number): Promise<CashInvoiceRow | null> {
    const rows = await this.salesDs.query(
      `
      SELECT
        sh.sales_inv_id AS invoice_id,
        sh.sales_inv_no AS invoice_no,
        COALESCE(sh.invoice_date, sh.entry_date) AS invoice_date,
        sh.client_id,
        cm.client_name,
        sh.company_key,
        COALESCE(sh.final_total, 0) + COALESCE(sh.tax_amount, 0) AS amount,
        COALESCE(sh.final_total, 0) AS net_amount,
        COALESCE(sh.tax_amount, 0)  AS tax_amount,
        ${DISCOUNT_SQL}             AS discount_amount
      FROM sales_head sh
      LEFT JOIN client_master cm ON cm.client_id = sh.client_id
      WHERE sh.sales_inv_id = ?
        AND ${IS_APPROVED_SQL}
        AND COALESCE(sh.accounting_posted, 0) = 0
        AND COALESCE(sh.final_total, 0) > 0
        AND ${IS_CASH_MODE_SQL}
      LIMIT 1
      `,
      [invoiceId],
    );
    return rows?.[0] ? this.map(rows[0]) : null;
  }

  /** Invoice no + client name for already-received rows. Key = sales_inv_id. */
  async findNames(invoiceIds: number[]): Promise<Map<number, CashInvoiceNames>> {
    const out = new Map<number, CashInvoiceNames>();
    if (!invoiceIds.length) return out;
    const rows = await this.salesDs.query(
      `
      SELECT sh.sales_inv_id, sh.sales_inv_no, cm.client_name,
             COALESCE(sh.final_total, 0) AS net_amount,
             COALESCE(sh.tax_amount, 0)  AS tax_amount,
             ${DISCOUNT_SQL}             AS discount_amount
      FROM sales_head sh
      LEFT JOIN client_master cm ON cm.client_id = sh.client_id
      WHERE sh.sales_inv_id IN (${invoiceIds.map(() => '?').join(',')})
      `,
      invoiceIds,
    );
    for (const r of rows) {
      out.set(Number(r.sales_inv_id), {
        invoiceNo: r.sales_inv_no ?? '',
        clientName: r.client_name ?? '',
        netAmount: Number(r.net_amount),
        taxAmount: Number(r.tax_amount),
        discountAmount: Number(r.discount_amount),
      });
    }
    return out;
  }

  private map(r: any): CashInvoiceRow {
    const net = Number(r.net_amount ?? 0);
    const discount = Number(r.discount_amount ?? 0);
    return {
      invoice_id: Number(r.invoice_id),
      invoice_no: r.invoice_no ?? null,
      invoice_date: r.invoice_date ?? null,
      client_id: r.client_id != null ? Number(r.client_id) : null,
      client_name: r.client_name ?? null,
      company_key: r.company_key != null ? Number(r.company_key) : null,
      amount: Number(r.amount ?? 0),
      net_amount: net,
      discount_amount: discount,
      subtotal_amount: net + discount,
      tax_amount: Number(r.tax_amount ?? 0),
    };
  }

  /** Everything needed to build the posting context. Null if not receivable. */
  async findPostingData(invoiceId: number): Promise<CashInvoicePostingData | null> {
    const rows = await this.salesDs.query(
      `
      SELECT
        sh.sales_inv_id, sh.sales_inv_no,
        COALESCE(sh.invoice_date, sh.entry_date) AS invoice_date,
        sh.client_id, sh.company_key, sh.warehouse_id,
        COALESCE(sh.final_total, 0)  AS total_amount,
        COALESCE(sh.final_amount, 0) AS net_amount,
        COALESCE(sh.tax_amount, 0)   AS tax_amount,
        COALESCE(sh.discount_amount, 0) AS header_discount
      FROM sales_head sh
      WHERE sh.sales_inv_id = ?
        AND ${IS_APPROVED_SQL}
        AND COALESCE(sh.accounting_posted, 0) = 0
        AND COALESCE(sh.final_total, 0) > 0
        AND ${IS_CASH_MODE_SQL}
      LIMIT 1
      `,
      [invoiceId],
    );
    const r = rows?.[0];
    if (!r) return null;

    let discount = Number(r.header_discount ?? 0);
    if (discount <= 0) {
      try {
        const d = await this.salesDs.query(
          `
          SELECT COALESCE(SUM((spd.product_qty * spd.product_rate) * spd.discount / 100), 0) AS d
          FROM sales_product_details spd
          WHERE spd.product_price_category = 'WHOLESALE'
            AND spd.sales_inv_details = ?
          `,
          [invoiceId],
        );
        discount = Number(d?.[0]?.d ?? 0);
      } catch {
        discount = 0;
      }
    }

    return {
      invoiceId: Number(r.sales_inv_id),
      invoiceNo: r.sales_inv_no ?? null,
      invoiceDate: r.invoice_date ?? null,
      clientId: Number(r.client_id),
      companyKey: r.company_key != null ? Number(r.company_key) : null,
      warehouseId: r.warehouse_id ?? null,
      totalAmount: Number(r.total_amount),
      netAmount: Number(r.net_amount),
      taxAmount: Number(r.tax_amount),
      discountAmount: discount,
    };
  }

  /** Marks the invoice posted. Succeeds only if it is still unposted and Cash mode. */
  async markPosted(
    invoiceId: number,
    journalEntryId: number,
    paid: CashInvoicePaidInfo,
  ): Promise<void> {
    const now = new Date();
    const receiptYmd = String(paid.receiptDate).slice(0, 10);

    const result = await this.salesDs.query(
      `
      UPDATE sales_head AS sh
      SET sh.accounting_posted      = 1,
          sh.accounting_posted_at   = ?,
          sh.journal_entry_id       = ?,
          sh.payment_status         = 'PAID',
          sh.received_amount        = ?,
          sh.receipt_no             = ?,
          sh.receipt_date           = ?,
          sh.payment_date           = ?,
          sh.payment_completed_date = ?
      WHERE sh.sales_inv_id = ?
        AND COALESCE(sh.accounting_posted, 0) = 0
        AND ${IS_CASH_MODE_SQL}
      `,
      [
        now,
        journalEntryId,
        paid.receivedAmount,
        paid.receiptNo,
        receiptYmd,
        receiptYmd,
        now,
        invoiceId,
      ],
    );
    const affected =
      result?.affectedRows ?? (Array.isArray(result) ? result[0]?.affectedRows : 0);
    if (!affected || Number(affected) === 0) {
      throw new ConflictException(
        `Invoice ${invoiceId} was already received or is no longer a Cash invoice.`,
      );
    }
  }

    private buildListWhere(q: CashInvoiceListQuery, withStatus: boolean) {
    const where: string[] = [
      IS_APPROVED_SQL,
      IS_CASH_MODE_SQL,
      `COALESCE(sh.final_total, 0) > 0`,
    ];
    const params: any[] = [];

    if (q.companyKey != null) {
      where.push(`sh.company_key = ?`);
      params.push(q.companyKey);
    }
    if (q.departmentIds?.length) {
      where.push(`sh.department_id IN (${q.departmentIds.map(() => '?').join(',')})`);
      params.push(...q.departmentIds);
    }
    if (q.clientIds?.length) {
      where.push(`sh.client_id IN (${q.clientIds.map(() => '?').join(',')})`);
      params.push(...q.clientIds);
    }
    if (withStatus && q.status) {
      where.push(q.status === 'RECEIVED' ? IS_POSTED_SQL : `NOT (${IS_POSTED_SQL})`);
    }
    if (q.fromDate) {
      where.push(`DATE(${INVOICE_DATE_SQL}) >= ?`);
      params.push(q.fromDate);
    }
    if (q.toDate) {
      where.push(`DATE(${INVOICE_DATE_SQL}) <= ?`);
      params.push(q.toDate);
    }
    if (q.search?.trim()) {
      where.push(`(sh.sales_inv_no LIKE ? OR cm.client_name LIKE ?)`);
      const s = `%${q.search.trim()}%`;
      params.push(s, s);
    }
    return { whereSql: `WHERE ${where.join(' AND ')}`, params };
  }

  /**
   * Paged list of cash-mode approved invoices (received + not received).
   * `summary` ignores the status filter so KPI cards show both sides.
   */
  async findPage(q: CashInvoiceListQuery): Promise<{
    rows: CashInvoiceListRow[];
    total: number;
    summary: CashInvoiceListSummary;
  }> {
    const from = `FROM sales_head sh LEFT JOIN client_master cm ON cm.client_id = sh.client_id`;
    const listW = this.buildListWhere(q, true);
    const sumW = this.buildListWhere(q, false);
    const offset = (q.page - 1) * q.limit;

    const [rows, sumRows] = await Promise.all([
      this.salesDs.query(
        `
        SELECT
          sh.sales_inv_id AS invoice_id,
          sh.sales_inv_no AS invoice_no,
          ${INVOICE_DATE_SQL} AS invoice_date,
          sh.client_id,
          cm.client_name,
          sh.company_key,
          sh.department_id,
          CASE WHEN ${IS_POSTED_SQL} THEN 1 ELSE 0 END AS received,
          ${AMOUNT_SQL} AS amount,
          COALESCE(sh.final_total, 0) AS net_amount,
          COALESCE(sh.tax_amount, 0)  AS tax_amount,
          ${DISCOUNT_SQL}             AS discount_amount
        ${from}
        ${listW.whereSql}
        ORDER BY ${INVOICE_DATE_SQL} DESC, sh.sales_inv_id DESC
        LIMIT ? OFFSET ?
        `,
        [...listW.params, q.limit, offset],
      ),
      this.salesDs.query(
        `
        SELECT
          COUNT(*) AS total_count,
          COALESCE(SUM(${AMOUNT_SQL}), 0) AS total_amount,
          COALESCE(SUM(CASE WHEN ${IS_POSTED_SQL} THEN 1 ELSE 0 END), 0) AS received_count,
          COALESCE(SUM(CASE WHEN ${IS_POSTED_SQL} THEN ${AMOUNT_SQL} ELSE 0 END), 0) AS received_amount
        ${from}
        ${sumW.whereSql}
        `,
        sumW.params,
      ),
    ]);

    const s = sumRows?.[0] ?? {};
    const totalCount = Number(s.total_count ?? 0);
    const totalAmount = Number(s.total_amount ?? 0);
    const receivedCount = Number(s.received_count ?? 0);
    const receivedAmount = Number(s.received_amount ?? 0);

    const total =
      q.status === 'RECEIVED'
        ? receivedCount
        : q.status === 'NOT_RECEIVED'
          ? totalCount - receivedCount
          : totalCount;

    return {
      rows: rows.map((r: any) => ({
        ...this.map(r),
        department_id: r.department_id != null ? Number(r.department_id) : null,
        received: Number(r.received) === 1,
      })),
      total,
      summary: {
        totalCount,
        totalAmount,
        receivedCount,
        receivedAmount,
        pendingCount: totalCount - receivedCount,
        pendingAmount: totalAmount - receivedAmount,
      },
    };
  }

  /** Departments that actually have cash invoices (for the filter dropdown). */
  async findDepartmentCounts(companyKey?: number): Promise<{ department_id: number; cnt: number }[]> {
    let sql = `
      SELECT sh.department_id, COUNT(*) AS cnt
      FROM sales_head sh
      WHERE ${IS_APPROVED_SQL}
        AND ${IS_CASH_MODE_SQL}
        AND COALESCE(sh.final_total, 0) > 0
        AND sh.department_id IS NOT NULL
    `;
    const params: any[] = [];
    if (companyKey != null) {
      sql += ` AND sh.company_key = ?`;
      params.push(companyKey);
    }
    sql += ` GROUP BY sh.department_id`;
    const rows = await this.salesDs.query(sql, params);
    return rows.map((r: any) => ({ department_id: Number(r.department_id), cnt: Number(r.cnt) }));
  }

  /** Clients that have cash invoices (for the filter dropdown). */
  async findClientCounts(
    companyKey?: number,
  ): Promise<{ client_id: number; client_name: string; cnt: number }[]> {
    let sql = `
      SELECT sh.client_id, cm.client_name, COUNT(*) AS cnt
      FROM sales_head sh
      JOIN client_master cm ON cm.client_id = sh.client_id
      WHERE ${IS_APPROVED_SQL}
        AND ${IS_CASH_MODE_SQL}
        AND COALESCE(sh.final_total, 0) > 0
    `;
    const params: any[] = [];
    if (companyKey != null) {
      sql += ` AND sh.company_key = ?`;
      params.push(companyKey);
    }
    sql += ` GROUP BY sh.client_id, cm.client_name ORDER BY cm.client_name ASC`;
    const rows = await this.salesDs.query(sql, params);
    return rows.map((r: any) => ({
      client_id: Number(r.client_id),
      client_name: String(r.client_name ?? ''),
      cnt: Number(r.cnt),
    }));
  }
}