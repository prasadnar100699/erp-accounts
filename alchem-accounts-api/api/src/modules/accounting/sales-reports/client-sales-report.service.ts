// alchem-accounts-api/src/modules/accounting/sales-reports/client-sales-report.service.ts
import { Injectable } from '@nestjs/common';
import { CashSalesReportService } from './cash/services/cash-sales-report.service';
import { CreditSalesReportService } from '../sales-credit-note/credit/services/credit-sales-report.service';

const PAGE_SIZE = 500;
const MAX_ROWS = 20000;
const num = (v: any) => Number(v ?? 0) || 0;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
/** Trim + upper-case a string query value; undefined when empty. */
const up = (v: any) => (typeof v === 'string' && v.trim() ? v.trim().toUpperCase() : undefined);
/** Same as up(), but 'ALL' means "no filter". */
const upNoAll = (v: any) => {
  const u = up(v);
  return u && u !== 'ALL' ? u : undefined;
};

@Injectable()
export class ClientSalesReportService {
  constructor(
    private readonly cash: CashSalesReportService,
    private readonly credit: CreditSalesReportService,
  ) {}

  async getFilters() {
    const [cash, credit] = await Promise.all([this.cash.getFilters(), this.credit.getFilters()]);
    const c = cash?.data ?? {};
    const cr = credit?.data ?? {};
    const merge = (a: any[] = [], b: any[] = []) => [...new Map([...a, ...b].map(x => [Number(x.id), x])).values()]
      .sort((x, y) => String(x.name).localeCompare(String(y.name)));
    const strings = (a: string[] = [], b: string[] = []) => [...new Set([...a, ...b].filter(Boolean))].sort();
    return { success: true, data: {
      clients: merge(c.clients, cr.clients), departments: merge(c.departments, cr.departments),
      createdBy: merge(c.createdBy, cr.createdBy), approvedBy: merge(c.approvedBy, cr.approvedBy), receivedBy: c.receivedBy ?? [],
      cashAccounts: c.cashAccounts ?? [], currencies: strings(c.currencies, [cr.currency]),
      approvalStatuses: strings(c.approvalStatuses, cr.approvalStatuses),
      obrStatuses: strings(c.obrStatuses, cr.obrStatuses),
      customerCategories: cr.customerCategories ?? [],
      collectionStatuses: c.collectionStatuses ?? [],
    }};
  }

