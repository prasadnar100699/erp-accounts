import {
  Controller,
  Get,
  InternalServerErrorException,
  Query,
} from '@nestjs/common';

import { CashFlowService } from '../services/cash-flow.service';
import { ReportsService } from '../services/reports.service';
import { CashFlowQueryDto } from '../dto/cash-flow.dto';

@Controller('cash-flow')
export class CashFlowController {
  constructor(
    private readonly cashFlowService: CashFlowService,
    private readonly reportsService: ReportsService,
  ) {}

  @Get('test')
  test() {
    return { message: '✅ Cash Flow router is WORKING!' };
  }

  @Get()
  async getCashFlow(@Query() query: CashFlowQueryDto) {
    const range = await this.reportsService.resolveDateRange(
      query.fromDate,
      query.toDate,
      query.fiscalPeriodId,
    );

    try {
      const data = await this.cashFlowService.generateCashFlow(
        range.fromDate,
        range.toDate,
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