// src/modules/accounting/reports/services/profit-loss.service.ts
import { Injectable } from '@nestjs/common';
import { ReportsRepository } from '../repositories/reports.repository';
import {
  ProfitLossAccountNode,
  ProfitLossOptions,
  ProfitLossResponse,
  ProfitLossSection,
  ProfitLossSectionTotals,
  ProfitLossTotals,
} from '../interfaces/profit-loss.interface';
import { CoaRawRow, PeriodBalanceRawRow } from '../interfaces/trial-balance.interface';
import { round2, toNumber } from '../utils/balance.util';

/**
 * Sections are decided from the account's FULL chart-of-accounts path
 * (e.g. "expenses > direct expenses > freight"), not just the ledger name.
 */
const OTHER_INCOME_KEYWORDS = [
  'other income', 'interest income', 'exchange gain', 'forex gain', 'discount received',
];
const COGS_KEYWORDS = [
  'cost of goods', 'cost of sales', 'cost of revenue', 'cogs', 'direct expense', 'purchase',
];
const OTHER_EXPENSE_KEYWORDS = [
  'other expense', 'interest expense', 'finance cost', 'exchange loss', 'forex loss',
];

const SECTIONS: ProfitLossSection[] = ['income', 'cogs', 'opex', 'otherIncome', 'otherExpense'];

// Internal node: carries the account's OWN amounts so groups can be re-rolled
interface Node extends ProfitLossAccountNode {
  own: number;
  ownPrev: number;
  children: Node[];
}

interface Info {
  acc: CoaRawRow;
  cur: number;
  prev: number;
  section: ProfitLossSection;
}

const DAY = 86_400_000;
const utcMs = (s: string) => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const utcStr = (ms: number) => new Date(ms).toISOString().slice(0, 10);

@Injectable()
export class ProfitLossService {
  constructor(private readonly reportsRepository: ReportsRepository) {}

