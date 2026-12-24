import {
  Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Query, Req, UseGuards, UsePipes, ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { CreditNoteRefundService } from '../services/credit-note-refund.service';
import { CreateCreditNotePaymentVoucherDto, CreditNoteRefundListQueryDto } from '../dto/credit-note-refund.dto';

@Controller('cashier/credit-note-refunds')
@UseGuards(JwtAuthGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class CreditNoteRefundController {
  constructor(private readonly service: CreditNoteRefundService) {}

  @Get()
  list(@Query() q: CreditNoteRefundListQueryDto) {
    return this.service.list(q);
  }

  @Get('accounts/direct-payment-requests')
  listDirectPaymentRequests() {
    return this.service.listDirectPaymentRequests();
  }

  @Get('accounts/direct-payment-requests/:id/review')
  getDirectPaymentRequestReview(@Param('id', ParseIntPipe) id: number) {
    return this.service.getDirectPaymentRequestReview(id);
  }

  @Patch('accounts/direct-payment-requests/:id/payment-details')
  updateDirectPaymentRequestDetails(@Param('id', ParseIntPipe) id: number, @Body() body: any, @Req() req: Request & { user?: any }) {
    return this.service.updateDirectPaymentRequestDetails(id, body, req.user);
  }

  @Patch('accounts/direct-payment-requests/:id/lines')
  updateDirectPaymentRequestLines(@Param('id', ParseIntPipe) id: number, @Body() body: { lines: any[] }, @Req() req: Request & { user?: any }) {
    return this.service.updateDirectPaymentRequestLines(id, body?.lines, req.user);
  }

  @Post('accounts/direct-payment-requests/:id/approve')
  approveDirectPaymentRequest(@Param('id', ParseIntPipe) id: number, @Req() req: Request & { user?: any }): Promise<Record<string, any>> {
    return this.service.approveDirectPaymentRequest(id, req.user);
  }

  @Post('source/:creditNoteId/payment-voucher/preview')
  previewPaymentVoucherForCreditNote(
    @Param('creditNoteId', ParseIntPipe) creditNoteId: number,
    @Body() dto: CreateCreditNotePaymentVoucherDto,
  ) {
    return this.service.previewPaymentVoucherForCreditNote(creditNoteId, dto);
  }

  @Post('source/:creditNoteId/payment-voucher')
  createPaymentVoucherForCreditNote(
    @Param('creditNoteId', ParseIntPipe) creditNoteId: number,
    @Body() dto: CreateCreditNotePaymentVoucherDto,
    @Req() req: Request & { user?: any },
  ) {
    return this.service.createPaymentVoucherForCreditNote(creditNoteId, dto, req.user);
  }

  @Post(':id/payment-voucher')
  createPaymentVoucher(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateCreditNotePaymentVoucherDto,
    @Req() req: Request & { user?: any },
  ) {
    return this.service.createPaymentVoucher(id, dto, req.user);
  }

  // Legacy immediate-payment endpoints intentionally removed: Cashier must create a
  // deferred payment voucher and Accounts must approve/post it.

}