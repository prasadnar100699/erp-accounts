import {
  BadRequestException,
  Controller,
  Get,
  InternalServerErrorException,
  Query,
} from '@nestjs/common';

import { BalanceSheetService } from '../services/balance-sheet.service';
import { ReportsService } from '../services/reports.service';
import { BalanceSheetQueryDto } from '../dto/balance-sheet.dto';

@Controller('balance-sheet')
export class BalanceSheetController {
  constructor(
    private readonly balanceSheetService: BalanceSheetService,
    private readonly reportsService: ReportsService,
  ) {}

  @Get('test')
  test() {
    return { message: '✅ Balance Sheet router is WORKING!' };
  }

  @Get()
  async getBalanceSheet(@Query() query: BalanceSheetQueryDto) {
    const range = await this.reportsService.resolveDateRange(
      query.fromDate,
      query.toDate,
      query.fiscalPeriodId,
    );

    if (new Date(range.fromDate) > new Date(range.toDate)) {
      throw new BadRequestException('from_date cannot be greater than to_date');
    }

    try {
      const data = await this.balanceSheetService.getBalanceSheet(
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