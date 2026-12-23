import {
  Controller,
  Body,
  Get,
  Post,
  Param,
  Query,
  ParseIntPipe,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { SalarySyncService } from '../services/salary-sync.service';

@Controller('payroll')
export class PayrollController {
  constructor(private readonly salarySyncService: SalarySyncService) {}

  @Get('periods')
  getPendingPeriods(@Query('companyKey') companyKey?: string) {
    return this.salarySyncService.getPendingPeriods(
      companyKey ? Number(companyKey) : undefined,
    );
  }

  @Get('period/:year/:month')
    getPendingByPeriod(
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
    @Query('onlineOnly') onlineOnly?: string,
    @Query('companyKey') companyKey?: string,
    @Query('search') search?: string,
    @Query('mode') mode?: string,
    @Query('status') status?: string,
    ) {
    return this.salarySyncService.getPendingByPeriod(
        month,
        year,
        onlineOnly === 'true',
        companyKey ? Number(companyKey) : undefined,
        search,
        mode,
        status,
    );
    }

  @Get('period/:year/:month/preview')
  getPeriodPreview(
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
    @Query('onlineOnly') onlineOnly?: string,
    @Query('companyKey') companyKey?: string,
  ) {
    return this.salarySyncService.getPeriodPreview(
      month,
      year,
      onlineOnly === 'true',
      companyKey ? Number(companyKey) : undefined,
    );
  }

  @Post('period/:year/:month/accrue')
  accruePeriod(
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
    @Query('onlineOnly') onlineOnly?: string,
    @Query('companyKey') companyKey?: string,
  ) {
    return this.salarySyncService.syncPendingAccrualsForPeriod(
      month,
      year,
      onlineOnly === 'true',
      companyKey ? Number(companyKey) : undefined,
    );
  }

  @Get(':salaryId/preview')
  getPreview(
    @Param('salaryId', ParseIntPipe) salaryId: number,
    @Query('companyKey') companyKey?: string,
  ) {
    return this.salarySyncService.getAccountingPreview(
      salaryId,
      companyKey ? Number(companyKey) : undefined,
    );
  }

  @Post(':salaryId/accrue')
  accrue(
    @Param('salaryId', ParseIntPipe) salaryId: number,
    @Query('companyKey') companyKey?: string,
  ) {
    return this.salarySyncService.syncAccrual(
      salaryId,
      companyKey ? Number(companyKey) : undefined,
    );
  }

  @Post('period/:year/:month/pay-bank')
  payBankPeriod(
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
    @Body() body: Record<string, any> = {},
    @Query('companyKey') companyKey?: string,
    @Req() req?: Request,
  ) {
    const paidBy =
      (req as any)?.user?.name ||
      (req as any)?.user?.fullName ||
      'system';
    return this.salarySyncService.payBankForPeriod(
      month,
      year,
      companyKey ? Number(companyKey) : undefined,
      paidBy,
      body,
    );
  }

  @Get('period/:year/:month/pay-bank/preview')
  getBankPaymentPreview(
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
    @Query('companyKey') companyKey?: string,
    @Query('bankAccountId') bankAccountId?: string,
  ) {
    return this.salarySyncService.getBankPaymentPreview(
      month,
      year,
      companyKey ? Number(companyKey) : undefined,
      bankAccountId ? Number(bankAccountId) : undefined,
    );
  }

  @Get('period/:year/:month/pay-cash/preview')
  async getCashPaymentPreview(
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
    @Query('companyKey') companyKey?: string,
    @Query('cashAccountId') cashAccountId?: string, // optional — mapping resolves Cash-in-Hand
  ) {
    return this.salarySyncService.getCashPaymentPreview(
      month,
      year,
      companyKey ? Number(companyKey) : undefined,
      cashAccountId ? Number(cashAccountId) : undefined,
    );
  }

  @Post('period/:year/:month/pay-cash')
  async payCashPeriod(
    @Param('year', ParseIntPipe) year: number,
    @Param('month', ParseIntPipe) month: number,
    @Body() body: Record<string, any> = {},
    @Req() req?: any,
    @Query('companyKey') companyKey?: string,
  ) {
    const paidBy =
      req?.user?.full_name || req?.user?.username || req?.user?.email || undefined;
    return this.salarySyncService.payCashForPeriod(
      month,
      year,
      companyKey ? Number(companyKey) : undefined,
      paidBy,
      body, // cashAccountId optional in body
    );
  }
}