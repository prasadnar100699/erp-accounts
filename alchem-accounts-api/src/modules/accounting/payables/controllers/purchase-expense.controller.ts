// controllers/purchase-expense.controller.ts
import { Controller, Get, Param, ParseIntPipe, Query, Req } from '@nestjs/common';
import { PurchaseExpenseService } from '../services/purchase-expense.service';


@Controller('purchase-expenses')
export class PurchaseExpenseController {
  constructor(private readonly service: PurchaseExpenseService) {}

  @Get()
  async getList(@Req() req: any, @Query('company_key') companyKey?: string) {
    const key = companyKey
      ? Number(companyKey)
      : req.user?.company_key
        ? Number(req.user.company_key)
        : undefined;
    return this.service.getList(key);
  }
  
  @Get('cash')
  async getCashList(@Req() req: any, @Query('company_key') companyKey?: string) {
    const key = companyKey
      ? Number(companyKey)
      : req.user?.company_key
        ? Number(req.user.company_key)
        : undefined;
    return this.service.getCashList(key);
  }

  @Get(':expenseId')
  async getDetail(@Param('expenseId', ParseIntPipe) expenseId: number) {
    return this.service.getDetail(expenseId);
  }
}