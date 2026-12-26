import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { ApInvoiceState } from '../../entities/ap-invoice-state.entity';
import { ARInvoiceState } from '../../entities/ar-invoice-state.entity';

export type LedgerReportType = 'PAYABLES' | 'RECEIVABLES';
export interface LedgerReportQuery {
  fromDate?: string; toDate?: string; companyKey?: string | number;
  partyId?: string | number; paymentStatus?: string; currency?: string;
  search?: string; page?: number; limit?: number;
}

@Injectable()
export class PayablesReceivablesReportRepository {
  constructor(
    @InjectDataSource() private readonly accountsDs: DataSource,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('sales') private readonly salesDs: DataSource,
  ) {}

  private table(type: LedgerReportType): string {
    return this.accountsDs.getMetadata(type === 'PAYABLES' ? ApInvoiceState : ARInvoiceState).tableName;
  }

  async find(type: LedgerReportType, q: LedgerReportQuery, paged = true) {
    const ap = type === 'PAYABLES';
    const table = this.table(type);
    const partyCol = ap ? 'supplier_key' : 'client_id';
    const invoiceCol = ap ? 'invoice_number' : 'invoice_no';
    const dateCol = 'invoice_date';
    const amountCol = ap ? 'total_amount' : 'invoice_amount';
    const paidExpr = ap
      ? 'GREATEST(COALESCE(total_amount, 0) - COALESCE(outstanding_amount, 0), 0)'
      : 'COALESCE(received_amount, 0)';
    const outstandingExpr = 'GREATEST(COALESCE(outstanding_amount, 0), 0)';
    const where: string[] = ['1=1'];
    const params: any[] = [];

    if (q.fromDate) { where.push(`DATE(${dateCol}) >= ?`); params.push(q.fromDate); }
    if (q.toDate) { where.push(`DATE(${dateCol}) <= ?`); params.push(q.toDate); }
    if (q.companyKey != null && q.companyKey !== '') { where.push('company_key = ?'); params.push(q.companyKey); }
    if (q.partyId != null && q.partyId !== '') { where.push(`${partyCol} = ?`); params.push(q.partyId); }
    if (q.currency) { where.push('UPPER(currency_code) = ?'); params.push(q.currency.toUpperCase()); }

    const status = q.paymentStatus?.toUpperCase();
    if (status && status !== 'ALL') {
      if (status === 'PAID') where.push(`${outstandingExpr} <= 0.005`);
      else if (status === 'PARTIAL' || status === 'PARTIALLY_PAID') where.push(`${outstandingExpr} > 0.005 AND ${paidExpr} > 0.005`);
      else if (status === 'UNPAID') where.push(`${outstandingExpr} > 0.005 AND ${paidExpr} <= 0.005`);
    }
    if (q.search?.trim()) {
      const like = `%${q.search.trim()}%`;
      where.push(`(${invoiceCol} LIKE ? OR CAST(${partyCol} AS CHAR) LIKE ?)`);
      params.push(like, like);
    }

    const sql = `SELECT id, source_invoice_id, ${partyCol} AS party_id,
      ${invoiceCol} AS invoice_number, ${dateCol} AS invoice_date,
      ${amountCol} AS total_amount, ${paidExpr} AS paid_amount,
      ${outstandingExpr} AS outstanding_amount, currency_code, company_key
      FROM \`${table}\` WHERE ${where.join(' AND ')}
      ORDER BY ${dateCol} DESC, ${ap ? 'id' : 'invoice_state_id'} DESC`;
    const limit = Math.min(500, Math.max(1, Number(q.limit) || 50));
    const page = Math.max(1, Number(q.page) || 1);
    const rows = await this.accountsDs.query(
      paged ? `${sql} LIMIT ? OFFSET ?` : sql,
      paged ? [...params, limit, (page - 1) * limit] : params,
    );
    const countRows = await this.accountsDs.query(
      `SELECT COUNT(*) AS total FROM \`${table}\` WHERE ${where.join(' AND ')}`, params,
    );
    const summaryRows = await this.accountsDs.query(
      `SELECT COUNT(*) AS invoice_count, COALESCE(SUM(${amountCol}),0) AS total_amount,
       COALESCE(SUM(${paidExpr}),0) AS paid_amount, COALESCE(SUM(${outstandingExpr}),0) AS outstanding_amount
       FROM \`${table}\` WHERE ${where.join(' AND ')}`, params,
    );
    return { rows, total: Number(countRows[0]?.total || 0), summary: summaryRows[0] || {} };
  }

  async partyNames(type: LedgerReportType, ids: number[]): Promise<Map<number, string>> {
    if (!ids.length) return new Map<number, string>();
    const marks = ids.map(() => '?').join(',');
    const sql = type === 'PAYABLES'
      ? `SELECT supplier_key AS id, supplier_name AS name FROM supplier_master WHERE supplier_key IN (${marks})`
      : `SELECT client_id AS id, client_name AS name FROM client_master WHERE client_id IN (${marks})`;
    const ds = type === 'PAYABLES' ? this.inventoryDs : this.salesDs;
    const rows = await ds.query(sql, ids);
    return new Map<number, string>(rows.map((r: any) => [Number(r.id), String(r.name || '')]));
  }

  async filterValues(type: LedgerReportType) {
    const ap = type === 'PAYABLES';
    const table = this.table(type);
    const partyCol = ap ? 'supplier_key' : 'client_id';
    const [parties, currencies, companies] = await Promise.all([
      this.accountsDs.query(`SELECT DISTINCT ${partyCol} AS id FROM \`${table}\` WHERE ${partyCol} IS NOT NULL ORDER BY ${partyCol}`),
      this.accountsDs.query(`SELECT DISTINCT currency_code AS value FROM \`${table}\` WHERE currency_code IS NOT NULL ORDER BY currency_code`),
      this.accountsDs.query(`SELECT DISTINCT company_key AS value FROM \`${table}\` WHERE company_key IS NOT NULL ORDER BY company_key`),
    ]);
    const ids: number[] = parties.map((r: any) => Number(r.id)).filter((id: number) => Number.isFinite(id));
    const names = await this.partyNames(type, ids);
    return {
      parties: ids.map(id => ({ id, name: names.get(id) || `${ap ? 'Supplier' : 'Customer'} #${id}` })),
      currencies: currencies.map((r: any) => r.value),
      companies: companies.map((r: any) => r.value),
    };
  }
}
