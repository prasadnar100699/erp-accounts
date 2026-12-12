// src/modules/sales-reports/cash/controllers/cash-sales-report.controller.ts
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
import { CashSalesReportQueryDto } from '../dto/cash-sales-report.dto';
import { CashSalesReportService } from '../services/cash-sales-report.service';

@Controller('sales-reports/cash')
@UseGuards(JwtAuthGuard)
@UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
export class CashSalesReportController {
  constructor(private readonly service: CashSalesReportService) {}

  /** Paged report + KPI summary */
  @Get()
  getReport(@Query() q: CashSalesReportQueryDto) {
    return this.service.getReport(q);
  }

  /** Dropdown options for every filter */
  @Get('filters')
  getFilters() {
    return this.service.getFilters();
  }

  /** CSV of the same filtered set (up to 20,000 rows) */
  @Get('export')
  async export(@Query() q: CashSalesReportQueryDto, @Res() res: Response) {
    const csv = await this.service.exportCsv(q);
    const stamp = getBusinessToday();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="cash-sales-report_${stamp}.csv"`);
    res.send(csv);
  }

  /** Full trail for one invoice: timeline + journal lines */
  @Get(':invoiceId/track')
  track(@Param('invoiceId', ParseIntPipe) invoiceId: number) {
    return this.service.getInvoiceTrack(invoiceId);
  }
}
