import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Req,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { DailyCashReportService } from '../services/daily-cash-report.service';
import { DailyCashReportPrintService } from '../services/daily-cash-report-print.service';
import { DailyCashReportQueryDto } from '../dto/daily-cash-report.dto';

type UserRequest = Request & { user?: any };

@Controller('daily-cash-report')
export class DailyCashReportController {
  constructor(
    private readonly service: DailyCashReportService,
    private readonly printService: DailyCashReportPrintService,
  ) {}

  /** Handover-linked reports: cashiers see their own; accounts roles see all. */
  @Get('handovers')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  listHandoverReports(@Query() q: DailyCashReportQueryDto, @Req() req: UserRequest) {
    return this.service.listHandoverReports(q, req.user);
  }

  @Get('handovers/:id/pdf')
  @UseGuards(JwtAuthGuard)
  async printHandoverReport(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: UserRequest,
  ) {
    return this.printService.generate(id, req.user);
  }

  @Get('handovers/:id')
  @UseGuards(JwtAuthGuard)
  getHandoverReport(@Param('id', ParseIntPipe) id: number, @Req() req: UserRequest) {
    return this.service.getHandoverReport(id, req.user);
  }

  // Retain the existing cash-book/departments report endpoint for compatibility.
  @Get('print')
  @UseGuards(JwtAuthGuard)
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  printCashFlowReport(@Query() q: DailyCashReportQueryDto) {
    return this.printService.generateFlow(q);
  }

  @Get()
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  getReport(@Query() q: DailyCashReportQueryDto) {
    return this.service.getReport(q);
  }
}
