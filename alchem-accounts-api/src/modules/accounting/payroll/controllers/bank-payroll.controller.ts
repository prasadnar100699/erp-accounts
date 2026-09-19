// src/modules/accounting/payroll/controllers/bank-payroll.controller.ts
import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  ParseIntPipe,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { BankPayrollService } from '../services/bank-payroll.service';

interface BankPayrollCurrentUser {
  id: number;
  name: string;
}

@Controller('payroll/bank')
export class BankPayrollController {
  constructor(private readonly bankPayrollService: BankPayrollService) {}

  @Get()
  getBankEntries(
    @Query('search') search?: string,
    @Query('status') status?: string,
    @Query('companyKey') companyKey?: string,
  ) {
    return this.bankPayrollService.getBankEntries(
      search,
      status,
      companyKey ? Number(companyKey) : undefined,
    );
  }

  @Get('periods')
  getBankPeriods(@Query('companyKey') companyKey?: string) {
    return this.bankPayrollService.getBankPeriodsSummary(
      companyKey ? Number(companyKey) : undefined,
    );
  }

  @Get(':salaryId/preview')
  getPreview(
    @Param('salaryId', ParseIntPipe) salaryId: number,
    @Query('companyKey') companyKey?: string,
  ) {
    return this.bankPayrollService.getPreview(
      salaryId,
      companyKey ? Number(companyKey) : undefined,
    );
  }

  @Post(':salaryId/pay')
  pay(
    @Param('salaryId', ParseIntPipe) salaryId: number,
    @Req() req: Request,
    @Body() body: Record<string, any> = {}, // never null
    @Query('companyKey') companyKey?: string,
  ) {
    const currentUser = this.extractCurrentUser(req);
    return this.bankPayrollService.createBankPayrollPayment(
      salaryId,
      companyKey ? Number(companyKey) : undefined,
      currentUser.name,
      body,
    );
  }

  private extractCurrentUser(req: Request): BankPayrollCurrentUser {
    const user = (
      req as Request & {
        user?: { id?: number; userId?: number; name?: string; fullName?: string };
      }
    ).user;
    return {
      id: user?.id ?? user?.userId ?? 0,
      name: user?.name ?? user?.fullName ?? 'Unknown',
    };
  }
}