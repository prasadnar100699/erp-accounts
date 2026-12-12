// src/modules/accounting/ar/repositories/ar-aging.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { InjectDataSource } from '@nestjs/typeorm';
import { ARAgingQueryDto } from '../dto/ar-aging-query.dto';
import { parseCreditDays, getAgingBucket, AgingBucket } from '../utils/aging.util';
import { notCashPaymentModeSql } from '../utils/payment-mode.util';
import { getBusinessToday } from '../../../../common/date/business-date.util';
import { addDaysToDateOnly, formatDatabaseDateOnly, formatDateOnly, parseDateOnly } from '../../../../common/date/date-only.util';

interface RawInvoiceRow {
  sales_inv_id: number;
  sales_inv_no: string | null;
  client_id: number;
  client_name: string | null;
  invoice_date: Date | string | null;
  entry_date: Date | string | null;
  final_amount: number;
  received_amount: number;
  credit_period: string | null;
}

export interface AgingInvoiceLine {
  invoice_state_id: number;
  invoice_no: string;
  invoice_date: string | null;
  due_date: string | null;
  outstanding_amount: number;
  days_overdue: number;
  aging_bucket: AgingBucket;
}

export interface AgingCustomerRow {
  client_id: number;
  customerName: string;
  amount_not_due: number;
  amount_0_30: number;
  amount_31_60: number;
  amount_61_90: number;
  amount_90plus: number;
  total_outstanding: number;
  oldest_bucket: AgingBucket;
}

const BUCKET_RANK: Record<AgingBucket, number> = {
  not_due: 0, '0-30': 1, '31-60': 2, '61-90': 3, '90+': 4,
};

@Injectable()
export class ARAgingRepository {
  private readonly logger = new Logger(ARAgingRepository.name);

  constructor(
    @InjectDataSource('sales')
    private readonly salesDataSource: DataSource,
  ) {}

  private async loadOpenInvoices(opts: { search?: string; clientId?: number } = {}): Promise<RawInvoiceRow[]> {
    let sql = `
      SELECT
        sh.sales_inv_id,
        sh.sales_inv_no,
        sh.client_id,
        cm.client_name,
        sh.invoice_date,
        sh.entry_date,
        COALESCE(sh.final_total, sh.final_amount, 0) AS final_amount,
        COALESCE(sh.received_amount, 0) AS received_amount,
        cm.credit_period
      FROM sales_head sh
      INNER JOIN client_master cm ON cm.client_id = sh.client_id
      WHERE sh.approval_status IN ('Approved', 'APPROVED')
        AND (COALESCE(sh.final_total, sh.final_amount, 0) - COALESCE(sh.received_amount, 0)) > 0
        AND ${notCashPaymentModeSql('sh')}
    `;
    const params: any[] = [];

    if (opts.clientId) {
      sql += ` AND sh.client_id = ?`;
      params.push(opts.clientId);
    }

    if (opts.search) {
      sql += ` AND (cm.client_name LIKE ? OR CAST(cm.client_id AS CHAR) LIKE ?)`;
      const wildcard = `%${opts.search}%`;
      params.push(wildcard, wildcard);
    }

    return this.salesDataSource.query(sql, params);
  }

  private computeLine(row: RawInvoiceRow, asOfDate: string): AgingInvoiceLine {
    const invoiceDateRaw = formatDatabaseDateOnly(row.invoice_date || row.entry_date) ?? asOfDate;
    const creditDays = parseCreditDays(row.credit_period);
    const dueDate = addDaysToDateOnly(invoiceDateRaw, creditDays);
    const asOf = parseDateOnly(asOfDate);
    const due = parseDateOnly(dueDate);
    const asOfOrdinal = Date.UTC(asOf.year, asOf.month - 1, asOf.day) / 86_400_000;
    const dueOrdinal = Date.UTC(due.year, due.month - 1, due.day) / 86_400_000;
    const daysOverdue = asOfOrdinal - dueOrdinal;

    const outstanding = Math.max(0, Number(row.final_amount || 0) - Number(row.received_amount || 0));

    return {
      invoice_state_id: row.sales_inv_id,
      invoice_no: row.sales_inv_no || `INV-${row.sales_inv_id}`,
      invoice_date: invoiceDateRaw,
      due_date: dueDate,
      outstanding_amount: outstanding,
      days_overdue: daysOverdue,
      aging_bucket: getAgingBucket(daysOverdue),
    };
  }