  async getReport(q: any) {
    const salesType = String(q.salesType ?? 'ALL').toUpperCase();

    // This controller has no ValidationPipe, so normalise the values the sub-services expect.
    const approvalStatus = up(q.approvalStatus);
    const obrStatus = upNoAll(q.obrStatus);
    const currency = upNoAll(q.currency);
    const rawPay = upNoAll(q.paymentStatus);
    const payFilter = rawPay === 'PARTIALLY_PAID' ? 'PARTIAL' : rawPay; // PAID | PARTIAL | UNPAID | NOT_APPROVED
    const collectionStatus = upNoAll(q.collectionStatus);
    const agingBucket = upNoAll(q.agingBucket);
    const creditLimitStatus = upNoAll(q.creditLimitStatus);
    const minOutstanding = q.minOutstanding != null && q.minOutstanding !== '' ? num(q.minOutstanding) : undefined;

    // Filters that only exist on one side: when one is active, the other side has nothing to show.
    const hasCashOnly = !!(q.cashAccountId || q.receivedBy || collectionStatus);
    const hasCreditOnly = !!(q.dueFromDate || q.dueToDate || agingBucket || creditLimitStatus || q.customerCategory);
    const includeCash = salesType !== 'CREDIT' && !hasCreditOnly;
    const includeCredit = salesType !== 'CASH' && !hasCashOnly;

    const common: any = {
      fromDate: q.fromDate, toDate: q.toDate,
      departmentIds: Array.isArray(q.departmentIds) ? q.departmentIds.join(',') : q.departmentIds,
      clientIds: Array.isArray(q.clientIds) ? q.clientIds.join(',') : q.clientIds,
      approvalStatus, obrStatus, createdBy: q.createdBy, approvedBy: q.approvedBy, search: q.search,
      companyKey: q.companyKey, limit: PAGE_SIZE,
    };
    const cashQ = {
      ...common, dateBasis: up(q.dateBasis), currency, cashAccountId: q.cashAccountId,
      collectionStatus: payFilter === 'PAID' ? 'RECEIVED' : payFilter === 'UNPAID' ? 'PENDING_RECEIPT' : collectionStatus,
      receivedBy: q.receivedBy,
    };
    const creditQ = {
      ...common, dueFromDate: q.dueFromDate, dueToDate: q.dueToDate, asOfDate: q.asOfDate,
      customerCategory: q.customerCategory, paymentStatus: payFilter, agingBucket, creditLimitStatus,
      minOutstanding, sortBy: q.sortBy, sortOrder: q.sortOrder,
    };

    const [cashRows, creditRows] = await Promise.all([
      includeCash ? this.fetchAll(this.cash, cashQ) : [],
      includeCredit ? this.fetchAll(this.credit, creditQ) : [],
    ]);

    const rows = [
      ...cashRows.map((r: any) => ({
        ...r, salesType: 'CASH', clientId: r.clientId ?? r.customerId,
        netAmount: num(r.netInvoiceAmount),
        invoiceTotal: num(r.invoiceTotal), receivedAmount: num(r.receivedAmount),
        outstandingAmount: num(r.outstandingAmount),
        paymentStatus: r.collectionStatus === 'RECEIVED' ? 'PAID'
          : r.collectionStatus === 'NOT_APPROVED' ? 'NOT_APPROVED' : 'UNPAID',
      })),
      ...creditRows.map((r: any) => ({
        ...r, salesType: 'CREDIT', invoiceTotal: num(r.totalAmount),
        receivedAmount: num(r.collectedAmount), outstandingAmount: num(r.outstandingAmount),
        paymentStatus: r.paymentStatus === 'PARTIAL' ? 'PARTIALLY_PAID' : r.paymentStatus,
      })),
    ];

    const filtered = rows.filter((r: any) => {
      if (q.invoiceNumber && !String(r.invoiceNo ?? '').toLowerCase().includes(String(q.invoiceNumber).toLowerCase())) return false;
      if (currency && String(r.currency ?? '').toUpperCase() !== currency) return false;
      if (payFilter) {
        const p = String(r.paymentStatus ?? '').toUpperCase();
        if ((p === 'PARTIALLY_PAID' ? 'PARTIAL' : p) !== payFilter) return false;
      }
      if (minOutstanding != null && num(r.outstandingAmount) < minOutstanding) return false;
      return true;
    }).sort((a: any, b: any) => {
      const field = String(q.sortBy ?? 'INVOICE_DATE').toUpperCase();
      const direction = String(q.sortOrder ?? 'desc').toLowerCase() === 'asc' ? 1 : -1;
      const values: Record<string, [any, any]> = {
        INVOICE_DATE: [a.invoiceDate, b.invoiceDate], DUE_DATE: [a.dueDate, b.dueDate],
        NET: [a.netAmount ?? a.netSales, b.netAmount ?? b.netSales],
        OUTSTANDING: [a.outstandingAmount, b.outstandingAmount],
        DAYS_OVERDUE: [a.daysOverdue, b.daysOverdue], CUSTOMER: [a.customerName, b.customerName],
      };
      const [av, bv] = values[field] ?? values.INVOICE_DATE;
      const compared = typeof av === 'number' || typeof bv === 'number'
        ? num(av) - num(bv) : String(av ?? '').localeCompare(String(bv ?? ''));
      return compared * direction || String(a.invoiceNo).localeCompare(String(b.invoiceNo));
    });

    const total = filtered.length;
    const page = Math.max(1, num(q.page) || 1);
    const limit = Math.min(500, Math.max(1, num(q.limit) || 50));
    const data = filtered.slice((page - 1) * limit, page * limit);

    // KPI summary over the whole filtered set (not just the current page)
    const s = filtered.reduce((acc: any, r: any) => {
      const isCash = r.salesType === 'CASH';
      const totalAmt = num(r.invoiceTotal);
      const received = num(r.receivedAmount);
      const outstanding = num(r.outstandingAmount);

      acc.invoiceCount++;
      acc.invoiceTotal += totalAmt;
      acc.receivedAmount += received;
      acc.outstandingAmount += outstanding;
      acc.netAmount += num(r.netAmount ?? r.netInvoiceAmount);
      acc.discountAmount += num(r.discountAmount);
      acc.taxAmount += num(r.taxAmount);

      if (isCash) {
        acc.cashInvoiceCount++;
        acc.totalCashSales += totalAmt;
        acc.cashReceived += received;
        acc.cashPending += outstanding;
        if (r.collectionStatus === 'PENDING_RECEIPT') acc.cashPendingCount++;
      } else {
        acc.creditInvoiceCount++;
        acc.totalCreditSales += totalAmt;
        acc.creditCollected += received;
        acc.creditOutstanding += outstanding;
        acc.creditNoteAmount += num(r.creditNoteAmount);
        if (num(r.daysOverdue) > 0 && outstanding > 0) {
          acc.overdueAmount += outstanding;
          acc.overdueCount++;
        }
      }
      return acc;
    }, {
      invoiceCount: 0, cashInvoiceCount: 0, creditInvoiceCount: 0,
      invoiceTotal: 0, totalCashSales: 0, totalCreditSales: 0,
      receivedAmount: 0, cashReceived: 0, creditCollected: 0,
      outstandingAmount: 0, cashPending: 0, cashPendingCount: 0, creditOutstanding: 0,
      overdueAmount: 0, overdueCount: 0, creditNoteAmount: 0,
      netAmount: 0, discountAmount: 0, taxAmount: 0,
    });
    for (const k of Object.keys(s)) if (!/Count$/.test(k)) s[k] = r2(s[k]);
    s.collectionRate = s.invoiceTotal > 0 ? Math.round((s.receivedAmount / s.invoiceTotal) * 1000) / 10 : 0;

    return { success: true, data, summary: s, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
  }

  private async fetchAll(service: any, query: any) {
    const first = await service.getReport({ ...query, page: 1, limit: PAGE_SIZE });
    const rows = [...(first?.data ?? [])];
    const pages = Math.min(40, Math.ceil(Number(first?.pagination?.total ?? rows.length) / PAGE_SIZE));
    for (let p = 2; p <= pages; p++) {
      const result = await service.getReport({ ...query, page: p, limit: PAGE_SIZE });
      rows.push(...(result?.data ?? []));
      if (rows.length >= MAX_ROWS) break;
    }
    return rows.slice(0, MAX_ROWS);
  }
}