  async getProfitLoss(
    fromDate: string,
    toDate: string,
    opts: ProfitLossOptions = {},
  ): Promise<ProfitLossResponse> {
    const compare = !!opts.compare;
    const prevRange = compare ? this.previousRange(fromDate, toDate) : null;

    const [coa, current, previous] = await Promise.all([
      this.reportsRepository.getChartOfAccounts(),
      this.reportsRepository.getPeriodBalances(fromDate, toDate),
      prevRange
        ? this.reportsRepository.getPeriodBalances(prevRange.fromDate, prevRange.toDate)
        : Promise.resolve(null),
    ]);

    const byId = new Map(coa.map((a) => [Number(a.id), a]));

    // 1. Every INCOME / EXPENSE account that has an amount (or zero ledgers on request)
    const infos: Info[] = [];
    for (const acc of coa) {
      const type = (acc.account_type ?? '').toUpperCase();
      if (type !== 'INCOME' && type !== 'EXPENSE') continue;

      const cur = this.signed(type, current.get(Number(acc.id)));
      const prev = previous ? this.signed(type, previous.get(Number(acc.id))) : 0;
      const hasAmount = round2(cur) !== 0 || round2(prev) !== 0;
      const active = Boolean(Number(acc.is_active));
      const isGroup = Boolean(Number(acc.is_group));

      if (!hasAmount && !(opts.includeZeroBalance && active && !isGroup)) continue;

      infos.push({ acc, cur, prev, section: this.classify(acc, type, byId) });
    }

    // 2. One forest per section (full, unfiltered)
    const trees = {} as Record<ProfitLossSection, Node[]>;
    for (const s of SECTIONS) {
      trees[s] = this.buildForest(infos.filter((i) => i.section === s), byId);
    }

    // 3. Statement totals (always the whole statement)
    const sumRoots = (f: Node[], key: 'amount' | 'previousAmount') =>
      f.reduce((sum, n) => sum + n[key], 0);

    const statement = (key: 'amount' | 'previousAmount'): ProfitLossTotals => {
      const income = sumRoots(trees.income, key);
      const cogs = sumRoots(trees.cogs, key);
      const opex = sumRoots(trees.opex, key);
      const otherIncome = sumRoots(trees.otherIncome, key);
      const otherExpense = sumRoots(trees.otherExpense, key);
      const grossProfit = income - cogs;
      const operatingProfit = grossProfit - opex;
      const netProfit = operatingProfit + otherIncome - otherExpense;
      return {
        income: round2(income),
        cogs: round2(cogs),
        grossProfit: round2(grossProfit),
        opex: round2(opex),
        operatingProfit: round2(operatingProfit),
        otherIncome: round2(otherIncome),
        otherExpense: round2(otherExpense),
        netProfit: round2(netProfit),
        totalExpenses: round2(cogs + opex + otherExpense),
      };
    };

    const totals = statement('amount');
    const previousTotals = compare ? statement('previousAmount') : null;

    // 4. Filters → displayed forests
    const q = opts.search?.trim().toLowerCase();
    const shown = {} as Record<ProfitLossSection, Node[]>;
    const displayed = {} as Record<ProfitLossSection, ProfitLossSectionTotals>;

    for (const s of SECTIONS) {
      let forest = trees[s];

      if (opts.section && opts.section !== s) forest = [];

      if (opts.groupId) {
        const hit = this.findNode(forest, opts.groupId);
        forest = hit ? [hit] : [];
      }

      if (q) {
        forest = this.filterTree(forest, q, false);
        // groups must add up to what is displayed
        forest.forEach((n) => this.rollup(n));
      }

      displayed[s] = {
        amount: round2(sumRoots(forest, 'amount')),
        previousAmount: round2(sumRoots(forest, 'previousAmount')),
      };

      if (opts.view === 'condensed') forest = forest.map((n) => this.prune(n));
      shown[s] = forest;
    }

    const isFiltered = !!(opts.section || opts.groupId || q);

    return {
      success: true,

      income: shown.income.map((n) => this.toPublic(n)),
      costOfGoodsSold: shown.cogs.map((n) => this.toPublic(n)),
      operatingExpenses: shown.opex.map((n) => this.toPublic(n)),
      otherIncome: shown.otherIncome.map((n) => this.toPublic(n)),
      otherExpenses: shown.otherExpense.map((n) => this.toPublic(n)),

      totals,
      previousTotals,
      displayed,
      isFiltered,
      compare,
      previousPeriod: prevRange,

      grossMargin: totals.income ? round2((totals.grossProfit / totals.income) * 100) : 0,
      netMargin: totals.income ? round2((totals.netProfit / totals.income) * 100) : 0,

      // legacy
      totalIncome: totals.income,
      grossProfit: totals.grossProfit,
      netProfit: totals.netProfit,
      totalExpenses: totals.totalExpenses,
    };
  }

  // ─────────────────────────────────────────────────────────────────────────

  /** Income = Cr − Dr, Expense = Dr − Cr. */
  private signed(type: string, row?: PeriodBalanceRawRow): number {
    const d = toNumber(row?.period_debit);
    const c = toNumber(row?.period_credit);
    return type === 'INCOME' ? c - d : d - c;
  }

  /** Previous period of the same length, ending the day before `from`. */
  private previousRange(fromDate: string, toDate: string) {
    const f = utcMs(fromDate);
    const t = utcMs(toDate);
    const len = Math.round((t - f) / DAY) + 1;
    const prevTo = f - DAY;
    const prevFrom = prevTo - (len - 1) * DAY;
    return { fromDate: utcStr(prevFrom), toDate: utcStr(prevTo) };
  }

  private pathOf(acc: CoaRawRow, byId: Map<number, CoaRawRow>): string {
    const parts: string[] = [];
    let cur: CoaRawRow | undefined = acc;
    let guard = 0;
    while (cur && guard++ < 50) {
      parts.unshift(cur.name);
      cur = cur.parent_id ? byId.get(Number(cur.parent_id)) : undefined;
    }
    return parts.join(' > ').toLowerCase();
  }

