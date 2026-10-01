// src/modules/accounting/reports/controllers/profit-loss.controller.ts
import {
  BadRequestException,
  Controller,
  Get,
  HttpException,
  InternalServerErrorException,
  Query,
} from '@nestjs/common';

import { ProfitLossService } from '../services/profit-loss.service';
import { ReportsService } from '../services/reports.service';
import { ProfitLossQueryDto } from '../dto/profit-loss.dto';

@Controller('profit-loss')
export class ProfitLossController {
  constructor(
    private readonly profitLossService: ProfitLossService,
    private readonly reportsService: ReportsService,
  ) {}

  @Get('test')
  test() {
    return { message: '✅ Profit & Loss router is WORKING!' };
  }

  @Get()
  async getProfitLoss(@Query() q: ProfitLossQueryDto) {
    const range = await this.reportsService.resolveDateRange(
      q.fromDate,
      q.toDate,
      q.fiscalPeriodId,
    );

    if (new Date(range.fromDate) > new Date(range.toDate)) {
      throw new BadRequestException('fromDate cannot be greater than toDate');
    }

    try {
      const data = await this.profitLossService.getProfitLoss(range.fromDate, range.toDate, {
        section: q.section,
        groupId: q.groupId,
        search: q.search,
        view: q.view,
        includeZeroBalance: q.includeZeroBalance,
        compare: q.compare,
      });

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
      if (err instanceof HttpException) throw err;
      throw new InternalServerErrorException((err as Error).message);
    }
  }

  @Get('filter-options')
  async getFilterOptions() {
    try {
      const data = await this.reportsService.getProfitLossFilterOptions();
      return { success: true, data };
    } catch (err) {
      throw new InternalServerErrorException((err as Error).message);
    }
  }

  @Get('active-fiscal-period')
  async getActiveFiscalPeriod() {
    try {
      const data = await this.reportsService.getActiveFiscalPeriod();
      return { success: true, data };
    } catch (err) {
      throw new InternalServerErrorException((err as Error).message);
    }
  }
}