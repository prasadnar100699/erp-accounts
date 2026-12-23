// src/modules/accounting/reports/repositories/expense-payment-report.repository.ts
import { Injectable, Logger } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

export const EXPENSE_SOURCES = [
  'PURCHASE_EXPENSE',
  'AGENT_PAYMENT',
  'EXONERATION',
  'EMPLOYEE_EXPENSE',
  'PAYROLL',
  'SUPPLIER_PAYMENT',
] as const;
export type ExpenseSource = (typeof EXPENSE_SOURCES)[number];

export interface ExpensePaymentQuery {
  fromDate?: string;
  toDate?: string;
  sources?: string[];
  payeeType?: string;
  paymentMode?: string;
  paymentStatus?: string;
  approvalStatus?: string;
  createdBy?: number;
  minAmount?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
  page: number;
  limit: number;
}

// ── SQL fragments ────────────────────────────────────────────────────────────
const BANK_MODES = `'BANK','BANK_TRANSFER','CHEQUE','CHECK','ONLINE'`;
const bucket = (m: string) =>
  `(CASE WHEN UPPER(TRIM(IFNULL(${m},''))) = 'CASH' THEN 'CASH'
         WHEN UPPER(TRIM(IFNULL(${m},''))) IN (${BANK_MODES}) THEN 'BANK'
         ELSE 'OTHER' END)`;

const B = bucket('u.payment_mode');
/** Money has really left when posted/paid, or when handed over in cash (and not rejected). */
const OUT = `(UPPER(IFNULL(u.status_raw,'')) NOT LIKE 'REJECT%'
              AND (u.is_posted = 1 OR UPPER(IFNULL(u.status_raw,'')) = 'PAID' OR ${B} = 'CASH'))`;

type Col = {
  source: string; id: string; created: string; voucher: string; journal: string; expJournal: string;
  ledger: string; payeeType: string; payeeKey: string; payeeName: string; cur: string; orig: string;
  amt: string; mode: string; status: string; posted: string; by: string; byName: string; ref: string;
  cat: string; led: string;
};

const N = 'NULL';
const text = (expr: string) => `CONVERT(${expr} USING utf8mb4) COLLATE utf8mb4_unicode_ci`;

/** Every source MUST go through this helper so the UNION column order is identical. */
const sel = (c: Col) => `SELECT
  ${text(c.source)} AS source, ${c.id} AS source_id, ${c.created} AS created_at, ${text(c.voucher)} AS voucher_number,
  ${c.journal} AS journal_id, ${c.expJournal} AS expense_journal_id, ${c.ledger} AS ledger_account_id,
  ${text(c.payeeType)} AS payee_type, ${text(c.payeeKey)} AS payee_key, ${text(c.payeeName)} AS payee_name,
  ${text(c.cur)} AS currency, ${c.orig} AS orig_amount, ${c.amt} AS amount, ${text(c.mode)} AS payment_mode,
  ${text(c.status)} AS status_raw, ${c.posted} AS is_posted, ${c.by} AS created_by, ${text(c.byName)} AS created_by_name,
  ${text(c.ref)} AS reference_no, ${text(c.cat)} AS fixed_category, ${text(c.led)} AS fixed_ledger`;

// ── schema-aware source builder ──────────────────────────────────────────────
type Schema = Map<string, Set<string>>;

const TABLES = [
  'purchase_expense_payments', 'purchase_expense_accounting',
  'agent_payments',
  'exoneration_payments', 'exoneration_accounting',
  'employee_expense_payments', 'employee_expense_accounting',
  'payroll_transactions',
  'ap_payments',
];

