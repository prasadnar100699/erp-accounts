// src/modules/accounting/reports/services/trial-balance.service.ts
import { Injectable } from '@nestjs/common';
import { ReportsRepository } from '../repositories/reports.repository';
import {
  TrialBalanceResponse,
  TrialBalanceRow,
  TrialBalanceTotals,
} from '../interfaces/trial-balance.interface';
import { toNumber, isZero } from '../utils/balance.util';
import {
  aggregateGroupTotals,
  buildTree,
  removeZeroBalanceRows,
} from '../utils/account-tree.util';

const NUMERIC_FIELDS: (keyof TrialBalanceRow)[] = [
  'openingDebit',
  'openingCredit',
  'periodDebit',
  'periodCredit',
  'closingDebit',
  'closingCredit',
];

@Injectable()
export class TrialBalanceService {
  constructor(private readonly reportsRepository: ReportsRepository) {}

  async getTrialBalance(
    fromDate: string,
    toDate: string,
    includeZeroBalance = false,
  ): Promise<TrialBalanceResponse> {
    const [coaRows, openingBalances, periodBalances] = await Promise.all([
      this.reportsRepository.getChartOfAccounts(),
      this.reportsRepository.getOpeningBalances(fromDate),
      this.reportsRepository.getPeriodBalances(fromDate, toDate),
    ]);

    const nodes: TrialBalanceRow[] = coaRows.map((coa) => {
      const opening = openingBalances.get(coa.id);
      const period = periodBalances.get(coa.id);

      const openingDebit = toNumber(opening?.opening_debit);
      const openingCredit = toNumber(opening?.opening_credit);
      const periodDebit = toNumber(period?.period_debit);
      const periodCredit = toNumber(period?.period_credit);

      const netBalance =
        openingDebit - openingCredit + (periodDebit - periodCredit);

      const closingDebit = netBalance >= 0 ? netBalance : 0;
      const closingCredit = netBalance < 0 ? Math.abs(netBalance) : 0;

      return {
        id: coa.id,
        code: coa.code,
        name: coa.name,
        parentId: coa.parent_id ?? null,
        level: 0,
        isGroup: Boolean(coa.is_group),
        allowPosting: Boolean(coa.allow_posting),
        openingDebit,
        openingCredit,
        periodDebit,
        periodCredit,
        closingDebit,
        closingCredit,
        children: [],
      };
    });

    let rootNodes = buildTree(nodes);

    aggregateGroupTotals(rootNodes, NUMERIC_FIELDS);

    if (!includeZeroBalance) {
      rootNodes = removeZeroBalanceRows(rootNodes, NUMERIC_FIELDS);
    }

    const totals = this.calculateTotals(rootNodes);
    const isBalanced = isZero(totals.closingDebit - totals.closingCredit);

    return {
      success: true,
      isBalanced,
      rows: rootNodes,
      totals,
    };
  }

  private calculateTotals(nodes: TrialBalanceRow[]): TrialBalanceTotals {
    const totals: TrialBalanceTotals = {
      openingDebit: 0,
      openingCredit: 0,
      periodDebit: 0,
      periodCredit: 0,
      closingDebit: 0,
      closingCredit: 0,
    };

    const walk = (items: TrialBalanceRow[]) => {
      for (const item of items) {
        totals.openingDebit += item.openingDebit;
        totals.openingCredit += item.openingCredit;
        totals.periodDebit += item.periodDebit;
        totals.periodCredit += item.periodCredit;
        totals.closingDebit += item.closingDebit;
        totals.closingCredit += item.closingCredit;

        if (item.children?.length) walk(item.children as TrialBalanceRow[]);
      }
    };

    walk(nodes);
    return totals;
  }
}