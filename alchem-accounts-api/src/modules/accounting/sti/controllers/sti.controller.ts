import {
  Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe,
  Post, Query, Req, UsePipes, ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { ExpenseAccountingService, CurrentUser } from '../services/sti-accounting.service';
import { CreateCashierStiVoucherDto } from '../dto/create-cashier-sti-voucher.dto';

@Controller('accounting/sti')
export class ExpenseController {
  constructor(private readonly expenseAccountingService: ExpenseAccountingService) {}

  @Get('groups')
  async getPaidCashierGroups(
    @Query('search') search?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.expenseAccountingService.getMergedStiGroups({
      search, fromDate, toDate,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 100,
    });
  }

  @Get('groups/:groupId')
  async getPaidCashierGroupDetail(@Param('groupId', ParseIntPipe) groupId: number) {
    return this.expenseAccountingService.getMergedStiGroupDetail(groupId);
  }

  @Post('groups/:groupId/cash-payment-voucher')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async createCashierGroupVoucher(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Body() dto: CreateCashierStiVoucherDto,
    @Req() req: Request,
  ) {
    return this.expenseAccountingService.createCashierGroupVoucher(
      groupId, dto, this.extractCurrentUser(req),
    );
  }

  private extractCurrentUser(req: Request): CurrentUser {
    const user = (req as Request & {
      user?: { id?: number; userId?: number; name?: string; fullName?: string };
    }).user;
    return { id: user?.id ?? user?.userId ?? 0, name: user?.name ?? user?.fullName ?? 'Unknown' };
  }
}
