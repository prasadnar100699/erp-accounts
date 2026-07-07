// src/modules/accounting/reports/services/balance-sheet.service.ts
import { Injectable } from '@nestjs/common';
import { ReportsRepository } from '../repositories/reports.repository';
import {
  BalanceSheetAccountNode,
  BalanceSheetResponse,
} from '../interfaces/balance-sheet.interface';
import { round2, toNumber, isZero } from '../utils/balance.util';
import { buildTree } from '../utils/account-tree.util';

@Injectable()
export class BalanceSheetService {
  constructor(private readonly reportsRepository: ReportsRepository) {}

  /** Bottom-up sum: a group's amount is the sum of its children's amounts. */
  private calculateGroupTotals(node: BalanceSheetAccountNode): number {
    if (node.children?.length) {
      let total = 0;
      for (const child of node.children) {
        total += this.calculateGroupTotals(child as BalanceSheetAccountNode);
      }
      if (node.isGroup) {
        node.amount = round2(total);
      }
    }
    return node.amount;
  }

  private buildAccountTree(
    rawAccounts: Array<{
      id: number;
      code: string;
      name: string;
      parent_id: number | null;
      account_type: string;
      is_group: number | boolean;
      amount: number;
    }>,
  ): BalanceSheetAccountNode[] {
    const nodes: BalanceSheetAccountNode[] = rawAccounts.map((acc) => ({
      id: acc.id,
      code: acc.code,
      name: acc.name,
      parentId: acc.parent_id,
      accountType: acc.account_type,
      isGroup: Boolean(acc.is_group),
      amount: acc.amount,
      level: 0,
      children: [],
    })) as any;

    const roots = buildTree(nodes as any) as unknown as BalanceSheetAccountNode[];

    for (const root of roots) {
      this.calculateGroupTotals(root);
    }

    return roots;
  }

  private calculateTotal(accounts: BalanceSheetAccountNode[]): number {
    const total = accounts.reduce((sum, node) => sum + toNumber(node.amount), 0);
    return round2(total);
  }

  async getBalanceSheet(
    fromDate: string,
    toDate: string,
  ): Promise<BalanceSheetResponse> {
    const [assetsRaw, liabilitiesRaw, equityRaw, currentYearProfit] = await Promise.all([
      this.reportsRepository.getAccountBalances('ASSET', toDate),
      this.reportsRepository.getAccountBalances('LIABILITY', toDate),
      this.reportsRepository.getAccountBalances('EQUITY', toDate),
      this.reportsRepository.getCurrentYearProfit(fromDate, toDate),
    ]);

    const normalizedAssets = assetsRaw.map((a) => ({ ...a, amount: toNumber(a.amount) }));
    const normalizedLiabilities = liabilitiesRaw.map((a) => ({ ...a, amount: toNumber(a.amount) }));
    const normalizedEquity = equityRaw.map((a) => ({ ...a, amount: toNumber(a.amount) }));

    normalizedEquity.push({
      id: -1,
      code: 'CYP',
      name: 'Current Year Profit / Loss',
      parent_id: null,
      account_type: 'EQUITY',
      normal_balance: 'CREDIT',
      is_group: 0,
      amount: currentYearProfit,
    });

    const assets = this.buildAccountTree(normalizedAssets);
    const liabilities = this.buildAccountTree(normalizedLiabilities);
    const equity = this.buildAccountTree(normalizedEquity);

    const totalAssets = this.calculateTotal(assets);
    const totalLiabilities = this.calculateTotal(liabilities);
    const totalEquity = this.calculateTotal(equity);

    const difference = round2(totalAssets - (totalLiabilities + totalEquity));
    const isBalanced = isZero(difference);

    return {
      success: true,
      assets,
      liabilities,
      equity,
      currentYearProfit: round2(currentYearProfit),
      totalAssets,
      totalLiabilities,
      totalEquity,
      difference,
      isBalanced,
    };
  }
}