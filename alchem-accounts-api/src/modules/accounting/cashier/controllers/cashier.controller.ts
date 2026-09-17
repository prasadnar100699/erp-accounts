// src/modules/accounting/cashier/controllers/cashier.controller.ts
//
// Route assumption: this file declares @Controller('cashier'), which
// resolves to GET /cashier/si-expenses and POST /cashier/si-expenses/:id/confirm.
// To match the spec's exact paths (prefixed with /api/v1) this assumes a
// global prefix of 'api/v1' is already applied in main.ts.
//
// Current-user assumption: this assumes an auth guard (JWT) already runs
// globally or is applied elsewhere and populates `req.user` with at least
// an id and a display name. Adjust `extractCurrentUser` below to match
// your actual JWT payload shape / auth decorator if it differs.

import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';

import { CashierService, CurrentUser } from '../services/cashier.service';
import { CashierQueryDto } from '../dto/cashier-query.dto';
import { SiExpenseListResponseDto } from '../dto/si-expense-response.dto';
import { ConfirmPaymentDto } from '../dto/confirm-payment.dto';
import { ConfirmPaymentResponseDto } from '../dto/confirm-payment-response.dto';
import { CashierSummaryResponseDto } from '../dto/cashier-summary-response.dto';
import { SiExpenseDetailResponseDto } from '../dto/si-expense-detail-response.dto';
import { VoucherPrintResponseDto } from '../dto/voucher-print-response.dto';

@Controller('cashier')
export class CashierController {
  constructor(private readonly cashierService: CashierService) {}

  @Get('si-expenses')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getSiExpenses(@Query() query: CashierQueryDto): Promise<SiExpenseListResponseDto> {
    return this.cashierService.getSiExpenses(query);
  }

  @Post('si-expenses/:expenseId/confirm')
  @HttpCode(HttpStatus.CREATED)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async confirmPayment(
    @Param('expenseId', ParseIntPipe) expenseId: number,
    @Body() dto: ConfirmPaymentDto,
    @Req() req: Request,
  ): Promise<ConfirmPaymentResponseDto> {
    const currentUser = this.extractCurrentUser(req);
    return this.cashierService.confirmPayment(expenseId, dto, currentUser);
  }

  // TODO: replace with the app's actual current-user decorator/shape if one
  // already exists (e.g. @CurrentUser() from a shared auth module).
  private extractCurrentUser(req: Request): CurrentUser {
    const user = (req as Request & { user?: { id?: number; userId?: number; name?: string; fullName?: string } }).user;

    return {
      id: user?.id ?? user?.userId ?? 0,
      name: user?.name ?? user?.fullName ?? 'Unknown',
    };
  }

  @Get('summary')
  async getSummary(): Promise<CashierSummaryResponseDto> {
    return this.cashierService.getSummary();
  }

  @Get('si-expenses/paid')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getPaidSiExpenses(
    @Query() query: CashierQueryDto,
  ): Promise<SiExpenseListResponseDto> {
    return this.cashierService.getPaidSiExpenses(query);
  }

  @Get('si-expenses/paid/:expenseId')
  async getPaidExpenseDetail(
    @Param('expenseId', ParseIntPipe) expenseId: number,
  ): Promise<SiExpenseDetailResponseDto> {
    return this.cashierService.getExpenseDetail(expenseId);
  }

  @Get('si-expenses/paid/:expenseId/vouchers/:auditId/print')
  async getVoucherPrint(
    @Param('expenseId', ParseIntPipe) expenseId: number,
    @Param('auditId', ParseIntPipe) auditId: number,
  ): Promise<VoucherPrintResponseDto> {
    return this.cashierService.getVoucherPrintData(expenseId, auditId);
  }

  // cashier.controller.ts
  @Get('payment-history')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async getPaymentHistory(
    @Query('search') search?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('sourceType') sourceType?: string,
    @Query('cashier') cashier?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.cashierService.getCashPaymentHistory({
      search,
      fromDate,
      toDate,
      sourceType,
      cashier,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
  }
}