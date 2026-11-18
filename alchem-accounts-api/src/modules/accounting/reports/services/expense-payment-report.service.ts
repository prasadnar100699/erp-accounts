// src/modules/accounting/reports/services/expense-payment-report.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import {
  EXPENSE_SOURCES,
  ExpensePaymentQuery,
  ExpensePaymentReportRepository,
} from '../repositories/expense-payment-report.repository';

const n = (v: unknown) => Number(v ?? 0) || 0;
const ph = (a: unknown[]) => a.map(() => '?').join(',');
const uniq = <T>(a: (T | null | undefined)[]) => [...new Set(a.filter((x): x is T => x != null))];

const ymd = (v: unknown): string | null => {
  if (!v) return null;
  if (v instanceof Date) {
    return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`;
  }
  return String(v).slice(0, 10);
};

const SOURCE_LABEL: Record<string, string> = {
  PURCHASE_EXPENSE: 'Purchase Expense',
  AGENT_PAYMENT: 'Agent Payment',
  EXONERATION: 'Exoneration',
  EMPLOYEE_EXPENSE: 'Employee Expense',
  PAYROLL: 'Payroll',
  SUPPLIER_PAYMENT: 'Supplier Payment',
};

@Injectable()
export class ExpensePaymentReportService {
  constructor(
    private readonly repo: ExpensePaymentReportRepository,
    @InjectDataSource('inventory') private readonly inventoryDs: DataSource,
    @InjectDataSource('users') private readonly usersDs: DataSource,
  ) {}

  // ── names ──────────────────────────────────────────────────────────────────
  private async userNames(keys: number[]) {
    const map = new Map<number, string>();
    if (!keys.length) return map;
    const rows = await this.usersDs.query(
      `SELECT user_key, first_name, middle_name, last_name, username FROM users WHERE user_key IN (${ph(keys)})`,
      keys,
    );
    for (const u of rows) {
      const name = [u.first_name, u.middle_name, u.last_name].filter(Boolean).join(' ').trim();
      map.set(Number(u.user_key), name || u.username || `User #${u.user_key}`);
    }
    return map;
  }

  private async lookup(sql: string, keys: number[]) {
    const map = new Map<number, string>();
    if (!keys.length) return map;
    const rows = await this.inventoryDs.query(sql.replace('?#', ph(keys)), keys);
    rows.forEach((r: any) => map.set(Number(r.k), r.name));
    return map;
  }

  private async enrich(rows: any[]) {
    const keysOf = (types: string[]) =>
      uniq(rows.filter((r) => types.includes(r.payee_type) && r.payee_key != null).map((r) => Number(r.payee_key)));

    const nonPayroll = rows.filter((r) => r.source !== 'PAYROLL');
    const debitIds = uniq(nonPayroll.map((r) => (r.expense_journal_id ?? r.journal_id) as number | null).map((x) => (x == null ? null : Number(x))));
    const creditIds = uniq(rows.map((r) => (r.journal_id == null ? null : Number(r.journal_id))));
    const userKeys = uniq([
      ...rows.map((r) => (r.created_by == null ? null : Number(r.created_by))),
      ...rows.map((r) => (Number.isFinite(Number(r.posted_by)) && r.posted_by != null ? Number(r.posted_by) : null)),
      ...keysOf(['Employee']),
    ]);

    const [vendors, suppliers, users, debit, credit] = await Promise.all([
      this.lookup('SELECT supporting_accounts_key AS k, name FROM supporting_accounts WHERE supporting_accounts_key IN (?#)', keysOf(['Vendor', 'Forwarding Agent'])),
      this.lookup('SELECT supplier_key AS k, supplier_name AS name FROM supplier_master WHERE supplier_key IN (?#)', keysOf(['Supplier'])),
      this.userNames(userKeys),
      this.repo.debitLedgers(debitIds),
      this.repo.creditLedgers(creditIds),
    ]);
    const debitMap = new Map<number, any>(debit.map((d: any) => [Number(d.journal_id), d]));
    const creditMap = new Map<number, string>(credit.map((c: any) => [Number(c.journal_id), c.accounts]));

    return rows.map((r) => {
      const key = r.payee_key != null ? Number(r.payee_key) : null;
      const payeeName =
        r.payee_name ??
        (key == null ? null
          : r.payee_type === 'Employee' ? users.get(key)
          : r.payee_type === 'Supplier' ? suppliers.get(key)
          : vendors.get(key)) ?? '—';

      const dj = debitMap.get(Number(r.expense_journal_id ?? r.journal_id));
      const amount = n(r.amount);
      const tax = n(r.tax_amount);
      const postedBy = r.posted_by == null ? null
        : Number.isFinite(Number(r.posted_by)) ? users.get(Number(r.posted_by)) ?? null : String(r.posted_by);

      return {
        source: r.source as string,
        sourceLabel: SOURCE_LABEL[r.source] ?? r.source,
        sourceId: Number(r.source_id),
        txnDate: ymd(r.txn_date),
        voucherNo: r.voucher_no ?? '',
        voucherType: r.voucher_type ?? '',
        expenseCategory: r.fixed_category ?? dj?.categories ?? '',
        expenseLedger: r.fixed_ledger ?? dj?.ledgers ?? '',
        payeeType: r.payee_type,
        payeeName,
        // TODO: department is not stored on any payment table - wire HRMS/cost-centre lookup here.
        department: '',
        currency: r.currency ?? 'BIF',
        originalAmount: n(r.orig_amount),
        grossAmount: amount,
        taxAmount: tax,
        netAmount: Math.round((amount - tax) * 100) / 100,
        paymentMode: r.mode_bucket,
        rawPaymentMode: r.payment_mode ?? '',
        cashOut: n(r.cash_out),
        bankOut: n(r.bank_out),
        otherOut: n(r.other_out),
        cashBankAccount:
          creditMap.get(Number(r.journal_id)) ?? (r.ledger_code ? `${r.ledger_code} - ${r.ledger_name}` : ''),
        approvalStatus: r.approval_status,
        paymentStatus: r.payment_status,
        createdBy: r.created_by_name ?? (r.created_by != null ? users.get(Number(r.created_by)) ?? '' : ''),
        approvedBy: postedBy ?? '',
        reference: r.reference_no ?? '',
        journalEntryId: r.journal_id != null ? Number(r.journal_id) : null,
      };
    });
  }

  // ── public API ─────────────────────────────────────────────────────────────
  private toQuery(q: any): ExpensePaymentQuery {
    const valid = (q.sources ?? '').split(',').map((s: string) => s.trim()).filter((s: string) => (EXPENSE_SOURCES as readonly string[]).includes(s));
    return { ...q, sources: valid, page: q.page ?? 1, limit: q.limit ?? 50 };
  }

  async getReport(raw: any) {
    const q = this.toQuery(raw);
    const [{ rows, total }, { s, bySource }] = await Promise.all([this.repo.findPage(q), this.repo.summary(q)]);
    return {
      success: true,
      data: await this.enrich(rows),
      pagination: { page: q.page, limit: q.limit, total },
      summary: {
        paymentCount: n(s.cnt),
        grossAmount: n(s.gross),
        taxAmount: n(s.tax),
        netAmount: n(s.net),
        cashOut: n(s.cash_out),
        bankOut: n(s.bank_out),
        otherOut: n(s.other_out),
        totalOut: n(s.cash_out) + n(s.bank_out) + n(s.other_out),
        paidCount: n(s.paid_cnt),
        paidAmount: n(s.paid_amt),
        pendingCount: n(s.pend_cnt),
        pendingAmount: n(s.pend_amt),
        unapprovedCount: n(s.unapproved_cnt),
        bySource: bySource.map((b: any) => ({
          source: b.source, label: SOURCE_LABEL[b.source] ?? b.source, count: n(b.cnt), amount: n(b.amount),
        })),
      },
    };
  }

  async getFilters() {
    const creators = await this.repo.distinctCreators();
    const names = await this.userNames(creators);
    return {
      success: true,
      data: {
        sources: EXPENSE_SOURCES.map((s) => ({ id: s, name: SOURCE_LABEL[s] })),
        payeeTypes: ['Vendor', 'Supplier', 'Forwarding Agent', 'Employee', 'Government / OBR'],
        createdBy: creators.map((id) => ({ id, name: names.get(id) ?? `User #${id}` }))
          .sort((a, b) => a.name.localeCompare(b.name)),
      },
    };
  }

  async track(source: string, id: number) {
    const raw = await this.repo.findOne(source, id);
    if (!raw) throw new NotFoundException('Payment not found');
    const [row] = await this.enrich([raw]);

    const timeline: Array<{ step: string; at: string | null; detail: string; by?: string }> = [];
    if (raw.expense_journal_id) {
      const h = await this.repo.journalHeader(Number(raw.expense_journal_id));
      timeline.push({ step: 'EXPENSE_BOOKED', at: ymd(h?.date), detail: `Expense booked on ${h?.voucher_number ?? ''}` });
    }
    timeline.push({
      step: 'PAYMENT_CREATED', at: ymd(raw.created_at),
      detail: `${row.sourceLabel} voucher ${row.voucherNo || '(not yet numbered)'} created`, by: row.createdBy || undefined,
    });
    if (raw.journal_id) {
      const h = await this.repo.journalHeader(Number(raw.journal_id));
      timeline.push({
        step: h?.is_posted ? 'GL_POSTED' : 'JOURNAL_DRAFT', at: ymd(h?.posted_at ?? h?.date),
        detail: `${h?.voucher_number ?? ''} - ${row.paymentMode} out ${row.grossAmount}`, by: row.approvedBy || undefined,
      });
    }

    const [bookingLines, paymentLines] = await Promise.all([
      raw.expense_journal_id ? this.repo.journalLines(Number(raw.expense_journal_id)) : [],
      raw.journal_id ? this.repo.journalLines(Number(raw.journal_id)) : [],
    ]);
    // payroll payment journals are batch vouchers; only show them when small
    return { success: true, data: { payment: row, timeline, bookingLines, paymentLines } };
  }
}