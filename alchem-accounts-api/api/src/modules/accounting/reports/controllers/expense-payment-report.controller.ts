// src/modules/accounting/reports/controllers/expense-payment-report.controller.ts
import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ExpensePaymentReportService } from '../services/expense-payment-report.service';
import { ExpensePaymentReportQueryDto } from '../dto/expense-payment-report.dto';

@Controller('expense-reports/payments')
export class ExpensePaymentReportController {
  constructor(private readonly service: ExpensePaymentReportService) {}

  // static routes BEFORE the :source/:id route
  @Get('filters')
  getFilters() {
    return this.service.getFilters();
  }

  @Get()
  getReport(@Query() q: ExpensePaymentReportQueryDto) {
    return this.service.getReport(q);
  }

  @Get(':source/:id/track')
  track(@Param('source') source: string, @Param('id', ParseIntPipe) id: number) {
    return this.service.track(source, id);
  }
}

/*
 * ── Register in reports.module.ts ───────────────────────────────────────────
 *   controllers: [..., ExpensePaymentReportController],
 *   providers:   [..., ExpensePaymentReportRepository, ExpensePaymentReportService],
 */