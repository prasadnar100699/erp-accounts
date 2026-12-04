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
  Patch,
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
import {
  CreateStiGroupDto,
  PostStiGroupJournalDto,
  UpdateStiGroupItemDto,
} from '../dto/sti-group-workflow.dto';
import { CreateStiGroupPaymentDto } from '../dto/sti-group-payment.dto';
import { StiGroupWorkflowService } from '../services/sti-group-workflow.service';

@Controller('accounting/sti')
export class ExpenseController {
  constructor(
    private readonly expenseAccountingService: ExpenseAccountingService,
    private readonly stiGroupWorkflowService: StiGroupWorkflowService,
  ) {}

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
  async postGroupJournal(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Body() dto: PostStiGroupJournalDto,
    @Req() req: Request,
  ) {
    return this.stiGroupWorkflowService.postGroupJournal(
      groupId,
      dto,
      this.extractCurrentUser(req),
    );
  }

  @Get('available-for-grouping')
  async availableForGrouping(
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.stiGroupWorkflowService.availableForGrouping({
      search,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 100,
    });
  }

  @Post('groups')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async createGroup(@Body() dto: CreateStiGroupDto) {
    return this.stiGroupWorkflowService.createGroup(dto);
  }

  @Patch('groups/:groupId/items/:itemId')
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async updateGroupItem(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Param('itemId', ParseIntPipe) itemId: number,
    @Body() dto: UpdateStiGroupItemDto,
  ) {
    return this.stiGroupWorkflowService.updateGroupItem(groupId, itemId, dto.amount);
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

  @Post('groups/:groupId/payment')
  @HttpCode(HttpStatus.OK)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  async createGroupPayment(
    @Param('groupId', ParseIntPipe) groupId: number,
    @Body() dto: CreateStiGroupPaymentDto,
    @Req() req: Request,
  ) {
    return this.stiGroupWorkflowService.createGroupPayment(
      groupId,
      dto,
      this.extractCurrentUser(req),
    );
  }
}