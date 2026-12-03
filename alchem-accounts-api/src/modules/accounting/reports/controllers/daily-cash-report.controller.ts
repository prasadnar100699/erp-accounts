// reports/controllers/daily-cash-report.controller.ts
import { Controller, Get, Query, UsePipes, ValidationPipe } from '@nestjs/common';
import { DailyCashReportService } from '../services/daily-cash-report.service';
import { DailyCashReportQueryDto } from '../dto/daily-cash-report.dto';

@Controller('daily-cash-report')
export class DailyCashReportController {
  constructor(private readonly service: DailyCashReportService) {}

  @Get()
  @UsePipes(new ValidationPipe({ transform: true, whitelist: true }))
  getReport(@Query() q: DailyCashReportQueryDto) {
    return this.service.getReport(q);
  }
}