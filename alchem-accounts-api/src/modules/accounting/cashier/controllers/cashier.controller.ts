// src/modules/accounting/cashier/controllers/cashier.controller.ts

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
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';

import { CashierService } from '../services/cashier.service';
import { CashierQueryDto } from '../dto/cashier-query.dto';
import { SiExpenseListResponseDto } from '../dto/si-expense-response.dto';
import { ConfirmPaymentDto } from '../dto/confirm-payment.dto';
import { ConfirmPaymentResponseDto } from '../dto/confirm-payment-response.dto';
import { CashierSummaryResponseDto } from '../dto/cashier-summary-response.dto';
import { SiExpenseDetailResponseDto } from '../dto/si-expense-detail-response.dto';
import { VoucherPrintResponseDto } from '../dto/voucher-print-response.dto';

type UserRequest = Request & { user?: any };

@Controller('cashier')
@UseGuards(JwtAuthGuard)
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
    @Req() req: UserRequest,
  ): Promise<ConfirmPaymentResponseDto> {
    return this.cashierService.confirmPayment(expenseId, dto, req.user);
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
    @Query('direction') direction?: 'IN' | 'OUT',
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.cashierService.getCashPaymentHistory({
      search,
      fromDate,
      toDate,
      sourceType,
      paidBy: cashier ? Number(cashier) : undefined,
      direction,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 50,
    });
  }
}