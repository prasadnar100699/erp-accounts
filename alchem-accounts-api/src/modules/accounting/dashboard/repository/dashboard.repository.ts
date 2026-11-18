// src/modules/accounting/dashboard/dashboard.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

/** Same definition as ReportsRepository: opening-balance journals are never "activity". */
const OPENING_TYPES = ['OPENING_BALANCE', 'OPENING', 'PARTY_OPENING_IMPORT'];
const NOT_OPENING = `COALESCE(gle.reference_type,'') NOT IN (${OPENING_TYPES.map((t) => `'${t}'`).join(',')})`;

const ph = (a: unknown[]) => a.map(() => '?').join(',');

@Injectable()
export class DashboardRepository {
  constructor(@InjectDataSource() private readonly ds: DataSource) {}

  async localCurrency(): Promise<string> {
    const rows = await this.ds.query(`SELECT default_currency FROM company_fiscal_settings ORDER BY id ASC LIMIT 1`);
    const code = rows?.[0]?.default_currency;
    return code && String(code).trim() ? String(code).trim().toUpperCase() : 'BIF';
  }

  // ── cash & bank ───────────────────────────────────────────────────────────
  /** Active ASSET posting ledgers whose name says cash/bank, plus explicitly mapped bank/payment-mode ledgers. */
  async cashAccounts(): Promise<Array<{ id: number; name: string }>> {
    const byName: Array<{ id: number; name: string }> = await this.ds.query(
      `SELECT id, name FROM chart_of_accounts
       WHERE is_group = 0 AND is_active = 1 AND UPPER(account_type) = 'ASSET'
         AND LOWER(name) REGEXP '(^|[^a-z])(cash|bank)([^a-z]|$)'`,
    );
    const mapped: number[] = [];
    for (const sql of [
      `SELECT ledger_account_id AS id FROM bank_ledger_mapping WHERE ledger_account_id IS NOT NULL`,
      `SELECT ledger_account_id AS id FROM payment_mode WHERE is_active = 1 AND ledger_account_id IS NOT NULL`,
    ]) {
      try { (await this.ds.query(sql)).forEach((r: any) => mapped.push(Number(r.id))); } catch { /* optional table */ }
    }
    const known = new Set(byName.map((a) => Number(a.id)));
    const extra = mapped.filter((id) => !known.has(id));
    const extraRows: Array<{ id: number; name: string }> = extra.length
      ? await this.ds.query(
          `SELECT id, name FROM chart_of_accounts WHERE id IN (${ph(extra)}) AND is_group = 0 AND is_active = 1`, extra)
      : [];
    return [...byName, ...extraRows].map((a) => ({ id: Number(a.id), name: a.name }));
  }

  /** Net (debit - credit) per month for the given ledgers, all history. */
  cashByMonth(ids: number[]) {
    if (!ids.length) return Promise.resolve([] as any[]);
    return this.ds.query(
      `SELECT DATE_FORMAT(gle.posting_date,'%Y-%m') AS ym, SUM(gle.debit - gle.credit) AS net
       FROM general_ledger_entries gle
       WHERE gle.account_id IN (${ph(ids)})
       GROUP BY ym ORDER BY ym`, ids);
  }

  cashByAccount(ids: number[]) {
    if (!ids.length) return Promise.resolve([] as any[]);
    return this.ds.query(
      `SELECT gle.account_id, SUM(gle.debit - gle.credit) AS bal
       FROM general_ledger_entries gle WHERE gle.account_id IN (${ph(ids)}) GROUP BY gle.account_id`, ids);
  }

  // ── profit & loss ─────────────────────────────────────────────────────────
  /** Monthly revenue (credit-debit on INCOME) and expenses (debit-credit on EXPENSE). */
  plByMonth(fromDate: string) {
    return this.ds.query(
      `SELECT DATE_FORMAT(gle.posting_date,'%Y-%m') AS ym, UPPER(coa.account_type) AS t,
              SUM(gle.credit - gle.debit) AS net
       FROM general_ledger_entries gle
       JOIN chart_of_accounts coa ON coa.id = gle.account_id
       WHERE UPPER(coa.account_type) IN ('INCOME','EXPENSE')
         AND gle.posting_date >= ? AND ${NOT_OPENING}
       GROUP BY ym, t`, [fromDate]);
  }

