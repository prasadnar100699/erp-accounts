// src/modules/sales-reports/cash/services/cash-sales-report.service.ts
import { HttpException, HttpStatus, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { fetchUserNames } from '../../../../../common/utils/user-key.util';
import { CashSalesReportQueryDto } from '../dto/cash-sales-report.dto';
import {
  CashInvoiceRaw,
  CashSalesReportRow,
  CollectionStatus,
  JournalLineView,
  TimelineEvent,
} from '../interfaces/cash-sales-report.interface';
import { CashSalesReportRepository, LOCAL_CURRENCY } from '../repositories/cash-sales-report.repository';

const EXPORT_MAX_ROWS = 20000;
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

@Injectable()
export class CashSalesReportService {
  private readonly logger = new Logger(CashSalesReportService.name);

  constructor(
    private readonly repo: CashSalesReportRepository,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  // ───────────────────────── list + summary ─────────────────────────────────

  async getReport(q: CashSalesReportQueryDto) {
    try {
      const page = q.page ?? 1;
      const limit = q.limit ?? 50;
      const { cashBookIds, voucherIds } = await this.preFilters(q);

      const [{ rows, total }, summary] = await Promise.all([
        this.repo.findInvoices(q, cashBookIds, voucherIds, { page, limit }),
        this.repo.getSummary(q, cashBookIds, voucherIds),
      ]);

      const data = await this.enrich(rows);
      return {
        success: true,
        message: 'Cash sales report fetched successfully',
        data,
        summary,
        pagination: { page, limit, total, pages: limit > 0 ? Math.ceil(total / limit) : 0 },
      };
    } catch (e) {
      this.fail('getReport', e, 'Failed to fetch cash sales report');
    }
  }

  // ───────────────────────── detail / tracking ──────────────────────────────

  async getInvoiceTrack(invoiceId: number) {
    try {
      const raw = await this.repo.findInvoiceById(invoiceId);
      if (!raw) throw new NotFoundException('Cash invoice not found.');

      const [row] = await this.enrich([raw]);
      const journalLines: JournalLineView[] = row.journalEntryId
        ? (await this.repo.findJournalLines(row.journalEntryId)).map((l: any) => ({
            accountCode: l.accountCode,
            accountName: l.accountName,
            debit: Number(l.debit ?? 0),
            credit: Number(l.credit ?? 0),
          }))
        : [];

      const timeline: TimelineEvent[] = [
        { step: 'CREATED', at: row.invoiceDate, by: row.createdBy, detail: `Invoice ${row.invoiceNo} created` },
      ];
      if (row.approvedDate || row.approvalStatus === 'APPROVED') {
        timeline.push({
          step: 'APPROVED', at: row.approvedDate, by: row.approvedBy,
          detail: `Approval status: ${row.approvalStatus}`,
        });
      }
      if (row.obrInvoiceNo || row.obrStatus) {
        timeline.push({
          step: 'OBR', at: row.obrDate, by: '',
          detail: `OBR ${row.obrStatus || '-'} ${row.obrInvoiceNo ? `(${row.obrInvoiceNo})` : ''}`.trim(),
        });
      }
      if (row.collectionStatus === 'RECEIVED') {
        timeline.push({
          step: 'CASH_RECEIVED', at: row.receiptDate, by: row.receivedByCashier,
          detail: `${row.currency} ${row.receivedAmount} received from ${row.receivedFrom || '-'} into ${row.cashAccount || '-'} (${row.receiptVoucherNo})`,
        });
      }
      if (row.glPosted) {
        timeline.push({
          step: 'GL_POSTED', at: row.glPostedAt, by: '',
          detail: `Journal #${row.journalEntryId} posted to ledger`,
        });
      }

      return { success: true, data: { invoice: row, timeline, journalLines } };
    } catch (e) {
      this.fail('getInvoiceTrack', e, 'Failed to fetch invoice tracking');
    }
  }

  // ───────────────────────── CSV export ─────────────────────────────────────

  async exportCsv(q: CashSalesReportQueryDto): Promise<string> {
    try {
      const { cashBookIds, voucherIds } = await this.preFilters(q);
      const { rows } = await this.repo.findInvoices(q, cashBookIds, voucherIds, {
        page: 1,
        limit: EXPORT_MAX_ROWS,
      });
      const data = await this.enrich(rows);

      const head = [
        'Sr. No.', 'Invoice Date', 'Invoice Number', 'Customer Code', 'Customer Name', 'Customer Type',
        'Department', 'Currency', 'Net Invoice', 'Discount', 'Tax', 'Total Amt.',
        'Amount Received', 'Outstanding', 'Variance', 'Approval Status', 'Collection Status',
        'Receipt Voucher No', 'Receipt Date', 'Received From', 'Received By (Cashier)', 'Cash Account',
        'Days To Collect', 'GL Posted', 'Journal Entry', 'OBR Status', 'OBR Invoice No',
        'Created By', 'Approved By', 'Approved Date',
      ];
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [head.map(esc).join(',')];
      data.forEach((r, i) =>
        lines.push(
          [
            i + 1, r.invoiceDate, r.invoiceNo, r.customerCode, r.customerName, r.customerType,
            r.department, r.currency, r.netInvoiceAmount, r.discountAmount, r.taxAmount,
            r.invoiceTotal, r.receivedAmount, r.outstandingAmount, r.variance, r.approvalStatus,
            r.collectionStatus, r.receiptVoucherNo, r.receiptDate, r.receivedFrom, r.receivedByCashier,
            r.cashAccount, r.daysToCollect ?? '', r.glPosted ? 'Yes' : 'No', r.journalEntryId ?? '',
            r.obrStatus, r.obrInvoiceNo, r.createdBy, r.approvedBy, r.approvedDate,
          ].map(esc).join(','),
        ),
      );
      return '\uFEFF' + lines.join('\r\n');
    } catch (e) {
      this.fail('exportCsv', e, 'Failed to export cash sales report');
    }
  }

  // ───────────────────────── filter options ─────────────────────────────────

  async getFilters() {
    try {
      const s = await this.repo.getFilterSources();
      const userIds = [
        ...s.creators.map((x: any) => Number(x.id)),
        ...s.approvers.map((x: any) => Number(x.id)),
        ...s.cashiers.map((x: any) => Number(x.id)),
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
          cashAccounts: s.accts.map((a: any) => ({ id: Number(a.id), name: `${a.code} - ${a.name}` })),
          currencies: [...new Set([LOCAL_CURRENCY, ...s.currencies.map((c: any) => c.v).filter(Boolean)])],
          approvalStatuses: s.approvals.map((a: any) => a.v),
          obrStatuses: s.obrs.map((o: any) => o.v),
          collectionStatuses: [
            { value: 'RECEIVED', label: 'Received' },
            { value: 'PENDING_RECEIPT', label: 'Pending Receipt' },
          ],
          createdBy: s.creators.map((c: any) => user(c.id)).sort(byName),
          approvedBy: s.approvers.map((c: any) => user(c.id)).sort(byName),
          receivedBy: s.cashiers.map((c: any) => user(c.id)).sort(byName),
        },
      };
    } catch (e) {
      this.fail('getFilters', e, 'Failed to fetch report filters');
    }
  }

  // ───────────────────────── internals ──────────────────────────────────────

  private async preFilters(q: CashSalesReportQueryDto) {
    const search = q.search?.trim();
    const [cashBookIds, voucherIds] = await Promise.all([
      this.repo.resolveCashBookIds(q),
      search ? this.repo.findInvoiceIdsByVoucher(search) : Promise.resolve([] as number[]),
    ]);
    return { cashBookIds, voucherIds };
  }

  /** Merge Sales rows with cash book, ledger and user/department names. */
  private async enrich(rows: CashInvoiceRaw[]): Promise<CashSalesReportRow[]> {
    if (!rows.length) return [];

    const cashBook = await this.repo.findCashBook(rows.map((r) => r.invoice_id));
    const journalIds = [
      ...new Set(
        rows
          .map((r) => cashBook.get(r.invoice_id)?.journal_entry_id ?? r.journal_entry_id)
          .filter((x): x is number => x != null)
          .map(Number),
      ),
    ];

    const toKey = (v: unknown) => (v != null && /^\d+$/.test(String(v).trim()) ? Number(String(v).trim()) : null);
    const userKeys: (number | null)[] = [];
    for (const r of rows) {
      userKeys.push(r.user_id, cashBook.get(r.invoice_id)?.paid_by ?? null);
      if (this.isApproved(r)) userKeys.push(toKey(r.pending_by));
    }

    const [cashAccounts, names, depts] = await Promise.all([
      this.repo.findCashAccounts(journalIds),
      fetchUserNames(this.usersDs, userKeys.filter((k): k is number => k != null)),
      this.repo.getDepartmentNames(rows.map((r) => r.department_id)),
    ]);
    const nameOf = (k: number | null | undefined) =>
      k != null ? names.get(Number(k)) ?? `User #${k}` : '';

    return rows.map((r) => {
      const ct = cashBook.get(r.invoice_id);
      const received = !!r.posted;
      const approved = this.isApproved(r);
      const invoiceTotal = r2(r.total_amount);
      const netInvoiceAmount = r2(r.net_amount + r.discount_amount);
      const receivedAmount = received ? r2(ct ? ct.amount : invoiceTotal) : 0;
      const jid = ct?.journal_entry_id ?? r.journal_entry_id;

      const status: CollectionStatus = received ? 'RECEIVED' : approved ? 'PENDING_RECEIPT' : 'NOT_APPROVED';

      const pendingKey = toKey(r.pending_by);
      const approvedBy = approved
        ? pendingKey != null ? nameOf(pendingKey) : String(r.pending_by ?? '').trim()
        : '';

      const invDay = this.ymd(r.invoice_date);
      const recDay = ct ? this.ymd(ct.payment_date) : '';
      const days =
        received && invDay && recDay
          ? Math.round((Date.parse(recDay) - Date.parse(invDay)) / 86_400_000)
          : null;

      return {
        invoiceId: r.invoice_id,
        invoiceNo: r.invoice_no ?? `SI-${r.invoice_id}`,
        invoiceDate: invDay,
        departmentId: r.department_id,
        department: (r.department_id != null && depts.get(r.department_id)) || '',
        customerId: r.client_id,
        customerCode: r.client_id != null ? String(r.client_id).padStart(6, '0') : '',
        customerName: r.client_name ?? '',
        customerType: r.client_type ?? '',
        currency: (ct?.currency_code || LOCAL_CURRENCY).toUpperCase(),

        netInvoiceAmount,
        grossAmount: netInvoiceAmount,
        discountAmount: r2(r.discount_amount),
        netSales: r2(r.net_amount),
        taxAmount: r2(r.tax_amount),
        invoiceTotal,
        receivedAmount,
        outstandingAmount: approved && !received ? invoiceTotal : 0,
        variance: received ? r2(receivedAmount - invoiceTotal) : 0,

        approvalStatus: (r.approval_status ?? '').trim().toUpperCase(),
        approvedDate: this.ymd(r.approve_date),
        approvedBy,
        createdBy: nameOf(r.user_id),

        collectionStatus: status,
        receiptVoucherNo: ct?.voucher_number ?? '',
        receiptDate: ct ? this.dateTime(ct.payment_date) : '',
        receivedFrom: ct?.receiver_name ?? '',
        receivedByCashier: nameOf(ct?.paid_by),
        cashAccount: (jid != null && cashAccounts.get(Number(jid))) || '',
        daysToCollect: days,

        glPosted: received,
        glPostedAt: this.dateTime(r.posted_at),
        journalEntryId: jid != null ? Number(jid) : null,

        obrStatus: (r.obr_status ?? '').trim().toUpperCase(),
        obrInvoiceNo: r.obr_invoice_no ?? '',
        obrDate: this.ymd(r.obr_date),
        narration: ct?.narration ?? '',
      };
    });
  }

  private isApproved(r: CashInvoiceRaw) {
    return (r.approval_status ?? '').trim().toUpperCase() === 'APPROVED';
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
