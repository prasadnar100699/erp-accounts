import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ARCreditInvoiceQueryDto } from '../dto/ar-credit-invoice-query.dto';
import { parseCreditDays } from '../utils/aging.util';

const TOTAL_AMOUNT_SQL = `COALESCE(sh.final_total, 0)`;
const TAX_AMOUNT_SQL = `COALESCE(sh.tax_amount, 0)`;
// Same receivable basis as SalesSyncService.buildPostingContext().
const AMOUNT_SQL = `(${TOTAL_AMOUNT_SQL} + ${TAX_AMOUNT_SQL})`;
const DISCOUNT_SQL = `COALESCE(
  NULLIF(sh.discount_amount, 0),
  (SELECT SUM((spd.product_qty * spd.product_rate) * spd.discount / 100)
     FROM sales_product_details spd
    WHERE spd.product_price_category = 'WHOLESALE'
      AND spd.sales_inv_details = sh.sales_inv_id),
  0)`;
const RECEIVED_SQL = `COALESCE(sh.received_amount, 0)`;
const INVOICE_DATE_SQL = `COALESCE(sh.invoice_date, sh.entry_date)`;

export interface CreditInvoiceRow {
  invoiceId: number;
  invoiceNo: string;
  invoiceDate: string | null;
  dueDate: string | null;
  clientId: number;
  clientName: string;
  companyKey: number | null;
  currency: string;
  /** SalesSync total_amount = sales_head.final_total (before tax). */
  invoiceAmount: number;
  totalAmount: number;
  /** SalesSync net_amount = sales_head.final_amount. */
  netAmount: number;
  discountAmount: number;
  taxAmount: number;
  /** SalesSync customer_ledger_amount = total_amount + tax_amount. */
  customerLedgerAmount: number;
  receivedAmount: number;
  outstandingAmount: number;
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
  journalEntryId: number;
  voucherNumber: string | null;
  voucherDate: string | null;
  postedAt: string | null;
}

export interface CreditInvoiceSummary {
  totalCount: number;
  totalAmount: number;
  receivedAmount: number;
  outstandingAmount: number;
}