  async revenueVoucherCount(fromDate: string, toDate: string): Promise<number> {
    const [r] = await this.ds.query(
      `SELECT COUNT(DISTINCT gle.journal_entry_id) AS c
       FROM general_ledger_entries gle JOIN chart_of_accounts coa ON coa.id = gle.account_id
       WHERE UPPER(coa.account_type) = 'INCOME' AND gle.posting_date >= ? AND gle.posting_date < ?
         AND ${NOT_OPENING}`, [fromDate, toDate]);
    return Number(r?.c ?? 0);
  }

  // ── receivable / payable control balances ─────────────────────────────────
  /**
   * Per-ledger balance (debit - credit) now and at `prevDate`, for ledgers of one
   * account type whose name contains any keyword.
   */
  controlBalances(type: 'ASSET' | 'LIABILITY', keywords: string[], prevDate: string) {
    const like = keywords.map(() => 'LOWER(coa.name) LIKE ?').join(' OR ');
    return this.ds.query(
      `SELECT coa.id,
              COALESCE(SUM(gle.debit - gle.credit),0) AS bal,
              COALESCE(SUM(CASE WHEN gle.posting_date <= ? THEN gle.debit - gle.credit END),0) AS prev
       FROM chart_of_accounts coa
       LEFT JOIN general_ledger_entries gle ON gle.account_id = coa.id
       WHERE coa.is_group = 0 AND UPPER(coa.account_type) = ? AND (${like})
       GROUP BY coa.id`,
      [prevDate, type, ...keywords.map((k) => `%${k.toLowerCase()}%`)]);
  }

  // ── payables aging (invoice age, base currency) ───────────────────────────
  async payablesAging() {
    const [r] = await this.ds.query(
      `SELECT
         COUNT(*) AS open_cnt,
         COALESCE(SUM(x.amt),0) AS total,
         COALESCE(SUM(CASE WHEN x.age <= 30 THEN x.amt END),0) AS b0_30,
         COALESCE(SUM(CASE WHEN x.age BETWEEN 31 AND 60 THEN x.amt END),0) AS b31_60,
         COALESCE(SUM(CASE WHEN x.age BETWEEN 61 AND 90 THEN x.amt END),0) AS b61_90,
         COALESCE(SUM(CASE WHEN x.age > 90 THEN x.amt END),0) AS b90,
         COALESCE(SUM(x.age > 60),0) AS over60_cnt
       FROM (
         SELECT s.outstanding_amount *
                  COALESCE(NULLIF(s.invoice_fx_rate,0), NULLIF(s.exchange_rate,0), 1) AS amt,
                DATEDIFF(CURDATE(), s.invoice_date) AS age
         FROM ap_invoice_state s
         WHERE IFNULL(s.is_closed,'N') <> 'Y' AND s.outstanding_amount > 0
       ) x`);
    return r;
  }

  // ── attention items ───────────────────────────────────────────────────────
  async pendingSupplierPayments() {
    const [r] = await this.ds.query(
      `SELECT COUNT(*) AS cnt, COALESCE(SUM(COALESCE(p.local_amount, p.amount_need_to_pay)),0) AS amt
       FROM ap_payments p
       WHERE IFNULL(p.is_deleted,0) = 0
         AND p.payment_status IN ('PAYMENT_CREATED','BANK_SLIP_CREATED','BANK_SLIP_GENERATED','IN_PROCESS')`);
    return r;
  }

  async draftJournalCount(): Promise<number> {
    const [r] = await this.ds.query(`SELECT COUNT(*) AS c FROM journal_entries WHERE IFNULL(is_posted,0) = 0`);
    return Number(r?.c ?? 0);
  }

  async activeFiscalPeriod() {
    const rows = await this.ds.query(
      `SELECT fp.period_name AS name, DATE_FORMAT(fp.end_date,'%Y-%m-%d') AS end_date
       FROM company_fiscal_settings cfs JOIN fiscal_periods fp ON fp.id = cfs.current_fiscal_period_id LIMIT 1`);
    return rows[0] ?? null;
  }

  // ── recent activity ───────────────────────────────────────────────────────
  recentVouchers(limit = 8) {
    return this.ds.query(
      `SELECT je.id, je.voucher_number, je.voucher_type, je.description, je.\`date\` AS vdate, je.is_posted,
              (SELECT COALESCE(SUM(jl.debit),0) FROM journal_lines jl WHERE jl.journal_id = je.id) AS amount
       FROM journal_entries je
       ORDER BY je.\`date\` DESC, je.id DESC LIMIT ?`, [limit]);
  }
}