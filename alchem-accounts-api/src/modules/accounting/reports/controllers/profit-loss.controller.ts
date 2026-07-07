import {
  BadRequestException,
  Controller,
  Get,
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
  async getProfitLoss(@Query() query: ProfitLossQueryDto) {
    const range = await this.reportsService.resolveDateRange(
      query.fromDate,
      query.toDate,
      query.fiscalPeriodId,
    );

    if (new Date(range.fromDate) > new Date(range.toDate)) {
      throw new BadRequestException('from_date cannot be greater than to_date');
    }

    try {
      const data = await this.profitLossService.getProfitLoss(
        range.fromDate,
        range.toDate,
      );
      return {
        success: true,
        data,
        fiscalPeriod: {
          id: range.fiscalPeriodId,
          name: range.fiscalName,
          fromDate: range.fromDate,
          toDate: range.toDate,
        },
      };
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