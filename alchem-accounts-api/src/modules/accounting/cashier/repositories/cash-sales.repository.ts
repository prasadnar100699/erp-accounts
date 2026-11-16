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
  async markPosted(invoiceId: number, journalEntryId: number): Promise<void> {
    const result = await this.salesDs.query(
      `
      UPDATE sales_head AS sh
      SET sh.accounting_posted = 1,
          sh.accounting_posted_at = ?,
          sh.journal_entry_id = ?
      WHERE sh.sales_inv_id = ?
        AND COALESCE(sh.accounting_posted, 0) = 0
        AND ${IS_CASH_MODE_SQL}
      `,
      [new Date(), journalEntryId, invoiceId],
    );
    const affected =
      result?.affectedRows ?? (Array.isArray(result) ? result[0]?.affectedRows : 0);
    if (!affected || Number(affected) === 0) {
      throw new ConflictException(
        `Invoice ${invoiceId} was already received or is no longer a Cash invoice.`,
      );
    }
  }
}