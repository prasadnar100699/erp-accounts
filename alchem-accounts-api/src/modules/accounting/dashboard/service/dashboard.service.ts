// src/modules/accounting/dashboard/service/dashboard.service.ts
import { Injectable, Logger } from '@nestjs/common';
import { DashboardRepository } from '../repository/dashboard.repository';
import { CompanyService } from '../../company/company.service';

const n = (v: unknown) => Number(v ?? 0) || 0;
const r2 = (v: number) => Math.round(v * 100) / 100;
const pct = (cur: number, prev: number): number | null =>
  prev === 0 ? null : Math.round(((cur - prev) / Math.abs(prev)) * 1000) / 10;

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const pad = (x: number) => String(x).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const toYmd = (v: unknown): string => (v instanceof Date ? ymd(v) : String(v ?? '').slice(0, 10));

const keywords = (env: string | undefined, fallback: string[]) =>
  (env ?? '').split(',').map((s) => s.trim()).filter(Boolean).length
    ? (env as string).split(',').map((s) => s.trim()).filter(Boolean)
    : fallback;

const AR_KEYWORDS = () => keywords(process.env.DASHBOARD_AR_KEYWORDS, ['receivable', 'debtor']);
const AP_KEYWORDS = () =>
  keywords(process.env.DASHBOARD_AP_KEYWORDS, ['creditor', 'accounts payable', 'trade payable', 'supplier']);

const prettyType = (t?: string) =>
  (t ?? 'Journal').toString().toLowerCase().replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());

function direction(type?: string): 'in' | 'out' | 'journal' {
  const t = (type ?? '').toUpperCase();
  if (t.includes('RECEIPT') || t.includes('SALES')) return 'in';
  if (t.includes('PAYMENT') || t.includes('PURCHASE')) return 'out';
  return 'journal';
}

@Injectable()
export class DashboardService {
  private readonly logger = new Logger(DashboardService.name);
  private cache: { at: number; data: any } | null = null;

  constructor(
    private readonly repo: DashboardRepository,
    private readonly companyService: CompanyService,
  ) {}

