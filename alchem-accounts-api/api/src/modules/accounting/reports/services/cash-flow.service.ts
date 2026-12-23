// src/modules/accounting/reports/services/cash-flow.service.ts

import { BadRequestException, Injectable } from '@nestjs/common';

import { ReportsRepository } from '../repositories/reports.repository';

import {
  CashAccountOption,
  CashAccountSummary,
  CashFlowActivity,
  CashFlowNode,
  CashFlowOptions,
  CashFlowResponse,
  CashFlowTotals,
} from '../interfaces/cash-flow.interface';

import { CoaRawRow } from '../interfaces/trial-balance.interface';

import {
  round2,
  toNumber,
  isZero,
} from '../utils/balance.util';

const INVESTING_KEYWORDS = [
  'fixed asset',
  'property',
  'plant',
  'equipment',
  'vehicle',
  'furniture',
  'building',
  'land',
  'investment',
  'machinery',
  'capital work',
];

const FINANCING_LIABILITY_KEYWORDS = [
  'loan',
  'borrow',
  'debenture',
  'overdraft',
  'term debt',
];

@Injectable()
export class CashFlowService {
  constructor(
    private readonly reportsRepository: ReportsRepository,
  ) {}

  /**
   * Resolve all legitimate cash/bank posting ledgers.
   *
   * Priority:
   *
   * 1. Explicit bank ledger mappings
   * 2. Payment-mode ledgers
   * 3. Descendants of configured cash/bank groups
   * 4. Active ASSET posting ledgers whose COA path/name
   *    clearly identifies them as Cash/Bank
   *
   * No database changes are required.
   */
  private resolveCashAccountIds(
    coa: CoaRawRow[],
    mapped: number[],
  ): Set<number> {
    const byId = new Map(
      coa.map((a) => [Number(a.id), a]),
    );

    const ids = new Set<number>();

    /**
     * --------------------------------------------------
     * 1. Explicit mappings
     * --------------------------------------------------
     */
    for (const id of mapped) {
      const account = byId.get(Number(id));

      if (!account) continue;

      if (
        !account.is_group &&
        account.is_active !== false
      ) {
        ids.add(Number(id));
      }
    }

    /**
     * --------------------------------------------------
     * 2. Configured cash/bank groups
     * --------------------------------------------------
     */
    const groupCodes = (
      process.env.CASH_BANK_GROUP_CODES ?? ''
    )
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    if (groupCodes.length) {
      const roots = new Set<number>(
        coa
          .filter((a) => groupCodes.includes(a.code))
          .map((a) => Number(a.id)),
      );

      for (const acc of coa) {
        if (acc.is_group) continue;
        if (acc.is_active === false) continue;

        let current: CoaRawRow | undefined = acc;
        let guard = 0;

        while (current && guard++ < 50) {
          if (roots.has(Number(current.id))) {
            ids.add(Number(acc.id));
            break;
          }

          current = current.parent_id
            ? byId.get(Number(current.parent_id))
            : undefined;
        }
      }
    }

    /**
     * --------------------------------------------------
     * 3. COA-based Cash / Bank discovery
     * --------------------------------------------------
     *
     * This is important for ledgers such as:
     *
     * Cash in Hand
     * Petty Cash
     * BCB Bank
     * HDFC Bank
     * Bank Account
     *
     * We only accept:
     *
     * - active
     * - non-group
     * - ASSET
     * - posting-enabled where available
     */
    for (const account of coa) {
      if (account.is_group) continue;

      if (account.is_active === false) continue;

      if (
        account.account_type?.toUpperCase() !== 'ASSET'
      ) {
        continue;
      }

      if (
        account.allow_posting === false
      ) {
        continue;
      }

      const path = this.pathOf(account, byId);

      const normalizedPath = path
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

      const name = account.name
        .replace(/\s+/g, ' ')
        .trim()
        .toLowerCase();

      const isCashName =
        name === 'cash' ||
        name.includes('cash in hand') ||
        name.includes('petty cash');

      const isBankName =
        /^bank\b/.test(name) ||
        name.includes(' bank') ||
        name.includes('bank account') ||
        /\bbank\s*\(?(a\/c|account)\)?\b/.test(name);

      const isCashPath =
        normalizedPath.includes('cash in hand') ||
        normalizedPath.includes('petty cash') ||
        /\bcash\b/.test(normalizedPath);

      const isBankPath =
        /\bbank\b/.test(normalizedPath);

      if (
        isCashName ||
        isBankName ||
        isCashPath ||
        isBankPath
      ) {
        ids.add(Number(account.id));
      }
    }

    return ids;
  }

