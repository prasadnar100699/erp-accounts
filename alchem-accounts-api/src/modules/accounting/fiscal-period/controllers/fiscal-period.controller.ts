import {
  Controller,
  Get,
  Post,
  Param,
  Body,
  ParseIntPipe,
} from '@nestjs/common';

import { FiscalPeriodService } from '../services/fiscal-period.service';

@Controller('/api/v1/fiscal-periods')
export class FiscalPeriodController {
  constructor(
    private readonly fiscalPeriodService: FiscalPeriodService,
  ) {}

  /**
   * Get all fiscal periods
   * GET /api/v1/fiscal-periods
   */
  @Get()
  async getAllFiscalPeriods() {
    return this.fiscalPeriodService.getAllFiscalPeriods();
  }

  /**
   * Get current fiscal period
   * GET /api/v1/fiscal-periods/current
   */
  @Get('current')
  async getCurrentFiscalPeriod() {
    return this.fiscalPeriodService.getCurrentFiscalPeriod();
  }

  /**
   * Get fiscal period by id
   * GET /api/v1/fiscal-periods/:id
   */
  @Get(':id')
  async getFiscalPeriodById(
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.fiscalPeriodService.getFiscalPeriodById(id);
  }

  /**
   * Create Fiscal Period
   * POST /api/v1/fiscal-periods
   */
  @Post()
  async createFiscalPeriod(
    @Body()
    body: {
      company_key: number;
      year: number;
      start_date: string;
      end_date: string;
      period_name: string;
    },
  ) {
    return this.fiscalPeriodService.createFiscalPeriod(body);
  }

  /**
   * Close Fiscal Period
   * POST /api/v1/fiscal-periods/:id/close
   */
  @Post(':id/close')
  async closeFiscalPeriod(
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.fiscalPeriodService.closeFiscalPeriod(id);

    return {
      success: true,
      message: 'Fiscal period closed successfully.',
    };
  }

  /**
   * Reopen Fiscal Period
   * POST /api/v1/fiscal-periods/:id/reopen
   */
  @Post(':id/reopen')
  async reopenFiscalPeriod(
    @Param('id', ParseIntPipe) id: number,
  ) {
    await this.fiscalPeriodService.reopenFiscalPeriod(id);

    return {
      success: true,
      message: 'Fiscal period reopened successfully.',
    };
  }

  /**
   * Set Current Fiscal Period
   * POST /api/v1/fiscal-periods/current
   */
  @Post('current')
  async setCurrentFiscalPeriod(
    @Body()
    body: {
      fiscal_period_id: number;
    },
  ) {
    await this.fiscalPeriodService.setCurrentFiscalPeriod(
      body.fiscal_period_id,
    );

    return {
      success: true,
      message: 'Current fiscal period updated successfully.',
    };
  }
}