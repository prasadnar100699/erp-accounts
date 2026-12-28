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

  private buildFilter(type: LedgerReportType, q: LedgerReportQuery) {
    const ap = type === 'PAYABLES';
    const partyCol = ap ? 'supplier_key' : 'client_id';
    const amountCol = ap ? 'total_amount' : 'invoice_amount';
    const paidExpr = ap
      ? 'GREATEST(COALESCE(total_amount, 0) - COALESCE(outstanding_amount, 0), 0)'
      : 'GREATEST(COALESCE(received_amount, 0), 0)';
    const outstandingExpr = 'GREATEST(COALESCE(outstanding_amount, 0), 0)';
    const where: string[] = ['1=1'];
    const params: any[] = [];

    if (q.fromDate) { where.push('DATE(invoice_date) >= ?'); params.push(q.fromDate); }
    if (q.toDate) { where.push('DATE(invoice_date) <= ?'); params.push(q.toDate); }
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
      where.push(`CAST(${partyCol} AS CHAR) LIKE ?`);
      params.push(like);
    }

    return { ap, table: this.table(type), partyCol, amountCol, paidExpr, outstandingExpr, where, params };
  }

  async findByParty(type: LedgerReportType, q: LedgerReportQuery, paged = true) {
    const f = this.buildFilter(type, q);
    const sql = `
      SELECT ${f.partyCol} AS party_id, currency_code,
        COUNT(*) AS invoice_count,
        COALESCE(SUM(${f.amountCol}), 0) AS total_amount,
        COALESCE(SUM(${f.paidExpr}), 0) AS paid_amount,
        COALESCE(SUM(${f.outstandingExpr}), 0) AS outstanding_amount
      FROM \`${f.table}\`
      WHERE ${f.where.join(' AND ')}
      GROUP BY ${f.partyCol}, currency_code
      ORDER BY ${f.partyCol} ASC, currency_code ASC`;
    const limit = Math.min(500, Math.max(1, Number(q.limit) || 50));
    const page = Math.max(1, Number(q.page) || 1);
    const rows = await this.accountsDs.query(
      paged ? `${sql} LIMIT ? OFFSET ?` : sql,
      paged ? [...f.params, limit, (page - 1) * limit] : f.params,
    );
    const countRows = await this.accountsDs.query(
      `SELECT COUNT(*) AS total FROM (
        SELECT ${f.partyCol}, currency_code FROM \`${f.table}\`
        WHERE ${f.where.join(' AND ')}
        GROUP BY ${f.partyCol}, currency_code
      ) grouped_parties`,
      f.params,
    );
    const summaryByCurrency = await this.accountsDs.query(
      `SELECT currency_code, COUNT(*) AS invoice_count,
        COUNT(DISTINCT ${f.partyCol}) AS party_count,
        COALESCE(SUM(${f.amountCol}), 0) AS total_amount,
        COALESCE(SUM(${f.paidExpr}), 0) AS paid_amount,
        COALESCE(SUM(${f.outstandingExpr}), 0) AS outstanding_amount
       FROM \`${f.table}\` WHERE ${f.where.join(' AND ')}
       GROUP BY currency_code ORDER BY currency_code`,
      f.params,
    );
    return { rows, total: Number(countRows[0]?.total || 0), summaryByCurrency };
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
      parties: ids.map(id => ({ id, name: names.get(id) || `${ap ? 'Supplier' : 'Client'} #${id}` })),
      currencies: currencies.map((r: any) => r.value),
      companies: companies.map((r: any) => r.value),
    };
  }
}