  /**
   * Build full COA path.
   */
  private pathOf(
    acc: CoaRawRow,
    byId: Map<number, CoaRawRow>,
  ): string {
    const parts: string[] = [];

    let current: CoaRawRow | undefined = acc;

    let guard = 0;

    while (current && guard++ < 50) {
      parts.unshift(current.name);

      current = current.parent_id
        ? byId.get(Number(current.parent_id))
        : undefined;
    }

    return parts.join(' > ').toLowerCase();
  }

  /**
   * Classify counter account into Cash Flow activity.
   */
  classify(
    acc: CoaRawRow,
    byId: Map<number, CoaRawRow>,
  ): CashFlowActivity {
    const type = (
      acc.account_type ?? ''
    ).toUpperCase();

    const path = this.pathOf(acc, byId);

    /**
     * Equity / capital / drawings / dividends
     * are financing activities.
     */
    if (type === 'EQUITY') {
      return 'financing';
    }

    /**
     * Loans / borrowings / overdrafts are financing.
     *
     * Other liabilities such as:
     * AP
     * taxes payable
     * payroll payable
     *
     * remain operating.
     */
    if (type === 'LIABILITY') {
      return FINANCING_LIABILITY_KEYWORDS.some(
        (keyword) => path.includes(keyword),
      )
        ? 'financing'
        : 'operating';
    }

    /**
     * Fixed assets and investments are investing.
     *
     * Other assets such as:
     * AR
     * inventory
     * advances
     *
     * remain operating.
     */
    if (type === 'ASSET') {
      return INVESTING_KEYWORDS.some(
        (keyword) => path.includes(keyword),
      )
        ? 'investing'
        : 'operating';
    }

    /**
     * Income / expense.
     */
    return 'operating';
  }

