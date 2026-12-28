import { Injectable } from '@nestjs/common';
import { LedgerReportQuery, LedgerReportType, PayablesReceivablesReportRepository } from '../repositories/payables-receivables-report.repository';

const n = (v: any): number => Number(v ?? 0) || 0;
const round2 = (v: number): number => Math.round((v + Number.EPSILON) * 100) / 100;

@Injectable()
export class PayablesReceivablesReportService {
  constructor(private readonly repo: PayablesReceivablesReportRepository) {}

  private normalize(q: any): LedgerReportQuery {
    return {
      fromDate: q.fromDate, toDate: q.toDate, companyKey: q.companyKey,
      partyId: q.partyId, paymentStatus: q.paymentStatus, currency: q.currency,
      search: q.search, page: Math.max(1, n(q.page) || 1),
      limit: Math.min(500, Math.max(1, n(q.limit) || 50)),
    };
  }

  async getReport(type: LedgerReportType, raw: any) {
    const q = this.normalize(raw);
    const result = await this.repo.findByParty(type, q);
    const ids: number[] = [...new Set<number>(result.rows.map((r: any) => Number(r.party_id)).filter((id: number) => Number.isFinite(id)))];
    const names = await this.repo.partyNames(type, ids);
    const partyLabel = type === 'PAYABLES' ? 'Supplier' : 'Client';
    const data = result.rows.map((r: any) => ({
      partyId: Number(r.party_id),
      partyName: names.get(Number(r.party_id)) || `${partyLabel} #${r.party_id}`,
      invoiceCount: n(r.invoice_count),
      totalAmount: round2(n(r.total_amount)),
      paidAmount: round2(n(r.paid_amount)),
      outstandingAmount: round2(n(r.outstanding_amount)),
      currency: r.currency_code || '',
    }));
    const page = q.page || 1, limit = q.limit || 50;
    return {
      success: true,
      type,
      data,
      pagination: { page, limit, total: result.total, pages: Math.ceil(result.total / limit) },
      summaryByCurrency: result.summaryByCurrency.map((s: any) => ({
        currency: s.currency_code || '',
        partyCount: n(s.party_count),
        invoiceCount: n(s.invoice_count),
        totalAmount: round2(n(s.total_amount)),
        paidAmount: round2(n(s.paid_amount)),
        outstandingAmount: round2(n(s.outstanding_amount)),
      })),
    };
  }

  async getFilters(type: LedgerReportType) {
    return { success: true, data: await this.repo.filterValues(type) };
  }

  async exportCsv(type: LedgerReportType, raw: any) {
    const q = this.normalize({ ...raw, page: 1, limit: 500 });
    const all = await this.repo.findByParty(type, q, false);
    const ids: number[] = [...new Set<number>(all.rows.map((r: any) => Number(r.party_id)).filter((id: number) => Number.isFinite(id)))];
    const names = await this.repo.partyNames(type, ids);
    const partyLabel = type === 'PAYABLES' ? 'Supplier' : 'Client';
    const headers = [type === 'PAYABLES' ? 'Supplier' : 'Client', 'Total Invoices',
      type === 'PAYABLES' ? 'Total Purchased' : 'Total Sales', 'Total Paid', 'Outstanding', 'Currency'];
    const cell = (v: any) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const lines = all.rows.map((r: any) => [
      names.get(Number(r.party_id)) || `${partyLabel} #${r.party_id}`,
      n(r.invoice_count), n(r.total_amount), n(r.paid_amount), n(r.outstanding_amount), r.currency_code,
    ].map(cell).join(','));
    return [headers.map(cell).join(','), ...lines].join('\r\n');
  }
}