function buildSources(schema: Schema): { code: ExpenseSource; sql: string }[] {
  const has = (t: string, c: string) => !!schema.get(t)?.has(c);
  const core = (t: string, cols: string[]) => cols.every((c) => has(t, c));
  /** `alias.col` when the column exists, otherwise the fallback. */
  const pc = (t: string, a: string, c: string, fb = N) => (has(t, c) ? `${a}.${c}` : fb);

  const out: { code: ExpenseSource; sql: string }[] = [];

  /** Shared builder for the four "payment voucher" tables. */
  const payTable = (o: {
    code: ExpenseSource; table: string; payeeType: string; payeeKey?: string; payeeName?: string;
    ref: (c: (col: string, fb?: string) => string) => string; cat?: string;
    acc?: { table: string; on: string; needs: string[]; needsOnPayment: string[] };
  }) => {
    const t = o.table;
    if (!core(t, ['id', 'amount', 'payment_mode'])) return;
    const c = (col: string, fb = N) => pc(t, 'p', col, fb);
    const accOk = !!o.acc && core(o.acc.table, o.acc.needs) && core(t, o.acc.needsOnPayment);

    const sql = `${sel({
      source: `'${o.code}'`, id: 'p.id', created: c('created_at'), voucher: c('voucher_number'),
      journal: c('journal_entry_id'), expJournal: accOk ? 'acc.expense_journal_entry_id' : N,
      ledger: c('ledger_account_id'), payeeType: `'${o.payeeType}'`,
      payeeKey: o.payeeKey ? c(o.payeeKey) : N, payeeName: o.payeeName ?? N,
      cur: c('currency_code', `'BIF'`), orig: 'p.amount',
      amt: has(t, 'local_amount') ? 'COALESCE(p.local_amount, p.amount)' : 'p.amount',
      mode: 'p.payment_mode', status: c('payment_status'),
      posted: has(t, 'is_posted') ? 'IFNULL(p.is_posted,0)' : '0',
      by: c('created_by'), byName: N, ref: o.ref(c), cat: o.cat ?? N, led: N,
    })}
   FROM ${t} p${accOk ? `\n   LEFT JOIN ${o.acc!.table} acc ON ${o.acc!.on}` : ''}`;
    out.push({ code: o.code, sql });
  };

  payTable({
    code: 'PURCHASE_EXPENSE', table: 'purchase_expense_payments', payeeType: 'Vendor',
    payeeKey: 'supporting_accounts_key', ref: (c) => c('invoice_number'),
    acc: {
      table: 'purchase_expense_accounting', on: 'acc.expense_id = p.expense_id',
      needs: ['expense_id', 'expense_journal_entry_id'], needsOnPayment: ['expense_id'],
    },
  });

  payTable({
    code: 'AGENT_PAYMENT', table: 'agent_payments', payeeType: 'Forwarding Agent',
    payeeKey: 'agent_key', ref: (c) => c('invoice_number'),
  });

  payTable({
    code: 'EXONERATION', table: 'exoneration_payments', payeeType: 'Government / OBR',
    payeeName: `'OBR - Exoneration'`, cat: `'Customs & Exoneration'`, ref: (c) => c('invoice_number'),
    acc: {
      table: 'exoneration_accounting', on: 'acc.exoneration_id = p.exoneration_id',
      needs: ['exoneration_id', 'expense_journal_entry_id'], needsOnPayment: ['exoneration_id'],
    },
  });

  payTable({
    code: 'EMPLOYEE_EXPENSE', table: 'employee_expense_payments', payeeType: 'Employee',
    payeeKey: 'employee_id',
    ref: (c) =>
      has('employee_expense_payments', 'expense_kind') && has('employee_expense_payments', 'record_id')
        ? `COALESCE(${c('reference_no')}, CONCAT(p.expense_kind,'-',p.record_id))`
        : c('reference_no'),
    acc: {
      table: 'employee_expense_accounting',
      on: 'acc.expense_kind = p.expense_kind AND acc.record_id = p.record_id',
      needs: ['expense_kind', 'record_id', 'expense_journal_entry_id'],
      needsOnPayment: ['expense_kind', 'record_id'],
    },
  });

  // Payroll: one row per paid leg
  const pt = 'payroll_transactions';
  const payrollRef = core(pt, ['employee_code', 'salary_month', 'salary_year'])
    ? `CONCAT('SAL-',t.employee_code,'-',t.salary_month,'-',t.salary_year)` : N;
  const payrollLeg = (leg: 'bank' | 'cash') => {
    if (!core(pt, ['id', `${leg}_journal_entry_id`, `${leg}_amount`])) return;
    out.push({
      code: 'PAYROLL',
      sql: `${sel({
        source: `'PAYROLL'`, id: 't.id', created: pc(pt, 't', `${leg}_paid_at`),
        voucher: pc(pt, 't', `${leg}_voucher_no`), journal: `t.${leg}_journal_entry_id`, expJournal: N, ledger: N,
        payeeType: `'Employee'`, payeeKey: pc(pt, 't', 'employee_id'), payeeName: pc(pt, 't', 'employee_name'),
        cur: has(pt, 'currency') ? `IFNULL(t.currency,'BIF')` : `'BIF'`,
        orig: `t.${leg}_amount`, amt: `t.${leg}_amount`, mode: `'${leg.toUpperCase()}'`,
        status: `'PAID'`, posted: '1', by: N, byName: pc(pt, 't', `${leg}_paid_by`),
        ref: payrollRef, cat: `'Payroll'`, led: `'Salary Payable'`,
      })}
   FROM ${pt} t
   WHERE t.${leg}_journal_entry_id IS NOT NULL AND IFNULL(t.${leg}_amount,0) > 0`,
    });
  };
  payrollLeg('bank');
  payrollLeg('cash');

  // Supplier (AP) payments - journal found via reference_number = receipt_no
  const at = 'ap_payments';
  if (core(at, ['id', 'amount_need_to_pay', 'payment_mode', 'receipt_no'])) {
    const c = (col: string, fb = N) => pc(at, 'p', col, fb);
    out.push({
      code: 'SUPPLIER_PAYMENT',
      sql: `${sel({
        source: `'SUPPLIER_PAYMENT'`, id: 'p.id', created: c('created_at'), voucher: 'p.receipt_no',
        journal: `(SELECT MAX(j.id) FROM journal_entries j WHERE j.reference_number = p.receipt_no AND j.is_posted = 1)`,
        expJournal: N, ledger: c('ledger_account_id'), payeeType: `'Supplier'`, payeeKey: c('supplier_key'),
        payeeName: N, cur: has(at, 'currency') ? `IFNULL(p.currency,'BIF')` : `'BIF'`,
        orig: 'p.amount_need_to_pay',
        amt: has(at, 'local_amount') ? 'COALESCE(p.local_amount, p.amount_need_to_pay)' : 'p.amount_need_to_pay',
        mode: 'p.payment_mode', status: c('payment_status'),
        posted: has(at, 'payment_status') ? `CASE WHEN UPPER(IFNULL(p.payment_status,'')) = 'PAID' THEN 1 ELSE 0 END` : '0',
        by: c('created_by'), byName: N, ref: c('invoice_number'), cat: N, led: N,
      })}
   FROM ${at} p${has(at, 'is_deleted') ? '\n   WHERE IFNULL(p.is_deleted,0) = 0' : ''}`,
    });
  }

  return out;
}

