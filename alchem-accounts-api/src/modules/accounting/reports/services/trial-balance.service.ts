// src/modules/accounting/reports/services/trial-balance.service.ts
import { Injectable } from '@nestjs/common';
import { ReportsRepository } from '../repositories/reports.repository';
import {
  TrialBalanceResponse,
  TrialBalanceRow,
  TrialBalanceTotals,
} from '../interfaces/trial-balance.interface';
import { toNumber, round2, isZero } from '../utils/balance.util';
import { buildTree } from '../utils/account-tree.util';

export interface TrialBalanceOptions {
  includeZeroBalance?: boolean;
  onlyWithTransactions?: boolean;
  search?: string;
  accountType?: string;
  groupId?: number;
  view?: 'detailed' | 'condensed';
  balanceType?: 'ALL' | 'DR' | 'CR';
  page?: number;
  limit?: number; // omit for "all rows"
}

// Internal node. `*Net` fields are rolled up for groups; `own*` fields keep the
// account's own posted values so totals can be built at ledger level.
interface Node extends TrialBalanceRow {
  openingNet: number;
  closingNet: number;
  ownOpeningNet: number;
  ownClosingNet: number;
  ownPd: number;
  ownPc: number;
}

const emptyTotals = (): TrialBalanceTotals => ({
  openingDebit: 0, openingCredit: 0, periodDebit: 0, periodCredit: 0,
  closingDebit: 0, closingCredit: 0,
});

const addOwn = (t: TrialBalanceTotals, openingNet: number, pd: number, pc: number, closingNet: number) => {
  t.openingDebit  += openingNet > 0 ? openingNet : 0;
  t.openingCredit += openingNet < 0 ? -openingNet : 0;
  t.periodDebit   += pd;
  t.periodCredit  += pc;
  t.closingDebit  += closingNet > 0 ? closingNet : 0;
  t.closingCredit += closingNet < 0 ? -closingNet : 0;
};

const roundTotals = (t: TrialBalanceTotals): TrialBalanceTotals =>
  Object.fromEntries(Object.entries(t).map(([k, v]) => [k, round2(v)])) as unknown as TrialBalanceTotals;

@Injectable()
export class TrialBalanceService {
  constructor(private readonly reportsRepository: ReportsRepository) {}

  async getTrialBalance(
    fromDate: string,
    toDate: string,
    opts: TrialBalanceOptions = {},
  ): Promise<TrialBalanceResponse> {
    const { flat, totals, displayedTotals } = await this.build(fromDate, toDate, opts);

    const totalRows = flat.length;
    const page = opts.page ?? 1;
    const limit = opts.limit ?? (totalRows || 1);
    const start = opts.limit ? (page - 1) * limit : 0;
    const rows = opts.limit ? flat.slice(start, start + limit) : flat;

    const difference = round2(totals.closingDebit - totals.closingCredit);
    return {
      success: true,
      isBalanced: isZero(difference) && isZero(totals.periodDebit - totals.periodCredit),
      difference,
      rows,
      totals,
      displayedTotals,
      pagination: {
        page,
        limit: opts.limit ?? totalRows,
        totalRows,
        totalPages: opts.limit ? Math.max(1, Math.ceil(totalRows / limit)) : 1,
      },
    };
  }

  async exportCsv(fromDate: string, toDate: string, opts: TrialBalanceOptions): Promise<string> {
    const res = await this.getTrialBalance(fromDate, toDate, { ...opts, page: undefined, limit: undefined });
    const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;
    const lines = [
      ['Code', 'Account', 'Opening Dr', 'Opening Cr', 'Period Dr', 'Period Cr',
        'Closing Dr', 'Closing Cr', 'Closing Balance'].map(esc).join(','),
    ];
    for (const r of res.rows) {
      lines.push([
        r.code, '  '.repeat(r.level) + r.name, r.openingDebit, r.openingCredit, r.periodDebit,
        r.periodCredit, r.closingDebit, r.closingCredit,
        r.closingBalance ? `${r.closingBalance} ${r.closingBalanceType}` : '0',
      ].map(esc).join(','));
    }
    const t = res.displayedTotals;
    lines.push(['', 'TOTAL', t.openingDebit, t.openingCredit, t.periodDebit, t.periodCredit,
      t.closingDebit, t.closingCredit, res.isBalanced ? 'BALANCED' : `DIFF ${res.difference}`]
      .map(esc).join(','));
    return '﻿' + lines.join('\n');
  }