const ymd = (v: any): string | null => {
  if (!v) return null;

  const d = v instanceof Date ? v : new Date(v);

  if (Number.isNaN(d.getTime())) {
    return typeof v === 'string' ? v.slice(0, 10) : null;
  }

  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

@Injectable()
export class ARCreditInvoiceRepository {
  private readonly logger = new Logger(ARCreditInvoiceRepository.name);

  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
  ) {}

  /**
   * Only user-selected filters are applied.
   * No approval, accounting-posted, journal-entry, payment-mode,
   * or minimum-invoice-amount conditions are applied.
   */
  private buildWhere(q: ARCreditInvoiceQueryDto, withStatus: boolean) {
    const where: string[] = [];
    const params: any[] = [];

    if (q.companyKey != null) {
      where.push(`sh.company_key = ?`);
      params.push(q.companyKey);
    }

    if (q.clientId) {
      where.push(`sh.client_id = ?`);
      params.push(q.clientId);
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

    if (withStatus && q.status && q.status !== 'all') {
      if (q.status === 'paid') {
        where.push(`(${AMOUNT_SQL} - ${RECEIVED_SQL}) <= 0.01`);
      }

      if (q.status === 'partial') {
        where.push(
          `${RECEIVED_SQL} > 0 AND (${AMOUNT_SQL} - ${RECEIVED_SQL}) > 0.01`,
        );
      }

      if (q.status === 'unpaid') {
        where.push(`${RECEIVED_SQL} <= 0`);
      }
    }

    return {
      whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '',
      params,
    };
  }

  async findPage(q: ARCreditInvoiceQueryDto): Promise<{
    rows: CreditInvoiceRow[];
    total: number;
    summary: CreditInvoiceSummary;
  }> {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;

    const from = `
      FROM sales_head sh
      LEFT JOIN client_master cm
        ON cm.client_id = sh.client_id
    `;

    const listW = this.buildWhere(q, true);
    const sumW = this.buildWhere(q, false);

    // Fetch all sales_head invoices matching only the optional user filters.
    const [rows, countRows, sumRows] = await Promise.all([
      this.salesDs.query(
        `
        SELECT
          sh.sales_inv_id,
          sh.sales_inv_no,
          ${INVOICE_DATE_SQL} AS invoice_date,
          sh.client_id,
          cm.client_name,
          cm.credit_period,
          sh.company_key,
          ${TOTAL_AMOUNT_SQL} AS total_amount,
          COALESCE(sh.final_amount, 0) AS net_amount,
          ${DISCOUNT_SQL} AS discount_amount,
          ${TAX_AMOUNT_SQL} AS tax_amount,
          ${AMOUNT_SQL} AS customer_ledger_amount,
          ${RECEIVED_SQL} AS received_amount,
          sh.journal_entry_id,
          sh.accounting_posted_at
        ${from}
        ${listW.whereSql}
        ORDER BY ${INVOICE_DATE_SQL} DESC, sh.sales_inv_id DESC
        LIMIT ? OFFSET ?
        `,
        [...listW.params, limit, (page - 1) * limit],
      ),
      this.salesDs.query(
        `
        SELECT COUNT(*) AS cnt
        ${from}
        ${listW.whereSql}
        `,
        listW.params,
      ),
      this.salesDs.query(
        `
        SELECT
          COUNT(*) AS total_count,
          COALESCE(SUM(${AMOUNT_SQL}), 0) AS total_amount,
          COALESCE(SUM(${RECEIVED_SQL}), 0) AS received_amount,
          COALESCE(
            SUM(GREATEST(${AMOUNT_SQL} - ${RECEIVED_SQL}, 0)),
            0
          ) AS outstanding_amount
        ${from}
        ${sumW.whereSql}
        `,
        sumW.params,
      ),
    ]);

    // Voucher lookup is optional and never controls invoice visibility.
    const jeIds = [
      ...new Set<number>(
        rows
          .map((r: any) => Number(r.journal_entry_id))
          .filter((n: number) => Number.isFinite(n) && n > 0),
      ),
    ];

    const voucherMap = new Map<
      number,
      { no: string | null; date: string | null }
    >();

    if (jeIds.length) {
      try {
        const je = await this.accountsDs.query(
          `
          SELECT id, voucher_number, date
          FROM journal_entries
          WHERE id IN (${jeIds.map(() => '?').join(',')})
          `,
          jeIds,
        );

        for (const j of je) {
          voucherMap.set(Number(j.id), {
            no: j.voucher_number ?? null,
            date: ymd(j.date),
          });
        }
      } catch (e) {
        this.logger.warn(`Voucher lookup failed: ${(e as Error).message}`);
      }
    }

    const mapped: CreditInvoiceRow[] = rows.map((r: any) => {
      const totalAmount = Number(r.total_amount ?? 0);
      const netAmount = Number(r.net_amount ?? 0);
      const discountAmount = Number(r.discount_amount ?? 0);
      const taxAmount = Number(r.tax_amount ?? 0);
      const amount = Number(r.customer_ledger_amount ?? (totalAmount + taxAmount));
      const received = Number(r.received_amount ?? 0);
      const outstanding = Math.max(0, amount - received);

      const invDate = r.invoice_date ? new Date(r.invoice_date) : null;
      let dueDate: string | null = null;

      if (invDate && !Number.isNaN(invDate.getTime())) {
        const d = new Date(invDate);
        d.setDate(d.getDate() + parseCreditDays(r.credit_period));
        dueDate = ymd(d);
      }

      const journalEntryId = r.journal_entry_id
        ? Number(r.journal_entry_id)
        : 0;
      const voucher = journalEntryId
        ? voucherMap.get(journalEntryId)
        : undefined;

      return {
        invoiceId: Number(r.sales_inv_id),
        invoiceNo: r.sales_inv_no ?? `INV-${r.sales_inv_id}`,
        invoiceDate: ymd(r.invoice_date),
        dueDate,
        clientId: r.client_id != null ? Number(r.client_id) : 0,
        clientName: r.client_name ?? '',
        companyKey: r.company_key != null ? Number(r.company_key) : null,
        currency: 'BIF',
        invoiceAmount: totalAmount,
        totalAmount,
        netAmount,
        discountAmount,
        taxAmount,
        customerLedgerAmount: amount,
        receivedAmount: received,
        outstandingAmount: outstanding,
        paymentStatus:
          outstanding <= 0.01
            ? 'PAID'
            : received > 0
              ? 'PARTIAL'
              : 'UNPAID',
        journalEntryId,
        voucherNumber: voucher?.no ?? null,
        voucherDate: voucher?.date ?? null,
        postedAt: r.accounting_posted_at
          ? new Date(r.accounting_posted_at).toISOString()
          : null,
      };
    });

    const s = sumRows?.[0] ?? {};

    return {
      rows: mapped,
      total: Number(countRows?.[0]?.cnt ?? 0),
      summary: {
        totalCount: Number(s.total_count ?? 0),
        totalAmount: Number(s.total_amount ?? 0),
        receivedAmount: Number(s.received_amount ?? 0),
        outstandingAmount: Number(s.outstanding_amount ?? 0),
      },
    };
  }
}