/** Adds voucher/journal info, mode bucket, status, tax and outflow columns. */
const baseSql = (sourcesSql: string) => `
SELECT
  u.*,
  COALESCE(u.voucher_number, je.voucher_number)                         AS voucher_no,
  COALESCE(je.voucher_type,
           CASE WHEN ${B} = 'CASH' THEN 'CASH_PAYMENT' ELSE 'BANK_PAYMENT' END) AS voucher_type,
  je.posted_by                                                          AS posted_by,
  COALESCE(DATE(je.\`date\`), DATE(u.created_at))                        AS txn_date,
  ${B}                                                                  AS mode_bucket,
  CASE
    WHEN UPPER(IFNULL(u.status_raw,'')) = 'PARTIAL'        THEN 'PARTIAL'
    WHEN UPPER(IFNULL(u.status_raw,'')) LIKE 'REJECT%'     THEN 'REJECTED'
    WHEN u.is_posted = 1 OR UPPER(IFNULL(u.status_raw,'')) = 'PAID' THEN 'PAID'
    WHEN ${B} = 'CASH'                                     THEN 'CASH_PAID'
    ELSE 'PENDING' END                                                  AS payment_status,
  CASE WHEN je.id IS NULL THEN 'NOT_POSTED'
       WHEN je.is_posted = 1 THEN 'APPROVED' ELSE 'PENDING' END         AS approval_status,
  CASE WHEN u.source = 'PAYROLL' THEN 0 ELSE IFNULL((
    SELECT SUM(jl.debit) FROM journal_lines jl
    JOIN chart_of_accounts c ON c.id = jl.account_id
    WHERE jl.journal_id = COALESCE(u.expense_journal_id, u.journal_id)
      AND jl.debit > 0 AND LOWER(c.name) REGEXP 'tax|vat|tva'), 0) END  AS tax_amount,
  CASE WHEN ${OUT} AND ${B} = 'CASH'  THEN u.amount ELSE 0 END           AS cash_out,
  CASE WHEN ${OUT} AND ${B} = 'BANK'  THEN u.amount ELSE 0 END           AS bank_out,
  CASE WHEN ${OUT} AND ${B} = 'OTHER' THEN u.amount ELSE 0 END           AS other_out,
  lc.code AS ledger_code, lc.name AS ledger_name
FROM (${sourcesSql}) u
LEFT JOIN journal_entries   je ON je.id = u.journal_id
LEFT JOIN chart_of_accounts lc ON lc.id = u.ledger_account_id`;