  private classify(
    acc: CoaRawRow,
    type: string,
    byId: Map<number, CoaRawRow>,
  ): ProfitLossSection {
    const path = this.pathOf(acc, byId);

    if (type === 'INCOME') {
      return OTHER_INCOME_KEYWORDS.some((k) => path.includes(k)) ? 'otherIncome' : 'income';
    }
    if (COGS_KEYWORDS.some((k) => path.includes(k))) return 'cogs';
    if (OTHER_EXPENSE_KEYWORDS.some((k) => path.includes(k))) return 'otherExpense';
    return 'opex';
  }

  /**
   * Builds a tree for one section from the included accounts plus every
   * ancestor group, then rolls amounts up (group = own + children).
   */
  private buildForest(items: Info[], byId: Map<number, CoaRawRow>): Node[] {
    if (!items.length) return [];

    const nodes = new Map<number, Node>();
    const mk = (acc: CoaRawRow): Node => ({
      id: Number(acc.id),
      code: acc.code,
      name: acc.name,
      parentId: acc.parent_id ? Number(acc.parent_id) : null,
      accountType: (acc.account_type ?? '').toUpperCase(),
      level: 0,
      isGroup: Boolean(Number(acc.is_group)),
      amount: 0,
      previousAmount: 0,
      own: 0,
      ownPrev: 0,
      children: [],
    });

    for (const it of items) {
      const id = Number(it.acc.id);
      let node = nodes.get(id);
      if (!node) {
        node = mk(it.acc);
        nodes.set(id, node);
      }
      node.own += it.cur;
      node.ownPrev += it.prev;

      // ensure every ancestor exists
      let pid = it.acc.parent_id ? Number(it.acc.parent_id) : null;
      let guard = 0;
      while (pid && guard++ < 50) {
        const p = byId.get(pid);
        if (!p) break;
        if (!nodes.has(pid)) nodes.set(pid, mk(p));
        pid = p.parent_id ? Number(p.parent_id) : null;
      }
    }

    const roots: Node[] = [];
    for (const n of nodes.values()) {
      const parent = n.parentId ? nodes.get(n.parentId) : undefined;
      if (parent) parent.children.push(n);
      else roots.push(n);
    }

    const byCode = (a: Node, b: Node) => a.code.localeCompare(b.code);
    const walk = (n: Node, level: number) => {
      n.level = level;
      n.children.sort(byCode);
      n.children.forEach((c) => walk(c, level + 1));
    };
    roots.sort(byCode);
    roots.forEach((r) => walk(r, 0));
    roots.forEach((r) => this.rollup(r));

    return roots;
  }

  private rollup(n: Node): void {
    let a = n.own;
    let p = n.ownPrev;
    for (const c of n.children) {
      this.rollup(c);
      a += c.amount;
      p += c.previousAmount;
    }
    n.amount = a;
    n.previousAmount = p;
  }

  private findNode(nodes: Node[], id: number): Node | null {
    for (const n of nodes) {
      if (n.id === id) return n;
      const hit = this.findNode(n.children, id);
      if (hit) return hit;
    }
    return null;
  }

  /** Keeps matches and their ancestors; a matching group keeps its whole subtree. */
  private filterTree(nodes: Node[], q: string, forced: boolean): Node[] {
    const out: Node[] = [];
    for (const n of nodes) {
      const matches = n.code.toLowerCase().includes(q) || n.name.toLowerCase().includes(q);
      const force = forced || matches;
      const kids = force ? n.children : this.filterTree(n.children, q, false);
      if (force || kids.length) out.push({ ...n, children: kids });
    }
    return out;
  }

  /** Condensed view: keep groups only (non-mutating). */
  private prune(n: Node): Node {
    return { ...n, children: n.children.filter((c) => c.isGroup).map((c) => this.prune(c)) };
  }

  private toPublic(n: Node): ProfitLossAccountNode {
    return {
      id: n.id,
      code: n.code,
      name: n.name,
      parentId: n.parentId,
      accountType: n.accountType,
      level: n.level,
      isGroup: n.isGroup,
      amount: round2(n.amount),
      previousAmount: round2(n.previousAmount),
      children: n.children.map((c) => this.toPublic(c)),
    };
  }
}