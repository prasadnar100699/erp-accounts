import {
  Body, Controller, Get, Param, ParseIntPipe, Post, Query, Req, UseGuards, UsePipes, ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { CreditNoteRefundService } from '../services/credit-note-refund.service';
import { CreditNoteRefundListQueryDto, PayCreditNoteRefundDto } from '../dto/credit-note-refund.dto';

@Controller('cashier/credit-note-refunds')
@UseGuards(JwtAuthGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class CreditNoteRefundController {
  constructor(private readonly service: CreditNoteRefundService) {}

  @Get()
  list(@Query() q: CreditNoteRefundListQueryDto) {
    return this.service.list(q);
  }

  @Post(':id/pay')
  pay(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PayCreditNoteRefundDto,
    @Req() req: Request & { user?: any },
  ) {
    return this.service.pay(id, dto, req.user);
  }

  /** Backward-compatible URL for older cashier clients. */
  @Post(':id/pay-cash')
  payCash(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: PayCreditNoteRefundDto,
    @Req() req: Request & { user?: any },
  ) {
    return this.service.pay(id, dto, req.user);
  }
}