const SORTS: Record<string, string> = { DATE: 'r.txn_date', AMOUNT: 'r.amount', VOUCHER: 'r.voucher_no' };

@Injectable()
export class ExpensePaymentReportRepository {
  private readonly logger = new Logger(ExpensePaymentReportRepository.name);
  private cache: { at: number; sources: string; base: string; codes: string[] } | null = null;

  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  /** Reads the live schema (cached 60s) and builds SQL from the sources that really exist. */
  private async sql() {
    if (this.cache && Date.now() - this.cache.at < 60_000) return this.cache;

    const rows: Array<{ TABLE_NAME: string; COLUMN_NAME: string }> = await this.ds.query(
      `SELECT TABLE_NAME, COLUMN_NAME FROM information_schema.COLUMNS
       WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN (${TABLES.map(() => '?').join(',')})`,
      TABLES,
    );
    const schema: Schema = new Map();
    for (const r of rows) {
      const t = String(r.TABLE_NAME).toLowerCase();
      if (!schema.has(t)) schema.set(t, new Set());
      schema.get(t)!.add(String(r.COLUMN_NAME).toLowerCase());
    }

    const built = buildSources(schema);
    const skipped = EXPENSE_SOURCES.filter((s) => !built.some((b) => b.code === s));
    if (skipped.length) this.logger.warn(`Expense report: skipping unavailable sources: ${skipped.join(', ')}`);

    const sources = built.map((b) => b.sql).join('\nUNION ALL\n');
    this.cache = {
      at: Date.now(),
      sources,
      base: sources ? baseSql(sources) : '',
      codes: [...new Set(built.map((b) => b.code as string))],
    };
    return this.cache;
  }

  async availableSources(): Promise<string[]> {
    return (await this.sql()).codes;
  }

  private where(q: Partial<ExpensePaymentQuery>) {
    const w: string[] = [];
    const p: any[] = [];
    if (q.fromDate) { w.push('r.txn_date >= ?'); p.push(q.fromDate); }
    if (q.toDate) { w.push('r.txn_date <= ?'); p.push(q.toDate); }
    if (q.sources?.length) { w.push(`r.source IN (${q.sources.map(() => '?').join(',')})`); p.push(...q.sources); }
    if (q.payeeType) { w.push('r.payee_type = ?'); p.push(q.payeeType); }
    if (q.paymentMode) { w.push('r.mode_bucket = ?'); p.push(q.paymentMode); }
    if (q.paymentStatus) { w.push('r.payment_status = ?'); p.push(q.paymentStatus); }
    if (q.approvalStatus) { w.push('r.approval_status = ?'); p.push(q.approvalStatus); }
    if (q.createdBy) { w.push('r.created_by = ?'); p.push(q.createdBy); }
    if (q.minAmount) { w.push('r.amount >= ?'); p.push(q.minAmount); }
    if (q.search?.trim()) {
      w.push('(r.voucher_no LIKE ? OR r.reference_no LIKE ? OR r.payee_name LIKE ?)');
      const s = `%${q.search.trim()}%`;
      p.push(s, s, s);
    }
    return { sql: w.length ? `WHERE ${w.join(' AND ')}` : '', params: p };
  }

  async findPage(q: ExpensePaymentQuery) {
    const { base } = await this.sql();
    if (!base) return { rows: [], total: 0 };
    const { sql, params } = this.where(q);
    const order = `${SORTS[q.sortBy ?? 'DATE'] ?? SORTS.DATE} ${q.sortOrder === 'asc' ? 'ASC' : 'DESC'}, r.source_id DESC`;
    const rows = await this.ds.query(
      `SELECT r.* FROM (${base}) r ${sql} ORDER BY ${order} LIMIT ? OFFSET ?`,
      [...params, q.limit, (q.page - 1) * q.limit],
    );
    const [{ total }] = await this.ds.query(`SELECT COUNT(*) AS total FROM (${base}) r ${sql}`, params);
    return { rows, total: Number(total) };
  }

