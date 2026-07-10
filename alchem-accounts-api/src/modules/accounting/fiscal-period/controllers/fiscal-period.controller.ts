import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { FiscalPeriodService } from '../services/fiscal-period.service';

@ApiTags('Fiscal Period')
@Controller('fiscal-period')
export class FiscalPeriodController {
  constructor(private readonly fiscalPeriodService: FiscalPeriodService) {}

  @Get('list')
  async getList() {
    return this.fiscalPeriodService.getAll();
  }

  @Get('current')
  async getCurrent() {
    return this.fiscalPeriodService.getCurrentFiscalPeriod();
  }
}