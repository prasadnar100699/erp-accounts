// src/modules/accounting/payables/controllers/purchase-expense-payment.controller.ts
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
  ValidationPipe,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request } from 'express';
import { PurchaseExpensePaymentService } from '../services/purchase-expense-payment.service';
import { CreatePurchaseExpensePaymentDto } from '../dto/purchase-expense/create-purchase-expense-payment.dto';
import { CreateInternationalPurchaseExpensePaymentDto } from '../dto/purchase-expense/create-international-purchase-expense-payment.dto';
import { ConfirmPurchaseExpensePaymentDto } from '../dto/purchase-expense/confirm-purchase-expense-payment.dto';
import { CreateCashPurchaseExpensePaymentDto } from '../dto/purchase-expense/create-cash-purchase-expense-payment.dto';
import { AllocateCashPaymentDto } from '../dto/purchase-expense/allocate-cash-payment.dto';
import { BookPurchaseExpenseDto } from '../dto/purchase-expense/book-purchase-expense.dto';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { requireUserKey } from '../../../../common/utils/user-key.util';
import { CashAllocationFilterDto } from '../dto/filters/cash-allocation-filter.dto';


type AuthRequest = Request & {
  user?: { id: number; company_key?: number };
};

@Controller('purchase-expense-payments')
export class PurchaseExpensePaymentController {
  constructor(private readonly service: PurchaseExpensePaymentService) {}

  @Post()
  async createPayment(
    @Body() dto: CreatePurchaseExpensePaymentDto,
    @Req() req: AuthRequest,
  ) {
    return this.service.createPayment(dto.expense_id, dto, req.user?.id ?? 1);
  }

  @Post('book-expense')
  async bookExpense(@Body() dto: BookPurchaseExpenseDto, @Req() req: AuthRequest) {
    return this.service.bookExpense(dto, req.user?.id ?? 1);
  }

  @Post('cash')
  @UseGuards(JwtAuthGuard)
  async createCashPayment(
    @Body() dto: CreateCashPurchaseExpensePaymentDto,
    @Req() req: AuthRequest,
  ) {
    return this.service.createCashPayment(dto, requireUserKey(req.user));
  }

  @Post(':expenseId/create-international-payment')
  async createInternationalPayment(
    @Param('expenseId', ParseIntPipe) expenseId: number,
    @Body() dto: CreateInternationalPurchaseExpensePaymentDto,
    @Req() req: AuthRequest,
  ) {
    return this.service.createInternationalPayment(expenseId, dto, req.user?.id ?? 1);
  }

  @Get('check/:expenseId')
  async checkPaymentExists(@Param('expenseId', ParseIntPipe) expenseId: number) {
    return this.service.checkPaymentExists(expenseId);
  }

  @Get('cash/pending-allocation')
  async getPendingCashAllocations(
    @Query(new ValidationPipe({ transform: true, whitelist: true }))
    filters: CashAllocationFilterDto,
  ) {
    return this.service.getPendingCashAllocations(
      filters.company_key ? Number(filters.company_key) : undefined,
      filters,
    );
  }

  @Get(':paymentId')
  async getPayment(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.service.getPayment(paymentId);
  }

  @Post(':paymentId/allocate')
  async allocateCashPayment(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Body() dto: AllocateCashPaymentDto,
    @Req() req: AuthRequest,
  ) {
    return this.service.allocateCashPayment(paymentId, dto, req.user?.id ?? 1);
  }

  @Get(':paymentId/pdf')
  @Header('Content-Type', 'application/pdf')
  async downloadVoucherPdf(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.service.generatePaymentVoucherPdf(paymentId);
  }

  @Post(':paymentId/generate-bank-slip')
  async generateBankSlip(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.service.generateBankSlip(paymentId);
  }

  @Get(':paymentId/bank-slip')
  @Header('Content-Type', 'application/pdf')
  async downloadBankSlip(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.service.downloadBankSlip(paymentId);
  }

  @Post(':paymentId/confirm-payment')
  @UseInterceptors(FileInterceptor('payment_proof'))
  async confirmPayment(
    @Param('paymentId', ParseIntPipe) paymentId: number,
    @Body() dto: ConfirmPurchaseExpensePaymentDto,
    @UploadedFile() paymentProof: Express.Multer.File,
    @Req() req: AuthRequest,
  ) {
    return this.service.confirmPayment(paymentId, dto, paymentProof, req.user?.id ?? 1);
  }

  @Post(':paymentId/regenerate-bank-slip')
  async regenerateBankSlip(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.service.regenerateBankSlip(paymentId);
  }

}