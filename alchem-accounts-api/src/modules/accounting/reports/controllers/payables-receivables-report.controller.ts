import { Controller, Get, Query, Res, UseGuards } from '@nestjs/common';
import type { Response } from 'express';
import { JwtAuthGuard } from '../../../../common/guards/jwt.guard';
import { getBusinessToday } from '../../../../common/date/business-date.util';
import { PayablesReceivablesReportService } from '../services/payables-receivables-report.service';

@Controller('reports/payables-receivables')
@UseGuards(JwtAuthGuard)
export class PayablesReceivablesReportController {
  constructor(private readonly service: PayablesReceivablesReportService) {}

  @Get('payables/filters') getPayablesFilters() { return this.service.getFilters('PAYABLES'); }
  @Get('receivables/filters') getReceivablesFilters() { return this.service.getFilters('RECEIVABLES'); }

  @Get('payables/export')
  async exportPayables(@Query() q: any, @Res() res: Response) {
    const csv = await this.service.exportCsv('PAYABLES', q);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="payables-report_${getBusinessToday()}.csv"`);
    res.send('\uFEFF' + csv);
  }

  @Get('receivables/export')
  async exportReceivables(@Query() q: any, @Res() res: Response) {
    const csv = await this.service.exportCsv('RECEIVABLES', q);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="receivables-report_${getBusinessToday()}.csv"`);
    res.send('\uFEFF' + csv);
  }

  @Get('payables') getPayables(@Query() q: any) { return this.service.getReport('PAYABLES', q); }
  @Get('receivables') getReceivables(@Query() q: any) { return this.service.getReport('RECEIVABLES', q); }
}
