import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';
import { ClientSalesReportService } from './client-sales-report.service';

@Controller('sales-reports/client')
@UseGuards(JwtAuthGuard)
export class ClientSalesReportController {
  constructor(private readonly service: ClientSalesReportService) {}
  @Get('filters') getFilters() { return this.service.getFilters(); }
  @Get() getReport(@Query() query: any) { return this.service.getReport(query); }
}
