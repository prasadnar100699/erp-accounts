// dmc.controller.ts
import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  ParseIntPipe,
  Query,
  Req,
  Header,
  UseGuards,
  ValidationPipe,
} from '@nestjs/common';
import { DmcService } from '../services/dmc.service';
import { BookDmcExpenseDto } from '../dto/dmc/book-dmc-expense.dto';
import { AllocateDmcCashDto } from '../dto/dmc/allocate-dmc-cash.dto';
import { CreateDmcCashPaymentDto } from '../dto/dmc/create-dmc-cash-payment.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { requireUserKey } from '../../../../common/utils/user-key.util';
import { DmcFilterDto } from '../dto/filters/dmc-filter.dto';

const resolveCompanyKey = (req: any, companyKey?: string): number | undefined =>
  companyKey
    ? Number(companyKey)
    : req.user?.company_key
      ? Number(req.user.company_key)
      : undefined;

@Controller('dmcs')
export class DmcController {
  constructor(private readonly service: DmcService) {}

  @Get()
  async getList(
    @Req() req: any,
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    filters: DmcFilterDto,
  ) {
    return this.service.getList(
      resolveCompanyKey(req, filters.company_key),
      filters,
    );
  }

  // Static paths BEFORE :dmcId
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
    filters: DmcFilterDto,
  ) {
    const all = await this.service.getList(
      resolveCompanyKey(req, filters.company_key),
      filters,
    );
    return all.filter(
      (r) => String(r.modeOfPayment ?? '').trim().toUpperCase() === 'CASH',
    );
  }

  @Post('book-expense')
  async bookExpense(@Body() dto: BookDmcExpenseDto, @Req() req: any) {
    return this.service.bookExpense(dto, req.user?.id ?? 1);
  }

  @Post('allocate-cash')
  async allocateCash(@Body() dto: AllocateDmcCashDto, @Req() req: any) {
    return this.service.allocateCash(dto, req.user?.id ?? 1);
  }

  @Get(':dmcId/payment-check')
  async paymentCheck(@Param('dmcId', ParseIntPipe) dmcId: number) {
    return this.service.checkPaymentExists(dmcId);
  }

  @Get(':dmcId/voucher/pdf')
  @Header('Content-Type', 'application/pdf')
  async voucherPdf(@Param('dmcId', ParseIntPipe) dmcId: number) {
    return this.service.generateVoucherPdf(dmcId);
  }

  @Get(':dmcId')
  async getDetail(@Param('dmcId', ParseIntPipe) dmcId: number) {
    return this.service.getDetail(dmcId);
  }

  @Post('cash-paid')
  @UseGuards(JwtAuthGuard)
  async createCashPayment(@Body() dto: CreateDmcCashPaymentDto, @Req() req: any) {
    return this.service.createCashPayment(dto, requireUserKey(req.user));
  }

  @Get(':dmcId/reimbursement-preview')
  async reimbursementPreview(@Param('dmcId', ParseIntPipe) dmcId: number) {
    return this.service.getReimbursementPreview(dmcId);
  }
}