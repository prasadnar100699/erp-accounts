// src/modules/accounting/payables/controllers/exoneration-payment.controller.ts
import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseIntPipe,
  Post,
  Req,
} from '@nestjs/common';
import { Request } from 'express';
import { ExonerationPaymentService } from '../services/exoneration-payment.service';
import { BookExonerationExpenseDto } from '../dto/exoneration/book-exoneration-expense.dto';
import { CreateExonerationPaymentDto } from '../dto/exoneration/create-exoneration-payment.dto';

type AuthRequest = Request & {
  user?: { id: number; company_key?: number };
};

@Controller('exoneration-payments')
export class ExonerationPaymentController {
  constructor(private readonly service: ExonerationPaymentService) {}

  @Post('book-expense')
  async bookExpense(
    @Body() dto: BookExonerationExpenseDto,
    @Req() req: AuthRequest,
  ) {
    return this.service.bookExpense(dto, req.user?.id ?? 1);
  }

  @Post()
  async createPayment(
    @Body() dto: CreateExonerationPaymentDto,
    @Req() req: AuthRequest,
  ) {
    return this.service.createPayment(dto, req.user?.id ?? 1);
  }

  @Get('details/:exonerationId')
  async getExonerationDetails(
    @Param('exonerationId', ParseIntPipe) exonerationId: number,
  ) {
    return this.service.getExonerationDetails(exonerationId);
  }

  @Get('check/:exonerationId')
  async checkPaymentExists(
    @Param('exonerationId', ParseIntPipe) exonerationId: number,
  ) {
    return this.service.checkPaymentExists(exonerationId);
  }

  @Get(':paymentId')
  async getPayment(@Param('paymentId', ParseIntPipe) paymentId: number) {
    return this.service.getPayment(paymentId);
  }

  @Get(':paymentId/pdf')
  @Header('Content-Type', 'application/pdf')
  async downloadVoucherPdf(
    @Param('paymentId', ParseIntPipe) paymentId: number,
  ) {
    return this.service.generatePaymentVoucherPdf(paymentId);
  }
}
