// src/modules/accounting/expense/controllers/expense.controller.ts
//
// Route assumption (same as CashierController): @Controller('accounting/expenses')
// resolves to POST /accounting/expenses/:expenseId/book, matching the spec's
// path once the app's existing global prefix (e.g. 'api') is applied in main.ts.
//
// Current-user assumption: mirrors CashierController.extractCurrentUser — swap
// for the app's real @CurrentUser() decorator if one exists.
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

import { ExpenseAccountingService, CurrentUser } from '../services/sti-accounting.service';
import { BookExpenseDto } from '../dto/book-sti.dto';
import { BookExpenseResponseDto } from '../dto/book-sti-response.dto';

@Controller('accounting/sti')
export class ExpenseController {
  constructor(private readonly expenseAccountingService: ExpenseAccountingService) {}

  @Post(':expenseId/book')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async bookExpense(
    @Param('expenseId', ParseIntPipe) expenseId: number,
    @Body() dto: BookExpenseDto,
    @Req() req: Request,
  ): Promise<BookExpenseResponseDto> {
    const currentUser = this.extractCurrentUser(req);
    return this.expenseAccountingService.bookExpense(expenseId, dto, currentUser);
  }

  @Post('groups/:groupId/book')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async bookGroup(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Body() dto: BookExpenseDto,
    @Req() req: Request,
  ) {
    return this.expenseAccountingService.bookGroup(
      groupId,
      dto,
      this.extractCurrentUser(req),
    );
  }

  private extractCurrentUser(req: Request): CurrentUser {
    const user = (
      req as Request & { user?: { id?: number; userId?: number; name?: string; fullName?: string } }
    ).user;

    return {
      id: user?.id ?? user?.userId ?? 0,
      name: user?.name ?? user?.fullName ?? 'Unknown',
    };
  }

  @Get('single-paid')
  async getSinglePaidExpenses(
    @Query('search') search?: string,
    @Query('clientId') clientId?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.expenseAccountingService.getSinglePaidExpenses({
      search,
      clientId,
      fromDate,
      toDate,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 100,
    });
  }

  @Get('groups')
  async getMergedStiGroups(
    @Query('search') search?: string,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.expenseAccountingService.getMergedStiGroups({
      search,
      fromDate,
      toDate,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 100,
    });
  }

  @Get('groups/:groupId')
  async getMergedStiGroupDetail(
    @Param('groupId', ParseIntPipe) groupId: number,
  ) {
    return this.expenseAccountingService.getMergedStiGroupDetail(groupId);
  }
}