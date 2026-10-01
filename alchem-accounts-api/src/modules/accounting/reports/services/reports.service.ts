// src/modules/accounting/reports/services/reports.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { ReportsRepository } from '../repositories/reports.repository';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';
import { PL_SECTIONS } from '../dto/profit-loss.dto';

export interface ResolvedRange {
  fromDate: string;
  toDate: string;
  fiscalPeriodId: number;
  fiscalName: string;
}

/**
 * Small shared lookups + fiscal-period resolution used by every report
 * controller (Trial Balance, P&L, Cash Flow, Balance Sheet).
 *
 * Fiscal period is now a BACKEND concern:
 *  - If the caller passes fromDate/toDate, we still validate/attach the
 *    fiscal period that contains fromDate (falling back to the active one).
 *  - If the caller omits fromDate/toDate, we derive them entirely from the
 *    active (or explicitly requested) fiscal period.
 *
 * The frontend should no longer compute "current month" defaults or read
 * fiscal dates just to feed them back into query params.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly reportsRepository: ReportsRepository,
    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  async getActiveFiscalPeriod() {
    return this.reportsRepository.getActiveFiscalPeriod();
  }

  async getAccountGroups() {
    return this.reportsRepository.getAccountGroups();
  }

  /**
   * Resolves the effective date range + fiscal period for any report.
   * Call this from every report controller instead of trusting raw query params.
   */
  async resolveDateRange(
    fromDate?: string,
    toDate?: string,
    fiscalPeriodId?: number,
  ): Promise<ResolvedRange> {

    const cleanDate = (value?: string): string | undefined => {
      if (value === undefined || value === null) {
        return undefined;
      }

      const valueString = String(value).trim();

      if (
        !valueString ||
        valueString === 'undefined' ||
        valueString === 'null'
      ) {
        return undefined;
      }

      // Only accept YYYY-MM-DD / ISO-like date strings
      if (!/^\d{4}-\d{2}-\d{2}/.test(valueString)) {
        return undefined;
      }

      return valueString.slice(0, 10);
    };

    fromDate = cleanDate(fromDate);
    toDate = cleanDate(toDate);

    // Explicit fiscal period requested — use it as the source of truth.
    if (fiscalPeriodId) {
      const period =
        await this.fiscalPeriodService.getFiscalPeriodById(fiscalPeriodId);

      if (!period) {
        throw new BadRequestException('Fiscal period not found');
      }

      return {
        fromDate: fromDate ?? this.toDateString(period.start_date),
        toDate: toDate ?? this.toDateString(period.end_date),
        fiscalPeriodId: period.id,
        fiscalName: period.period_name,
      };
    }

    // Both valid dates supplied.
    if (fromDate && toDate) {
      const period =
        await this.fiscalPeriodService.getFiscalPeriodForDate(
          new Date(fromDate),
        );

      return {
        fromDate,
        toDate,
        fiscalPeriodId: period?.id ?? 0,
        fiscalName: period?.period_name ?? '',
      };
    }

    // Nothing valid supplied — use active fiscal period.
    const active =
      await this.fiscalPeriodService.getCurrentFiscalPeriod();

    if (!active) {
      throw new BadRequestException(
        'No active fiscal period configured and no date range was provided',
      );
    }

    return {
      fromDate: fromDate ?? this.toDateString(active.start_date),
      toDate: toDate ?? this.toDateString(active.end_date),
      fiscalPeriodId: active.id,
      fiscalName: active.period_name,
    };
  }

  private toDateString(d: Date | string): string {
    if (typeof d === 'string') return d.slice(0, 10);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  async getTrialBalanceFilterOptions() {
    const [accountTypes, groups] = await Promise.all([
      this.reportsRepository.getAccountTypes(),
      this.reportsRepository.getFilterGroups(),
    ]);

    const NATURE_LABELS: Record<string, string> = {
      ASSET: 'Assets',
      LIABILITY: 'Liabilities',
      EQUITY: 'Equity / Capital',
      INCOME: 'Income',
      EXPENSE: 'Expenses',
    };

    return {
      accountTypes: accountTypes.map((t) => ({
        value: t,
        label: NATURE_LABELS[t] ?? t.charAt(0) + t.slice(1).toLowerCase(),
      })),
      groups: groups.map((g) => ({
        id: g.id,
        code: g.code,
        name: g.name,
        parentId: g.parent_id,
        accountType: g.account_type,
        label: `${g.code} - ${g.name}`,
      })),
    };
  }

  async getProfitLossFilterOptions() {
    const coa = await this.reportsRepository.getChartOfAccounts();

    const groups = coa
      .filter((a) => {
        const type = (a.account_type ?? '').toUpperCase();
        return (
          Boolean(Number(a.is_group)) &&
          Boolean(Number(a.is_active)) &&
          (type === 'INCOME' || type === 'EXPENSE')
        );
      })
      .map((a) => ({
        id: Number(a.id),
        code: a.code,
        name: a.name,
        parentId: a.parent_id ? Number(a.parent_id) : null,
        accountType: (a.account_type ?? '').toUpperCase(),
      }))
      .sort((a, b) => a.code.localeCompare(b.code));

    return {
      sections: [...PL_SECTIONS],
      views: ['detailed', 'condensed'] as const,
      groups,
      // optional defaults the UI can pre-select
      defaults: {
        view: 'detailed' as const,
        includeZeroBalance: false,
        compare: false,
      },
    };
  }
}