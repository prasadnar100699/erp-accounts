// src/modules/accounting/reports/services/cash-flow.service.ts
import { Injectable } from '@nestjs/common';
import { ReportsRepository } from '../repositories/reports.repository';
import {
  CashFlowActivity,
  CashFlowNode,
  CashFlowResponse,
} from '../interfaces/cash-flow.interface';
import { round2, toNumber } from '../utils/balance.util';

const INVESTING_KEYWORDS = [
  'fixed asset', 'property', 'plant', 'equipment', 'vehicle',
  'furniture', 'building', 'land', 'investment', 'machinery',
];
const FINANCING_KEYWORDS = [
  'capital', 'loan', 'borrow', 'drawings', 'dividend', 'share capital', 'equity',
];
const CASH_KEYWORDS = ['cash in hand', 'bank', 'petty cash'];

@Injectable()
export class CashFlowService {
  constructor(private readonly reportsRepository: ReportsRepository) {}

  detectActivityType(accountName: string): CashFlowActivity {
    const name = accountName.toLowerCase().trim();

    if (CASH_KEYWORDS.some((kw) => name.includes(kw))) return 'cash';
    if (INVESTING_KEYWORDS.some((kw) => name.includes(kw))) return 'investing';
    if (FINANCING_KEYWORDS.some((kw) => name.includes(kw))) return 'financing';

    return 'operating';
  }

  async generateCashFlow(
    fromDate: string,
    toDate: string,
  ): Promise<CashFlowResponse> {
    const rows = await this.reportsRepository.getCashFlowEntries(
      fromDate,
      toDate,
    );

    const operating: CashFlowNode[] = [];
    const investing: CashFlowNode[] = [];
    const financing: CashFlowNode[] = [];

    let totalInflow = 0;
    let totalOutflow = 0;

    for (const row of rows) {
      const debit = toNumber(row.debit);
      const credit = toNumber(row.credit);
      const inflow = round2(debit);
      const outflow = round2(credit);
      const net = round2(inflow - outflow);

      const activity = this.detectActivityType(row.name);

      const node: CashFlowNode = {
        id: row.id,
        code: row.code,
        name: row.name,
        inflow,
        outflow,
        net,
        level: 1,
        isGroup: false,
        activity,
        children: [],
      };

      totalInflow += debit;
      totalOutflow += credit;

      if (activity === 'operating') operating.push(node);
      else if (activity === 'investing') investing.push(node);
      else if (activity === 'financing') financing.push(node);
      // 'cash' accounts are excluded from activity buckets, same as Python
    }

    const opening = await this.reportsRepository.getOpeningCashBalance(
      fromDate,
    );
    const netCashFlow = totalInflow - totalOutflow;
    const closing = opening + netCashFlow;

    return {
      success: true,
      openingCashBalance: round2(opening),
      operatingActivities: this.buildGroup('OA', 'Operating Activities', operating, 'operating'),
      investingActivities: this.buildGroup('IA', 'Investing Activities', investing, 'investing'),
      financingActivities: this.buildGroup('FA', 'Financing Activities', financing, 'financing'),
      totalInflow: round2(totalInflow),
      totalOutflow: round2(totalOutflow),
      netCashFlow: round2(netCashFlow),
      closingCashBalance: round2(closing),
      isBalanced: true,
    };
  }

  private buildGroup(
    code: string,
    name: string,
    items: CashFlowNode[],
    activity: CashFlowActivity,
  ): CashFlowNode[] {
    if (!items.length) return [];

    const totalIn = items.reduce((sum, item) => sum + item.inflow, 0);
    const totalOut = items.reduce((sum, item) => sum + item.outflow, 0);

    return [
      {
        id: 0,
        code,
        name,
        inflow: round2(totalIn),
        outflow: round2(totalOut),
        net: round2(totalIn - totalOut),
        level: 0,
        isGroup: true,
        activity,
        children: items,
      },
    ];
  }
}