  /** Each section is isolated: a missing table degrades one card, never the whole page. */
  private async safe<T>(name: string, warnings: string[], fallback: T, fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e: any) {
      this.logger.warn(`Dashboard section "${name}" failed: ${e?.sqlMessage ?? e?.message}`);
      warnings.push(name);
      return fallback;
    }
  }

  async getSummary(userName?: string, force = false) {
    if (!force && this.cache && Date.now() - this.cache.at < 30_000) {
      return { success: true, data: { ...this.cache.data, user: { name: userName ?? null } } };
    }

    const now = new Date();
    const warnings: string[] = [];

    // last 12 calendar months, oldest first
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (11 - i), 1);
      return { ym: `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, month: MONTH_NAMES[d.getMonth()], year: d.getFullYear() };
    });
    const windowStart = `${months[0].ym}-01`;
    const thisMonthStart = ymd(new Date(now.getFullYear(), now.getMonth(), 1));
    const nextMonthStart = ymd(new Date(now.getFullYear(), now.getMonth() + 1, 1));
    const prevMonthEnd = ymd(new Date(now.getFullYear(), now.getMonth(), 0));

    const [currency, cash, pl, ar, ap, aging, pending, drafts, fiscal, recent, revCount] = await Promise.all([
      this.safe('currency', warnings, 'BIF', () => this.companyService.getDefaultCurrency()),
      this.safe('cash', warnings, null as any, () => this.cashSection(months)),
      this.safe('profit-loss', warnings, [] as any[], () => this.repo.plByMonth(windowStart)),
      this.safe('receivables', warnings, [] as any[], () => this.repo.controlBalances('ASSET', AR_KEYWORDS(), prevMonthEnd)),
      this.safe('payables', warnings, [] as any[], () => this.repo.controlBalances('LIABILITY', AP_KEYWORDS(), prevMonthEnd)),
      this.safe('payables-aging', warnings, null as any, () => this.repo.payablesAging()),
      this.safe('pending-payments', warnings, null as any, () => this.repo.pendingSupplierPayments()),
      this.safe('draft-journals', warnings, 0, () => this.repo.draftJournalCount()),
      this.safe('fiscal-period', warnings, null as any, () => this.repo.activeFiscalPeriod()),
      this.safe('recent-activity', warnings, [] as any[], () => this.repo.recentVouchers(8)),
      this.safe('revenue-count', warnings, 0, () => this.repo.revenueVoucherCount(thisMonthStart, nextMonthStart)),
    ]);

    // ── monthly series ──
    const plMap = new Map<string, { revenue: number; expenses: number }>();
    for (const row of pl as any[]) {
      const e = plMap.get(row.ym) ?? { revenue: 0, expenses: 0 };
      if (row.t === 'INCOME') e.revenue += n(row.net);
      else e.expenses += -n(row.net);
      plMap.set(row.ym, e);
    }
    const series = months.map((m, i) => ({
      ...m,
      revenue: r2(plMap.get(m.ym)?.revenue ?? 0),
      expenses: r2(plMap.get(m.ym)?.expenses ?? 0),
      cash: r2(cash?.series?.[i] ?? 0),
    }));
    const cur = series[11];
    const prev = series[10];
    const netIncome = cur.revenue - cur.expenses;
    const prevNet = prev.revenue - prev.expenses;

    // ── receivable / payable ──
    const arRows = ar as any[];
    const apRows = ap as any[];
    const arBal = arRows.reduce((s, r) => s + n(r.bal), 0);
    const arPrev = arRows.reduce((s, r) => s + n(r.prev), 0);
    const apBal = -apRows.reduce((s, r) => s + n(r.bal), 0); // liabilities are credit-normal
    const apPrev = -apRows.reduce((s, r) => s + n(r.prev), 0);

    // ── payables aging ──
    const agingTotal = n(aging?.total);
    const bucket = (key: string, label: string, amount: number) => ({
      key, label, amount: r2(amount), percent: agingTotal ? Math.round((amount / agingTotal) * 100) : 0,
    });

    const daysLeft = fiscal?.end_date
      ? Math.ceil((new Date(`${fiscal.end_date}T00:00:00`).getTime() - new Date(ymd(now) + 'T00:00:00').getTime()) / 86_400_000)
      : null;

    const data = {
      asOf: ymd(now),
      currency,
      warnings,
      user: { name: userName ?? null },

      cash: cash && {
        total: r2(cash.total),
        cashTotal: r2(cash.cashTotal),
        bankTotal: r2(cash.bankTotal),
        accountCount: cash.accountCount,
        changePct: pct(cash.total, prev.cash),
      },

      metrics: {
        revenue: { value: cur.revenue, changePct: pct(cur.revenue, prev.revenue), voucherCount: revCount },
        receivable: {
          value: r2(arBal), changePct: pct(arBal, arPrev),
          ledgers: arRows.filter((r) => Math.abs(n(r.bal)) > 0.005).length,
        },
        payable: {
          value: r2(apBal), changePct: pct(apBal, apPrev),
          openBills: n(aging?.open_cnt),
        },
        netIncome: {
          value: r2(netIncome), changePct: pct(netIncome, prevNet),
          marginPct: cur.revenue ? Math.round((netIncome / cur.revenue) * 1000) / 10 : 0,
        },
      },

      series,

      payablesAging: aging && {
        total: r2(agingTotal),
        openCount: n(aging.open_cnt),
        over60Count: n(aging.over60_cnt),
        buckets: [
          bucket('0-30', '0–30 days', n(aging.b0_30)),
          bucket('31-60', '31–60 days', n(aging.b31_60)),
          bucket('61-90', '61–90 days', n(aging.b61_90)),
          bucket('90+', '90+ days', n(aging.b90)),
        ],
      },

      recent: (recent as any[]).map((r) => ({
        id: Number(r.id),
        ref: r.voucher_number ?? `JV-${r.id}`,
        description: r.description || prettyType(r.voucher_type),
        category: prettyType(r.voucher_type),
        date: toYmd(r.vdate),
        amount: r2(n(r.amount)),
        status: Number(r.is_posted) === 1 ? 'Posted' : 'Pending',
        direction: direction(r.voucher_type),
      })),

      attention: {
        pendingPayments: pending && { count: n(pending.cnt), amount: r2(n(pending.amt)) },
        draftJournals: drafts,
        fiscalPeriod: fiscal && { name: fiscal.name, endDate: fiscal.end_date, daysLeft },
      },
    };

    this.cache = { at: Date.now(), data };
    return { success: true, data };
  }

  /** Current cash/bank position, cash-vs-bank split and 12 month-end balances. */
  private async cashSection(months: Array<{ ym: string }>) {
    const accounts = await this.repo.cashAccounts();
    const ids = accounts.map((a) => a.id);
    const [byMonth, byAccount] = await Promise.all([this.repo.cashByMonth(ids), this.repo.cashByAccount(ids)]);

    const rows = (byMonth as any[]).map((r) => ({ ym: String(r.ym), net: n(r.net) }));
    const net = new Map(rows.map((r) => [r.ym, r.net]));
    let run = rows.filter((r) => r.ym < months[0].ym).reduce((s, r) => s + r.net, 0);
    const series = months.map((m) => (run += net.get(m.ym) ?? 0));

    const bal = new Map((byAccount as any[]).map((r) => [Number(r.account_id), n(r.bal)]));
    let cashTotal = 0;
    let bankTotal = 0;
    for (const a of accounts) {
      const b = bal.get(a.id) ?? 0;
      if (/(^|[^a-z])cash([^a-z]|$)/i.test(a.name)) cashTotal += b;
      else bankTotal += b;
    }
    return { total: cashTotal + bankTotal, cashTotal, bankTotal, accountCount: accounts.length, series };
  }
}