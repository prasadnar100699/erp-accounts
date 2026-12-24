// src/modules/accounting/sales-reports/credit/services/credit-sales-report.service.ts
import { HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { fetchUserNames } from '../../../../../common/utils/user-key.util';
import { LOCAL_CURRENCY } from '../../../sales-reports/cash/repositories/cash-sales-report.repository';
import { CreditSalesReportQueryDto } from '../dto/credit-sales-report.dto';
import {
  CreditInvoiceRaw,
  CreditSalesReportRow,
  TimelineEvent,
} from '../interfaces/credit-sales-report.interface';
import { CreditSalesReportRepository } from '../repositories/credit-sales-report.repository';

const EXPORT_MAX_ROWS = 20000;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

@Injectable()
export class CreditSalesReportService {
  private readonly logger = new Logger(CreditSalesReportService.name);

  constructor(
    private readonly repo: CreditSalesReportRepository,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  // ───────────────────────── list + summary ─────────────────────────────────

  async getReport(q: CreditSalesReportQueryDto) {
    try {
      const page = q.page ?? 1;
      const limit = q.limit ?? 50;
      const ctx = await this.repo.buildCtx(q.asOfDate);

      const [{ rows, total }, summary] = await Promise.all([
        this.repo.findInvoices(q, ctx, { page, limit }),
        this.repo.getSummary(q, ctx),
      ]);

      return {
        success: true,
        message: 'Credit sales report fetched successfully',
        asOfDate: ctx.asOf,
        data: await this.enrich(rows),
        summary,
        pagination: { page, limit, total, pages: limit > 0 ? Math.ceil(total / limit) : 0 },
      };
    } catch (e) {
      this.fail('getReport', e, 'Failed to fetch credit sales report');
    }
  }

  // ───────────────────────── tracking ───────────────────────────────────────

  async getInvoiceTrack(invoiceId: number, asOfDate?: string) {
    try {
      const ctx = await this.repo.buildCtx(asOfDate);
      const raw = await this.repo.findInvoiceById(invoiceId, ctx);
      if (!raw) throw new NotFoundException('Credit invoice not found.');

      const [row] = await this.enrich([raw]);
      const [receipts, adjustments, journalLines] = await Promise.all([
        this.repo.findReceipts(invoiceId),
        this.repo.findAdjustments(invoiceId),
        row.journalEntryId ? this.repo.findJournalLines(row.journalEntryId) : Promise.resolve([]),
      ]);

      const timeline: TimelineEvent[] = [
        { step: 'CREATED', at: row.invoiceDate, by: row.createdBy, detail: `Invoice ${row.invoiceNo} created` },
      ];
      if (row.approvedDate || row.approvalStatus === 'APPROVED') {
        timeline.push({
          step: 'APPROVED', at: row.approvedDate, by: row.approvedBy,
          detail: `Approval status: ${row.approvalStatus}. Due ${row.dueDate} (${row.paymentTerms})`,
        });
      }
      if (row.obrInvoiceNo || row.obrStatus) {
        timeline.push({
          step: 'OBR', at: '', by: '',
          detail: `OBR ${row.obrStatus || '-'} ${row.obrInvoiceNo ? `(${row.obrInvoiceNo})` : ''}`.trim(),
        });
      }
      if (row.glPosted) {
        timeline.push({
          step: 'GL_POSTED', at: row.glPostedAt, by: '',
          detail: `Journal #${row.journalEntryId} posted to ledger`,
        });
      }
      for (const r of receipts) {
        timeline.push({
          step: 'RECEIPT', at: r.receiptDate.slice(0, 10), by: '',
          detail: `${row.currency} ${r2(r.allocatedAmount)} via ${r.mode} (${r.receiptNo}, ${r.status})`,
        });
      }
      for (const a of adjustments) {
        timeline.push({
          step: 'ADJUSTMENT', at: a.date.slice(0, 10), by: a.by,
          detail: `${row.currency} ${r2(a.amount)} adjusted from ${a.fromType}${a.remarks ? ` - ${a.remarks}` : ''}`,
        });
      }
      if (row.creditNoteAmount > 0) {
        timeline.push({
          step: 'CREDIT_NOTE', at: '', by: '',
          detail: `Credit notes of ${row.currency} ${r2(row.creditNoteAmount)} applied`,
        });
      }

      return { success: true, data: { invoice: row, timeline, receipts, adjustments, journalLines } };
    } catch (e) {
      this.fail('getInvoiceTrack', e, 'Failed to fetch invoice tracking');
    }
  }

  // ───────────────────────── CSV export ─────────────────────────────────────

  async exportCsv(q: CreditSalesReportQueryDto): Promise<string> {
    try {
      const ctx = await this.repo.buildCtx(q.asOfDate);
      const { rows } = await this.repo.findInvoices(q, ctx, { page: 1, limit: EXPORT_MAX_ROWS });
      const data = await this.enrich(rows);

      const head = [
        'Sr. No.', 'Invoice Date', 'Sales Invoice No.', 'Payment Mode', 'Customer Code', 'Customer Name', 'Customer Category',
        'Dept', 'Currency', 'Payment Terms', 'Due Date', 'Net Invoice', 'Discount', 'Tax', 'Total Amt.',
        'Previous Outstanding', 'Amount Collected', 'Credit Note Adjustment',
        'Outstanding Balance', 'Days Overdue', 'Aging Category', 'Credit Limit', 'Credit Limit Status',
        'OBR Status', 'Payment Status', 'Created By', 'Approved By',
      ];
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [head.map(esc).join(',')];
      data.forEach((r, i) =>
        lines.push(
          [
            i + 1, r.invoiceDate, r.invoiceNo, r.paymentMode, r.customerCode, r.customerName, r.customerCategory,
            r.department, r.currency, r.paymentTerms, r.dueDate, r.netAmount, r.discountAmount, r.taxAmount,
            r.totalAmount, r.previousOutstanding, r.collectedAmount, r.creditNoteAmount,
            r.outstandingAmount, r.daysOverdue, r.agingCategory, r.creditLimit, r.creditLimitStatus,
            r.obrStatus, r.paymentStatus, r.createdBy, r.approvedBy,
          ].map(esc).join(','),
        ),
      );
      return '\uFEFF' + lines.join('\r\n');
    } catch (e) {
      this.fail('exportCsv', e, 'Failed to export credit sales report');
    }
  }

  // ───────────────────────── filter options ─────────────────────────────────

  async getFilters() {
    try {
      const s = await this.repo.getFilterSources();
      const userIds = [
        ...s.creators.map((x: any) => Number(x.id)),
        ...s.approvers.map((x: any) => Number(x.id)),
      ];
      const [names, deptNames] = await Promise.all([
        fetchUserNames(this.usersDs, userIds),
        this.repo.getDepartmentNames(s.depts.map((d: any) => Number(d.id))),
      ]);
      const user = (id: any) => ({ id: Number(id), name: names.get(Number(id)) ?? `User #${id}` });
      const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

      return {
        success: true,
        data: {
          departments: s.depts
            .map((d: any) => ({ id: Number(d.id), name: deptNames.get(Number(d.id)) || `Department #${d.id}` }))
            .sort(byName),
          clients: s.clients.map((c: any) => ({ id: Number(c.id), name: String(c.name ?? '') })),
          customerCategories: s.categories.map((c: any) => c.v),
          approvalStatuses: s.approvals.map((a: any) => a.v),
          obrStatuses: s.obrs.map((o: any) => o.v),
          createdBy: s.creators.map((c: any) => user(c.id)).sort(byName),
          approvedBy: s.approvers.map((c: any) => user(c.id)).sort(byName),
          currency: LOCAL_CURRENCY,
        },
      };
    } catch (e) {
      this.fail('getFilters', e, 'Failed to fetch report filters');
    }
  }

  // ───────────────────────── internals ──────────────────────────────────────

  private async enrich(rows: CreditInvoiceRaw[]): Promise<CreditSalesReportRow[]> {
    if (!rows.length) return [];

    const toKey = (v: unknown) =>
      v != null && /^\d+$/.test(String(v).trim()) ? Number(String(v).trim()) : null;
    const isApproved = (r: CreditInvoiceRaw) => (r.approval_status ?? '').trim().toUpperCase() === 'APPROVED';

    const userKeys: number[] = [];
    for (const r of rows) {
      if (r.user_id != null) userKeys.push(r.user_id);
      if (isApproved(r)) {
        const k = toKey(r.pending_by);
        if (k != null) userKeys.push(k);
      }
    }

    const [names, depts, receiptModes] = await Promise.all([
      fetchUserNames(this.usersDs, userKeys),
      this.repo.getDepartmentNames(rows.map((r) => r.department_id)),
      this.repo.findReceiptModes(rows.map((r) => r.invoice_id)),
    ]);
    const nameOf = (k: number | null | undefined) =>
      k != null ? names.get(Number(k)) ?? `User #${k}` : '';

    return rows.map((r) => {
      const approved = isApproved(r);
      const pendingKey = toKey(r.pending_by);
      const approvedBy = approved
        ? pendingKey != null ? nameOf(pendingKey) : String(r.pending_by ?? '').trim()
        : '';

      const net = r2(r.net_amount);
      const discount = r2(r.discount_amount);
      const netInvoice = r2(net + discount);

      return {
        invoiceId: r.invoice_id,
        invoiceNo: r.invoice_no ?? `SI-${r.invoice_id}`,
        paymentMode: receiptModes.get(r.invoice_id) || r.payment_mode || '',
        invoiceDate: this.ymd(r.invoice_date),
        customerId: r.client_id,
        customerCode: r.client_id != null ? String(r.client_id).padStart(6, '0') : '',
        customerName: r.client_name ?? '',
        customerCategory: r.client_type ?? '',
        departmentId: r.department_id,
        department: (r.department_id != null && depts.get(r.department_id)) || '',
        currency: LOCAL_CURRENCY,
        paymentTerms: r.credit_days > 0 ? `Net ${r.credit_days} days` : 'Immediate',
        creditDays: r.credit_days,
        dueDate: this.ymd(r.due_date),

        grossAmount: netInvoice,
        discountAmount: discount,
        taxAmount: r2(r.tax_amount),
        netAmount: netInvoice,
        totalAmount: r2(r.total_amount),
        previousOutstanding: r2(r.previous_outstanding),
        collectedAmount: r2(r.collected_amount),
        creditNoteAmount: r2(r.credit_note_amount),
        outstandingAmount: r2(r.outstanding_amount),

        daysOverdue: r.days_overdue,
        agingCategory: r.aging_category,

        creditLimit: r2(r.credit_limit),
        customerOutstanding: r2(r.customer_outstanding),
        creditUtilisation: r.credit_limit > 0 ? Math.round((r.customer_outstanding / r.credit_limit) * 1000) / 10 : null,
        creditLimitStatus: r.limit_status,

        obrStatus: (r.obr_status ?? '').trim().toUpperCase(),
        obrInvoiceNo: r.obr_invoice_no ?? '',
        paymentStatus: r.payment_status,
        approvalStatus: (r.approval_status ?? '').trim().toUpperCase(),
        approvedDate: this.ymd(r.approve_date),
        approvedBy,
        createdBy: nameOf(r.user_id),

        glPosted: !!r.posted,
        glPostedAt: this.dateTime(r.posted_at),
        journalEntryId: r.journal_entry_id,
      };
    });
  }

  /** Local-date YYYY-MM-DD (avoids the UTC day-shift in IST). */
  private ymd(v: Date | string | null | undefined): string {
    if (!v) return '';
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) return typeof v === 'string' ? v.slice(0, 10) : '';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  private dateTime(v: Date | string | null | undefined): string {
    if (!v) return '';
    const d = v instanceof Date ? v : new Date(v);
    if (Number.isNaN(d.getTime())) return '';
    const p = (n: number) => String(n).padStart(2, '0');
    return `${this.ymd(d)} ${p(d.getHours())}:${p(d.getMinutes())}`;
  }

  private fail(ctx: string, e: unknown, msg: string): never {
    if (e instanceof HttpException) throw e;
    this.logger.error(`${ctx} failed: ${(e as Error).message}`, (e as Error).stack);
    throw new HttpException(msg, HttpStatus.INTERNAL_SERVER_ERROR);
  }
}
