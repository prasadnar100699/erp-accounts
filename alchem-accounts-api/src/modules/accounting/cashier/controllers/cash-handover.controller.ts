// src/modules/accounting/cashier/controllers/cash-handover.controller.ts
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';

import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import {
  CancelCashHandoverDto,
  CashHandoverContextQueryDto,
  CashHandoverListQueryDto,
  CreateCashHandoverDto,
} from '../dto/cash-handover.dto';
import { CashHandoverPrintService } from '../services/cash-handover-print.service';
import { CashHandoverService } from '../services/cash-handover.service';

type UserRequest = Request & { user?: any };

@Controller('cashier/handovers')
@UseGuards(JwtAuthGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class CashHandoverController {
  constructor(
    private readonly service: CashHandoverService,
    private readonly printService: CashHandoverPrintService,
  ) {}

  @Get('context')
  async context(@Query() q: CashHandoverContextQueryDto, @Req() req: UserRequest) {
    return { success: true, data: await this.service.context(q.companyKey, q.date, req.user) };
  }

  @Get('recipients')
  async recipients(@Query('search') search?: string) {
    return { success: true, data: await this.service.recipients(search) };
  }

  @Get()
  async list(@Query() q: CashHandoverListQueryDto) {
    return { success: true, ...(await this.service.list(q)) };
  }

  @Post()
  async create(@Body() dto: CreateCashHandoverDto, @Req() req: UserRequest) {
    return { success: true, data: await this.service.create(dto, req.user) };
  }

  @Post(':id/cancel')
  async cancel(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CancelCashHandoverDto,
    @Req() req: UserRequest,
  ) {
    return { success: true, data: await this.service.cancel(id, dto, req.user) };
  }

  @Get(':id/pdf')
  async pdf(@Param('id', ParseIntPipe) id: number) {
    return this.printService.generate(id);
  }
}
