import {
  BadRequestException,
  Controller,
  Get,
  InternalServerErrorException,
  Query,
  Res,
} from '@nestjs/common';
import type { Response } from 'express';

import { TrialBalanceService } from '../services/trial-balance.service';
import { ProfitLossService } from '../services/profit-loss.service';
import { CashFlowService } from '../services/cash-flow.service';
import { BalanceSheetService } from '../services/balance-sheet.service';
import { ReportsService } from '../services/reports.service';

import { TrialBalanceQueryDto } from '../dto/trial-balance.dto';
import { ProfitLossQueryDto } from '../dto/profit-loss.dto';
import { CashFlowQueryDto } from '../dto/cash-flow.dto';
import { BalanceSheetQueryDto } from '../dto/balance-sheet.dto';

@Controller('reports')
export class ReportsController {
  constructor(
    private readonly trialBalanceService: TrialBalanceService,
    private readonly profitLossService: ProfitLossService,
    private readonly cashFlowService: CashFlowService,
    private readonly balanceSheetService: BalanceSheetService,
    private readonly reportsService: ReportsService,
  ) {}

  @Get('test')
  test() {
    return { message: '✅ Reports router is WORKING!' };
  }

  // ─────────────────────────────────────────────
  // Trial Balance
  // ─────────────────────────────────────────────
  @Get('trial-balance')
  async getTrialBalance(@Query() q: TrialBalanceQueryDto) {
    const range = await this.reportsService.resolveDateRange(
      q.fromDate,
      q.toDate,
      q.fiscalPeriodId,
    );
    this.assertDateRange(range.fromDate, range.toDate);

    const data = await this.trialBalanceService.getTrialBalance(
      range.fromDate,
      range.toDate,
      {
        includeZeroBalance: q.includeZeroBalance,
        onlyWithTransactions: q.onlyWithTransactions,
        search: q.search,
        accountType: q.accountType,
        groupId: q.groupId,
        view: q.view,
        balanceType: q.balanceType,
        page: q.page,
        limit: q.limit,
      },
    );

    return {
      ...data,
      fiscalPeriod: {
        id: range.fiscalPeriodId,
        name: range.fiscalName,
        fromDate: range.fromDate,
        toDate: range.toDate,
      },
    };
  }

  @Get('trial-balance/export')
  async exportTrialBalance(@Query() q: TrialBalanceQueryDto, @Res() res: Response) {
    const range = await this.reportsService.resolveDateRange(
      q.fromDate,
      q.toDate,
      q.fiscalPeriodId,
    );
    this.assertDateRange(range.fromDate, range.toDate);

    const csv = await this.trialBalanceService.exportCsv(range.fromDate, range.toDate, {
      includeZeroBalance: q.includeZeroBalance,
      onlyWithTransactions: q.onlyWithTransactions,
      search: q.search,
      accountType: q.accountType,
      groupId: q.groupId,
      view: q.view,
      balanceType: q.balanceType,
    });

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="trial-balance_${range.fromDate}_${range.toDate}.csv"`,
    );
    res.send(csv);
  }

  @Get('trial-balance/filter-options')
  async getTrialBalanceFilterOptions() {
    try {
      const data = await this.reportsService.getTrialBalanceFilterOptions();
      return { success: true, data };
    } catch (err) {
      throw new InternalServerErrorException((err as Error).message);
    }
  }

  @Get('debug')
  debug(@Query() query: any) {
    return query;
  }

  // ─────────────────────────────────────────────
  // Profit & Loss
  // ─────────────────────────────────────────────
  @Get('profit-loss')
  async getProfitLoss(@Query() query: ProfitLossQueryDto) {
    const range = await this.reportsService.resolveDateRange(
      query.fromDate,
      query.toDate,
      query.fiscalPeriodId,
    );
    this.assertDateRange(range.fromDate, range.toDate);

    try {
      const data = await this.profitLossService.getProfitLoss(
        range.fromDate,
        range.toDate,
      );
      return { success: true, data };
    } catch (err) {
      throw new InternalServerErrorException((err as Error).message);
    }
  }

  // ─────────────────────────────────────────────
  // Cash Flow
  // ─────────────────────────────────────────────
  @Get('cash-flow')
  async getCashFlow(
    @Query() query: CashFlowQueryDto,
  ) {
    const range =
      await this.reportsService.resolveDateRange(
        query.fromDate,
        query.toDate,
        query.fiscalPeriodId,
      );

    this.assertDateRange(
      range.fromDate,
      range.toDate,
    );

    try {
      const data =
        await this.cashFlowService.generateCashFlow(
          range.fromDate,
          range.toDate,
          {
            activityType:
              query.activityType,

            search:
              query.search,

            view:
              query.view,

            cashAccountId:
              query.cashAccountId,
          },
        );

      return {
        ...data,

        fiscalPeriod: {
          id: range.fiscalPeriodId,
          name: range.fiscalName,
          fromDate: range.fromDate,
          toDate: range.toDate,
        },
      };
    } catch (err) {
      throw new InternalServerErrorException(
        (err as Error).message,
      );
    }
  }

  // ─────────────────────────────────────────────
  // Balance Sheet
  // ─────────────────────────────────────────────
  @Get('balance-sheet')
  async getBalanceSheet(@Query() query: BalanceSheetQueryDto) {
    const range = await this.reportsService.resolveDateRange(
      query.fromDate,
      query.toDate,
      query.fiscalPeriodId,
    );
    this.assertDateRange(range.fromDate, range.toDate);

    try {
      return await this.balanceSheetService.getBalanceSheet(
        range.fromDate,
        range.toDate,
      );
    } catch (err) {
      throw new InternalServerErrorException((err as Error).message);
    }
  }

  // ─────────────────────────────────────────────
  // Shared Endpoints
  // ─────────────────────────────────────────────
  @Get('active-fiscal-period')
  async getActiveFiscalPeriod() {
    try {
      const data = await this.reportsService.getActiveFiscalPeriod();
      return { success: true, data };
    } catch (err) {
      throw new InternalServerErrorException((err as Error).message);
    }
  }

  @Get('account-groups')
  async getAccountGroups() {
    try {
      const data = await this.reportsService.getAccountGroups();
      return { success: true, data };
    } catch (err) {
      throw new InternalServerErrorException((err as Error).message);
    }
  }

  private assertDateRange(fromDate: string, toDate: string) {
    if (new Date(fromDate) > new Date(toDate)) {
      throw new BadRequestException('fromDate cannot be greater than toDate');
    }
  }
}