// controllers/purchase-expense.controller.ts
import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Req,
  ValidationPipe,
} from '@nestjs/common';
import { PurchaseExpenseService } from '../services/purchase-expense.service';
import { PurchaseExpenseFilterDto } from '../dto/filters/purchase-expense-filter.dto';
import { ExpenseAttributeFilterDto } from '../dto/filters/expense-attribute-filter.dto';

const resolveCompanyKey = (req: any, companyKey?: string): number | undefined =>
  companyKey
    ? Number(companyKey)
    : req.user?.company_key
      ? Number(req.user.company_key)
      : undefined;

@Controller('purchase-expenses')
export class PurchaseExpenseController {
  constructor(private readonly service: PurchaseExpenseService) {}

  @Get()
  async getList(
    @Req() req: any,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    filters: PurchaseExpenseFilterDto,
  ) {
    return this.service.getList(
      resolveCompanyKey(req, filters.company_key),
      filters,
    );
  }

  // Static paths BEFORE :expenseId
  @Get('filter-options')
  async getFilterOptions(
    @Req() req: any,
    @Query('company_key') companyKey?: string,
  ) {
    return this.service.getFilterOptions(resolveCompanyKey(req, companyKey));
  }

  @Get('cash')
  async getCashList(
    @Req() req: any,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    filters: ExpenseAttributeFilterDto,
  ) {
    return this.service.getCashList(
      resolveCompanyKey(req, filters.company_key),
      filters,
    );
  }

  @Get(':expenseId')
  async getDetail(@Param('expenseId', ParseIntPipe) expenseId: number) {
    return this.service.getDetail(expenseId);
  }
}
