import { Injectable } from '@nestjs/common';
import { LedgerReportQuery, LedgerReportType, PayablesReceivablesReportRepository } from '../repositories/payables-receivables-report.repository';

const n = (v: any): number => Number(v ?? 0) || 0;
const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;
const dateText = (v: any) => v ? (v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10)) : null;

@Injectable()
export class PayablesReceivablesReportService {
  constructor(private readonly repo: PayablesReceivablesReportRepository) {}

  private normalize(type: LedgerReportType, q: any): LedgerReportQuery {
    return { fromDate: q.fromDate, toDate: q.toDate, companyKey: q.companyKey,
      partyId: q.partyId, paymentStatus: q.paymentStatus, currency: q.currency,
      search: q.search, page: Math.max(1, n(q.page) || 1),
      limit: Math.min(500, Math.max(1, n(q.limit) || 50)) };
  }

  async getReport(type: LedgerReportType, raw: any) {
    const q = this.normalize(type, raw);
    const result = await this.repo.find(type, q);
    const ids: number[] = [...new Set<number>(result.rows.map((r: any) => Number(r.party_id)).filter((id: number) => Number.isFinite(id)))];
    const names = await this.repo.partyNames(type, ids);
    const data = result.rows.map((r: any) => {
      const total = n(r.total_amount), paid = n(r.paid_amount), outstanding = n(r.outstanding_amount);
      return { id: Number(r.id), sourceInvoiceId: Number(r.source_invoice_id),
        partyId: Number(r.party_id), partyName: names.get(Number(r.party_id)) || `${type === 'PAYABLES' ? 'Supplier' : 'Customer'} #${r.party_id}`,
        invoiceNumber: r.invoice_number || '', invoiceDate: dateText(r.invoice_date),
        totalAmount: round2(total), paidAmount: round2(paid), outstandingBalance: round2(outstanding),
        currency: r.currency_code || '', paymentStatus: outstanding <= 0.005 ? 'PAID' : paid > 0.005 ? 'PARTIAL' : 'UNPAID',
        companyKey: r.company_key };
    });
    const s = result.summary;
    const page = q.page || 1, limit = q.limit || 50;
    return { success: true, type, data,
      pagination: { page, limit, total: result.total, pages: Math.ceil(result.total / limit) },
      summary: { invoiceCount: n(s.invoice_count), totalAmount: round2(n(s.total_amount)),
        paidAmount: round2(n(s.paid_amount)), outstandingBalance: round2(n(s.outstanding_amount)) } };
  }

  async getFilters(type: LedgerReportType) {
    return { success: true, data: await this.repo.filterValues(type) };
  }

  async exportCsv(type: LedgerReportType, raw: any) {
    const q = this.normalize(type, raw);
    const all = await this.repo.find(type, q, false);
    const ids: number[] = [...new Set<number>(all.rows.map((r: any) => Number(r.party_id)).filter((id: number) => Number.isFinite(id)))];
    const names = await this.repo.partyNames(type, ids);
    const headers = ['Party Name','Invoice Number','Invoice Date','Total Amount','Paid Amount','Outstanding Balance','Currency','Payment Status','Company'];
    const cell = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = all.rows.map((r: any) => {
      const paid = n(r.paid_amount), outstanding = n(r.outstanding_amount);
      const status = outstanding <= 0.005 ? 'PAID' : paid > 0.005 ? 'PARTIAL' : 'UNPAID';
      return [names.get(Number(r.party_id)) || `${type === 'PAYABLES' ? 'Supplier' : 'Customer'} #${r.party_id}`,
        r.invoice_number, dateText(r.invoice_date), n(r.total_amount), paid, outstanding, r.currency_code, status, r.company_key].map(cell).join(',');
    });
    return [headers.map(cell).join(','), ...lines].join('\r\n');
  }
}
