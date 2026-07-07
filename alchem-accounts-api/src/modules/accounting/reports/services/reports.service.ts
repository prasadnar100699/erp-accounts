// src/modules/accounting/reports/services/reports.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { ReportsRepository } from '../repositories/reports.repository';
import { FiscalPeriodService } from '../../fiscal-period/services/fiscal-period.service';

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
    // Explicit fiscal period requested — use it as the source of truth.
    if (fiscalPeriodId) {
      const period = await this.fiscalPeriodService.getFiscalPeriodById(fiscalPeriodId);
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

    // Both dates supplied — resolve which fiscal period contains fromDate,
    // just for reference/response metadata (doesn't override the given dates).
    if (fromDate && toDate) {
      const period = await this.fiscalPeriodService.getFiscalPeriodForDate(new Date(fromDate));
      return {
        fromDate,
        toDate,
        fiscalPeriodId: period?.id ?? 0,
        fiscalName: period?.period_name ?? '',
      };
    }

    // Nothing supplied — fall back entirely to the active fiscal period.
    const active = await this.fiscalPeriodService.getCurrentFiscalPeriod();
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
    const date = d instanceof Date ? d : new Date(d);
    return date.toISOString().slice(0, 10);
  }
}