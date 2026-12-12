// src/modules/accounting/sales-reports/credit/controllers/credit-sales-report.controller.ts
import {
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Query,
  Res,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { Response } from 'express';

import { JwtAuthGuard } from '../../../../../common/guards/jwt.guard';
import { getBusinessToday } from '../../../../../common/date/business-date.util';
import { CreditSalesReportQueryDto } from '../dto/credit-sales-report.dto';
import { CreditSalesReportService } from '../services/credit-sales-report.service';

@Controller('sales-reports/credit')
@UseGuards(JwtAuthGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class CreditSalesReportController {
  constructor(private readonly service: CreditSalesReportService) {}

  /** Paged report + KPI / aging summary */
  @Get()
  getReport(@Query() q: CreditSalesReportQueryDto) {
    return this.service.getReport(q);
  }

  /** Dropdown options for every filter */
  @Get('filters')
  getFilters() {
    return this.service.getFilters();
  }

  /** CSV of the same filtered set (up to 20,000 rows) */
  @Get('export')
  async export(@Query() q: CreditSalesReportQueryDto, @Res() res: Response) {
    const csv = await this.service.exportCsv(q);
    const stamp = getBusinessToday();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="credit-sales-report_${stamp}.csv"`);
    res.send(csv);
  }

  /** Full trail for one invoice: timeline, receipts, adjustments, journal lines */
  @Get(':invoiceId/track')
  track(
    @Param('invoiceId', ParseIntPipe) invoiceId: number,
    @Query('asOfDate') asOfDate?: string,
  ) {
    return this.service.getInvoiceTrack(invoiceId, asOfDate);
  }
}