  // ───────────────────────────────────────────────────────────────────────
  private async build(fromDate: string, toDate: string, opts: TrialBalanceOptions) {
    const [coaRows, opening, period] = await Promise.all([
      this.reportsRepository.getChartOfAccounts(),
      // toDate is passed so opening-balance journals (e.g. PARTY_OPENING_IMPORT)
      // count as opening even when their posting_date falls inside the period.
      this.reportsRepository.getOpeningBalances(fromDate, toDate),
      this.reportsRepository.getPeriodBalances(fromDate, toDate),
    ]);

    // 1. One node per account with its OWN values; totals for ALL accounts.
    const nodes: Node[] = [];
    const nodeById = new Map<number, Node>();
    const totals = emptyTotals();

    for (const coa of coaRows) {
      const o = opening.get(coa.id);
      const p = period.get(coa.id);
      const od = toNumber(o?.opening_debit), oc = toNumber(o?.opening_credit);
      const pd = toNumber(p?.period_debit),  pc = toNumber(p?.period_credit);
      const openingNet = od - oc;
      const closingNet = openingNet + pd - pc;

      // Inactive accounts only appear if they still carry a balance/activity
      if (!coa.is_active && !(od || oc || pd || pc)) continue;

      addOwn(totals, openingNet, pd, pc, closingNet);

      const node: Node = {
        id: coa.id, code: coa.code, name: coa.name,
        parentId: coa.parent_id ?? null, accountType: (coa.account_type ?? '').toUpperCase(),
        level: 0,
        isGroup: Boolean(coa.is_group), allowPosting: Boolean(coa.allow_posting),
        openingDebit: 0, openingCredit: 0,
        periodDebit: pd, periodCredit: pc,
        closingDebit: 0, closingCredit: 0,
        closingBalance: 0, closingBalanceType: '',
        openingNet, closingNet,
        ownOpeningNet: openingNet, ownClosingNet: closingNet, ownPd: pd, ownPc: pc,
        children: [],
      };
      nodes.push(node);
      nodeById.set(node.id, node);
    }

    // 2. Tree + net-based roll-up for groups
    let roots = buildTree(nodes);
    roots.forEach((r) => this.rollUp(r));

    // Group filter: show only that subtree
    if (opts.groupId) {
      const target = nodeById.get(opts.groupId);
      roots = target ? [target] : [];
    }

    // 3. Flatten depth-first applying every filter
    const flat: Omit<TrialBalanceRow, 'children'>[] = [];
    const q = opts.search?.trim().toLowerCase();
    const bal = opts.balanceType ?? 'ALL';

    const visit = (node: Node, forced: boolean): boolean => {
      const start = flat.length;
      flat.push(this.toRow(node));

      const matches =
        !!q && (node.code.toLowerCase().includes(q) || node.name.toLowerCase().includes(q));
      // When a group matches the search, its whole subtree is shown (Tally behaviour)
      const forceKids = forced || matches;

      let childKept = false;
      for (const c of node.children as Node[]) childKept = visit(c, forceKids) || childKept;

      const zero = !node.openingNet && !node.closingNet && !node.periodDebit && !node.periodCredit;
      const typeOk = !opts.accountType || node.accountType === opts.accountType;
      const balOk =
        bal === 'ALL' || (bal === 'DR' ? node.closingNet > 0.005 : node.closingNet < -0.005);
      const actOk = !opts.onlyWithTransactions || node.periodDebit !== 0 || node.periodCredit !== 0;
      const textOk = !q || forced || matches;

      const selfOk = typeOk && (!!opts.includeZeroBalance || !zero) && balOk && actOk && textOk;
      const keep = selfOk || childKept;

      if (!keep) flat.length = start; // drop node + its descendants
      return keep;
    };
    roots.forEach((r) => visit(r, false));

    // 4. Totals of what is displayed (ledger-level, so they still tie to Dr = Cr)
    const displayed = emptyTotals();
    for (const row of flat) {
      const n = nodeById.get(row.id);
      if (n) addOwn(displayed, n.ownOpeningNet, n.ownPd, n.ownPc, n.ownClosingNet);
    }

    // 5. Condensed view = groups only (computed after totals)
    const finalRows = opts.view === 'condensed' ? flat.filter((r) => r.isGroup) : flat;

    return {
      flat: finalRows,
      totals: roundTotals(totals),
      displayedTotals: roundTotals(displayed),
    };
  }

  private rollUp(node: Node): void {
    for (const child of node.children as Node[]) {
      this.rollUp(child);
      node.openingNet   += child.openingNet;
      node.closingNet   += child.closingNet;
      node.periodDebit  += child.periodDebit;
      node.periodCredit += child.periodCredit;
    }
  }

  private toRow(n: Node): Omit<TrialBalanceRow, 'children'> {
    const {
      children, openingNet, closingNet,
      ownOpeningNet, ownClosingNet, ownPd, ownPc,
      ...rest
    } = n;
    return {
      ...rest,
      openingDebit:  round2(openingNet > 0 ? openingNet : 0),
      openingCredit: round2(openingNet < 0 ? -openingNet : 0),
      periodDebit:   round2(n.periodDebit),
      periodCredit:  round2(n.periodCredit),
      closingDebit:  round2(closingNet > 0 ? closingNet : 0),
      closingCredit: round2(closingNet < 0 ? -closingNet : 0),
      closingBalance: round2(Math.abs(closingNet)),
      closingBalanceType: isZero(closingNet) ? '' : closingNet > 0 ? 'Dr' : 'Cr',
    };
  }
}