  async getAgingSummary(query: ARAgingQueryDto): Promise<AgingCustomerRow[]> {
    const asOfDate = query.as_of_date ? formatDateOnly(query.as_of_date) : getBusinessToday();
    const rows = await this.loadOpenInvoices({ search: query.search });

    const byClient = new Map<number, AgingCustomerRow>();

    for (const row of rows) {
      const line = this.computeLine(row, asOfDate);
      const clientId = Number(row.client_id);

      let entry = byClient.get(clientId);
      if (!entry) {
        entry = {
          client_id: clientId,
          customerName: row.client_name || `Client ${clientId}`,
          amount_not_due: 0,
          amount_0_30: 0,
          amount_31_60: 0,
          amount_61_90: 0,
          amount_90plus: 0,
          total_outstanding: 0,
          oldest_bucket: 'not_due',
        };
        byClient.set(clientId, entry);
      }

      switch (line.aging_bucket) {
        case 'not_due': entry.amount_not_due += line.outstanding_amount; break;
        case '0-30':    entry.amount_0_30    += line.outstanding_amount; break;
        case '31-60':   entry.amount_31_60   += line.outstanding_amount; break;
        case '61-90':   entry.amount_61_90   += line.outstanding_amount; break;
        case '90+':     entry.amount_90plus  += line.outstanding_amount; break;
      }
      entry.total_outstanding += line.outstanding_amount;
    }

    let result = Array.from(byClient.values());

    for (const entry of result) {
      if (entry.amount_90plus > 0) entry.oldest_bucket = '90+';
      else if (entry.amount_61_90 > 0) entry.oldest_bucket = '61-90';
      else if (entry.amount_31_60 > 0) entry.oldest_bucket = '31-60';
      else if (entry.amount_0_30 > 0) entry.oldest_bucket = '0-30';
      else entry.oldest_bucket = 'not_due';
    }

    // Bucket filter — server-side now
    if (query.bucket && query.bucket !== 'all') {
      result = result.filter((r) => {
        switch (query.bucket) {
          case 'not_due': return r.amount_not_due > 0;
          case '0-30':    return r.amount_0_30 > 0;
          case '31-60':   return r.amount_31_60 > 0;
          case '61-90':   return r.amount_61_90 > 0;
          case '90+':     return r.amount_90plus > 0;
          default: return true;
        }
      });
    }

    if (query.min_outstanding) {
      result = result.filter((r) => r.total_outstanding >= Number(query.min_outstanding));
    }

    const sortBy = query.sort_by || 'outstanding';
    const dir = (query.sort_order || 'desc') === 'asc' ? 1 : -1;

    result.sort((a, b) => {
      if (sortBy === 'name') return dir * a.customerName.localeCompare(b.customerName);
      if (sortBy === 'oldest') return dir * (BUCKET_RANK[a.oldest_bucket] - BUCKET_RANK[b.oldest_bucket]);
      return dir * (a.total_outstanding - b.total_outstanding);
    });

    return result;
  }

  async getClientInvoices(clientId: number, asOfDateStr?: string): Promise<AgingInvoiceLine[]> {
    const asOfDate = asOfDateStr ? formatDateOnly(asOfDateStr) : getBusinessToday();
    const rows = await this.loadOpenInvoices({ clientId });

    return rows
      .map((r) => this.computeLine(r, asOfDate))
      .sort((a, b) => b.days_overdue - a.days_overdue);
  }
}