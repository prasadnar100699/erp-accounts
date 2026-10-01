// src/modules/accounting/reports/controllers/cash-flow.controller.ts

import {
  BadRequestException,
  Controller,
  Get,
  HttpException,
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
    return {
      message: '✅ Cash Flow router is WORKING!',
    };
  }

  @Get()
  async getCashFlow(
    @Query() query: CashFlowQueryDto,
  ) {
    const range =
      await this.reportsService.resolveDateRange(
        query.fromDate,
        query.toDate,
        query.fiscalPeriodId,
      );

    if (
      new Date(range.fromDate) >
      new Date(range.toDate)
    ) {
      throw new BadRequestException(
        'fromDate cannot be greater than toDate',
      );
    }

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
      if (err instanceof HttpException) {
        throw err;
      }

      throw new InternalServerErrorException(
        (err as Error).message,
      );
    }
  }

  /**
   * Returns the current fiscal period.
   *
   * Used by the frontend to initialise the
   * Cash Flow report without manually calculating
   * dates.
   */
  @Get('active-fiscal-period')
  async getActiveFiscalPeriod() {
    try {
      const data =
        await this.reportsService.getActiveFiscalPeriod();

      return {
        success: true,
        data,
      };
    } catch (err) {
      throw new InternalServerErrorException(
        (err as Error).message,
      );
    }
  }
}