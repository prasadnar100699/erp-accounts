// src/modules/accounting/reports/services/profit-loss.service.ts
import { Injectable } from '@nestjs/common';
import { ReportsRepository } from '../repositories/reports.repository';
import {
  ProfitLossAccountNode,
  ProfitLossResponse,
} from '../interfaces/profit-loss.interface';
import { round2, toNumber } from '../utils/balance.util';

const OTHER_INCOME_KEYWORDS = ['exchange gain', 'interest income', 'other income'];
const COGS_KEYWORDS = ['purchase', 'cost of goods', 'cogs', 'direct expense'];
const OTHER_EXPENSE_KEYWORDS = ['exchange loss', 'interest expense', 'other expense'];

@Injectable()
export class ProfitLossService {
  constructor(private readonly reportsRepository: ReportsRepository) {}

  async getProfitLoss(
    fromDate: string,
    toDate: string,
  ): Promise<ProfitLossResponse> {
    const rows = await this.reportsRepository.getProfitLossData(
      fromDate,
      toDate,
    );

    const income: ProfitLossAccountNode[] = [];
    const costOfGoodsSold: ProfitLossAccountNode[] = [];
    const operatingExpenses: ProfitLossAccountNode[] = [];
    const otherIncome: ProfitLossAccountNode[] = [];
    const otherExpenses: ProfitLossAccountNode[] = [];

    let totalIncome = 0;
    let totalCogs = 0;
    let totalOperatingExpenses = 0;
    let totalOtherIncome = 0;
    let totalOtherExpenses = 0;

    for (const row of rows) {
      const debit = toNumber(row.total_debit);
      const credit = toNumber(row.total_credit);

      const rootType = (row.account_type ?? '').toUpperCase();
      const accountName = (row.account_name ?? '').toLowerCase();
      const accountCode = row.account_code ?? row.code;

      if (rootType === 'INCOME') {
        const amount = credit - debit;
        const account: ProfitLossAccountNode = {
          id: row.id,
          code: accountCode as string,
          name: row.account_name,
          amount: round2(amount),
          children: [],
        };

        if (OTHER_INCOME_KEYWORDS.some((kw) => accountName.includes(kw))) {
          otherIncome.push(account);
          totalOtherIncome += amount;
        } else {
          income.push(account);
          totalIncome += amount;
        }
      } else if (rootType === 'EXPENSE') {
        const amount = debit - credit;
        const account: ProfitLossAccountNode = {
          id: row.id,
          code: accountCode as string,
          name: row.account_name,
          amount: round2(amount),
          children: [],
        };

        if (COGS_KEYWORDS.some((kw) => accountName.includes(kw))) {
          costOfGoodsSold.push(account);
          totalCogs += amount;
        } else if (OTHER_EXPENSE_KEYWORDS.some((kw) => accountName.includes(kw))) {
          otherExpenses.push(account);
          totalOtherExpenses += amount;
        } else {
          operatingExpenses.push(account);
          totalOperatingExpenses += amount;
        }
      }
    }

    const grossProfit = totalIncome - totalCogs;
    const operatingProfit = grossProfit - totalOperatingExpenses;
    const netProfit = operatingProfit + totalOtherIncome - totalOtherExpenses;

    return {
      success: true,
      income,
      costOfGoodsSold,
      operatingExpenses,
      otherIncome,
      otherExpenses,
      grossProfit: round2(grossProfit),
      netProfit: round2(netProfit),
      totalIncome: round2(totalIncome),
      totalExpenses: round2(totalCogs + totalOperatingExpenses + totalOtherExpenses),
    };
  }
}