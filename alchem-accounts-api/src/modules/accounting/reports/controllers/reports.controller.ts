import {
  BadRequestException,
  Controller,
  Get,
  InternalServerErrorException,
  Query,
} from '@nestjs/common';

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
  async getTrialBalance(@Query() query: TrialBalanceQueryDto) {
    const range = await this.reportsService.resolveDateRange(
      query.fromDate,
      query.toDate,
      query.fiscalPeriodId,
    );

    return await this.trialBalanceService.getTrialBalance(
      range.fromDate,
      range.toDate,
      query.includeZeroBalance,
    );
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
  async getCashFlow(@Query() query: CashFlowQueryDto) {
    const range = await this.reportsService.resolveDateRange(
      query.fromDate,
      query.toDate,
      query.fiscalPeriodId,
    );
    this.assertDateRange(range.fromDate, range.toDate);

    try {
      return await this.cashFlowService.generateCashFlow(
        range.fromDate,
        range.toDate,
      );
    } catch (err) {
      throw new InternalServerErrorException((err as Error).message);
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