  async summary(q: ExpensePaymentQuery) {
    const { base } = await this.sql();
    if (!base) return { s: {} as any, bySource: [] as any[] };
    const { sql, params } = this.where(q);
    const [s] = await this.ds.query(
      `SELECT COUNT(*) AS cnt,
              COALESCE(SUM(r.amount),0) AS gross,
              COALESCE(SUM(r.tax_amount),0) AS tax,
              COALESCE(SUM(r.amount - r.tax_amount),0) AS net,
              COALESCE(SUM(r.cash_out),0) AS cash_out,
              COALESCE(SUM(r.bank_out),0) AS bank_out,
              COALESCE(SUM(r.other_out),0) AS other_out,
              COALESCE(SUM(r.payment_status = 'PAID'),0) AS paid_cnt,
              COALESCE(SUM(CASE WHEN r.payment_status = 'PAID' THEN r.amount END),0) AS paid_amt,
              COALESCE(SUM(r.payment_status IN ('PENDING','CASH_PAID','PARTIAL')),0) AS pend_cnt,
              COALESCE(SUM(CASE WHEN r.payment_status IN ('PENDING','CASH_PAID','PARTIAL') THEN r.amount END),0) AS pend_amt,
              COALESCE(SUM(r.approval_status <> 'APPROVED'),0) AS unapproved_cnt
       FROM (${base}) r ${sql}`,
      params,
    );
    const bySource = await this.ds.query(
      `SELECT r.source, COUNT(*) AS cnt, COALESCE(SUM(r.amount),0) AS amount
       FROM (${base}) r ${sql} GROUP BY r.source`,
      params,
    );
    return { s, bySource };
  }

  async findOne(source: string, id: number) {
    const { base } = await this.sql();
    if (!base) return null;
    const rows = await this.ds.query(
      `SELECT r.* FROM (${base}) r WHERE r.source = ? AND r.source_id = ? LIMIT 1`,
      [source, id],
    );
    return rows[0] ?? null;
  }

  async distinctCreators(): Promise<number[]> {
    const { sources } = await this.sql();
    if (!sources) return [];
    const rows = await this.ds.query(
      `SELECT DISTINCT x.created_by FROM (${sources}) x WHERE x.created_by IS NOT NULL`,
    );
    return rows.map((r: any) => Number(r.created_by));
  }

  // ── enrichment lookups ────────────────────────────────────────────────────
  /** Debit-side ledgers + their parent group (= expense category) per journal. */
  debitLedgers(journalIds: number[]) {
    if (!journalIds.length) return Promise.resolve([] as any[]);
    return this.ds.query(
      `SELECT jl.journal_id,
              GROUP_CONCAT(DISTINCT c.name ORDER BY c.name SEPARATOR ', ') AS ledgers,
              GROUP_CONCAT(DISTINCT pc.name ORDER BY pc.name SEPARATOR ', ') AS categories
       FROM journal_lines jl
       JOIN chart_of_accounts c ON c.id = jl.account_id
       LEFT JOIN chart_of_accounts pc ON pc.id = c.parent_id
       WHERE jl.journal_id IN (${journalIds.map(() => '?').join(',')}) AND jl.debit > 0
       GROUP BY jl.journal_id`,
      journalIds,
    );
  }

  /** Credit-side ledgers of a payment journal = the cash / bank account. */
  creditLedgers(journalIds: number[]) {
    if (!journalIds.length) return Promise.resolve([] as any[]);
    return this.ds.query(
      `SELECT jl.journal_id,
              GROUP_CONCAT(DISTINCT CONCAT(c.code,' - ',c.name) SEPARATOR ', ') AS accounts
       FROM journal_lines jl JOIN chart_of_accounts c ON c.id = jl.account_id
       WHERE jl.journal_id IN (${journalIds.map(() => '?').join(',')}) AND jl.credit > 0
       GROUP BY jl.journal_id`,
      journalIds,
    );
  }

  journalLines(journalId: number) {
    return this.ds.query(
      `SELECT c.code AS accountCode, c.name AS accountName, jl.debit, jl.credit
       FROM journal_lines jl JOIN chart_of_accounts c ON c.id = jl.account_id
       WHERE jl.journal_id = ? ORDER BY jl.id`,
      [journalId],
    );
  }

  journalHeader(journalId: number) {
    return this.ds
      .query(`SELECT voucher_number, \`date\`, is_posted, posted_at, posted_by FROM journal_entries WHERE id = ? LIMIT 1`, [journalId])
      .then((r: any[]) => r[0] ?? null);
  }
}