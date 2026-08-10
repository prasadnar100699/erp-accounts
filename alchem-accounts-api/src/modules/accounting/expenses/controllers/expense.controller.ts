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
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';

import { ExpenseAccountingService, CurrentUser } from '../services/expense-accounting.service';
import { BookExpenseDto } from '../dto/book-expense.dto';
import { BookExpenseResponseDto } from '../dto/book-expense-response.dto';

@Controller('accounting/expenses')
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

  private extractCurrentUser(req: Request): CurrentUser {
    const user = (
      req as Request & { user?: { id?: number; userId?: number; name?: string; fullName?: string } }
    ).user;

    return {
      id: user?.id ?? user?.userId ?? 0,
      name: user?.name ?? user?.fullName ?? 'Unknown',
    };
  }
}