  async generateCashFlow(
    fromDate: string,
    toDate: string,
    opts: CashFlowOptions = {},
  ): Promise<CashFlowResponse> {
    const [
      coa,
      mapped,
    ] = await Promise.all([
      this.reportsRepository.getChartOfAccounts(),
      this.reportsRepository.getMappedCashAccountIds(),
    ]);

    const byId = new Map(
      coa.map((a) => [Number(a.id), a]),
    );

    /**
     * Resolve ALL cash/bank ledgers first.
     */
    const allCashIds = [
      ...this.resolveCashAccountIds(
        coa,
        mapped,
      ),
    ];

    /**
     * --------------------------------------------------
     * Validate selected cash ledger
     * --------------------------------------------------
     */
    if (
      opts.cashAccountId &&
      !allCashIds.includes(
        Number(opts.cashAccountId),
      )
    ) {
      throw new BadRequestException(
        'Selected account is not a cash/bank ledger',
      );
    }

    /**
     * --------------------------------------------------
     * Selected cash ledger
     * --------------------------------------------------
     *
     * All:
     *   Cash + Bank combined
     *
     * Selected:
     *   Only selected ledger is the cash side.
     */
    const cashIds = opts.cashAccountId
      ? [Number(opts.cashAccountId)]
      : allCashIds;

    /**
     * --------------------------------------------------
     * Dropdown options
     * --------------------------------------------------
     */
    const cashAccountOptions: CashAccountOption[] =
      allCashIds
        .map((id) => byId.get(id))
        .filter(
          (a): a is CoaRawRow =>
            !!a,
        )
        .map((a) => ({
          id: Number(a.id),
          code: a.code,
          name: a.name,
        }))
        .sort((a, b) =>
          a.code.localeCompare(b.code),
        );

    /**
     * --------------------------------------------------
     * Load cash balances + counter flows
     * --------------------------------------------------
     */
    const [
      balances,
      counters,
    ] = await Promise.all([
      this.reportsRepository.getCashAccountBalances(
        cashIds,
        fromDate,
        toDate,
      ),

      this.reportsRepository.getCashCounterFlows(
        cashIds,
        fromDate,
        toDate,
      ),
    ]);

    /**
     * --------------------------------------------------
     * Reconciliation
     * --------------------------------------------------
     */
    const balanceById = new Map(
      balances.map((b) => [
        Number(b.account_id),
        b,
      ]),
    );

    /**
     * IMPORTANT:
     * Do not remove zero-value ledgers.
     *
     * If the user selects Cash in Hand, it should
     * remain visible even if there was no movement.
     */
    const cashAccounts: CashAccountSummary[] =
      cashIds
        .map((id) => {
          const account = byId.get(id);

          if (!account) return null;

          const balance = balanceById.get(id);

          const opening = toNumber(
            balance?.opening,
          );

          const receipts = toNumber(
            balance?.receipts,
          );

          const payments = toNumber(
            balance?.payments,
          );

          return {
            id,
            code: account.code,
            name: account.name,

            opening: round2(opening),

            receipts: round2(receipts),

            payments: round2(payments),

            closing: round2(
              opening +
              receipts -
              payments,
            ),
          };
        })
        .filter(
          (
            row,
          ): row is CashAccountSummary =>
            row !== null,
        )
        .sort((a, b) =>
          a.code.localeCompare(b.code),
        );

    const opening = round2(
      cashAccounts.reduce(
        (sum, account) =>
          sum + account.opening,
        0,
      ),
    );

    const ledgerClosing = round2(
      cashAccounts.reduce(
        (sum, account) =>
          sum + account.closing,
        0,
      ),
    );

    /**
     * --------------------------------------------------
     * Classify cash movements
     * --------------------------------------------------
     */
    const buckets: Record<
      CashFlowActivity,
      CashFlowNode[]
    > = {
      operating: [],
      investing: [],
      financing: [],
    };

    let totalInflow = 0;
    let totalOutflow = 0;

    for (const row of counters) {
      const account = byId.get(
        Number(row.account_id),
      );

      if (!account) continue;

      const inflow = toNumber(
        row.inflow,
      );

      const outflow = toNumber(
        row.outflow,
      );

      if (
        isZero(inflow) &&
        isZero(outflow)
      ) {
        continue;
      }

      const activity = this.classify(
        account,
        byId,
      );

      buckets[activity].push({
        id: Number(account.id),
        code: account.code,
        name: account.name,

        inflow: round2(inflow),

        outflow: round2(outflow),

        net: round2(
          inflow - outflow,
        ),

        level: 1,

        isGroup: false,

        activity,

        children: [],
      });

      totalInflow += inflow;
      totalOutflow += outflow;
    }

    for (const list of Object.values(buckets)) {
      list.sort((a, b) =>
        a.code.localeCompare(b.code),
      );
    }

    totalInflow = round2(totalInflow);
    totalOutflow = round2(totalOutflow);

    const netCashFlow = round2(
      totalInflow -
      totalOutflow,
    );

    const closing = round2(
      opening +
      netCashFlow,
    );

    const difference = round2(
      ledgerClosing -
      closing,
    );

    /**
     * --------------------------------------------------
     * Search/activity filtering
     * --------------------------------------------------
     */
    const search = opts.search
      ?.trim()
      .toLowerCase();

    const keep = (
      node: CashFlowNode,
    ) =>
      (
        !opts.activityType ||
        node.activity ===
          opts.activityType
      ) &&
      (
        !search ||
        node.code
          .toLowerCase()
          .includes(search) ||
        node.name
          .toLowerCase()
          .includes(search)
      );

    const shown: Record<
      CashFlowActivity,
      CashFlowNode[]
    > = {
      operating:
        buckets.operating.filter(keep),

      investing:
        buckets.investing.filter(keep),

      financing:
        buckets.financing.filter(keep),
    };

    const displayedTotals =
      this.sumTotals([
        ...shown.operating,
        ...shown.investing,
        ...shown.financing,
      ]);

    const condensed =
      opts.view === 'condensed';

    return {
      success: true,

      openingCashBalance: opening,

      operatingActivities:
        this.buildGroup(
          'OA',
          'Operating Activities',
          shown.operating,
          'operating',
          condensed,
        ),

      investingActivities:
        this.buildGroup(
          'IA',
          'Investing Activities',
          shown.investing,
          'investing',
          condensed,
        ),

      financingActivities:
        this.buildGroup(
          'FA',
          'Financing Activities',
          shown.financing,
          'financing',
          condensed,
        ),

      totalInflow,

      totalOutflow,

      netCashFlow,

      closingCashBalance: closing,

      ledgerClosingBalance:
        ledgerClosing,

      difference,

      isBalanced:
        isZero(difference),

      displayedTotals,

      isFiltered:
        !!(
          opts.activityType ||
          search
        ),

      cashAccounts,

      cashAccountOptions,
    };
  }

  private sumTotals(
    items: CashFlowNode[],
  ): CashFlowTotals {
    const inflow = round2(
      items.reduce(
        (sum, item) =>
          sum + item.inflow,
        0,
      ),
    );

    const outflow = round2(
      items.reduce(
        (sum, item) =>
          sum + item.outflow,
        0,
      ),
    );

    return {
      inflow,
      outflow,
      net: round2(
        inflow - outflow,
      ),
    };
  }

  private buildGroup(
    code: string,
    name: string,
    items: CashFlowNode[],
    activity: CashFlowActivity,
    condensed: boolean,
  ): CashFlowNode[] {
    if (!items.length) {
      return [];
    }

    const totals =
      this.sumTotals(items);

    return [
      {
        id: 0,

        code,

        name,

        inflow: totals.inflow,

        outflow: totals.outflow,

        net: totals.net,

        level: 0,

        isGroup: true,

        activity,

        children:
          condensed
            ? []
            : items,
      },
    ];
  }
}