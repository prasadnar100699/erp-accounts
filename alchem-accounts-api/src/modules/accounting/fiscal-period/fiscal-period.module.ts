// src/modules/accounting/fiscal-period/fiscal-period.module.ts
// src/modules/accounting/fiscal-period/fiscal-period.module.ts

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FiscalPeriod } from './entities/fiscal-period.entity';
import { CompanyFiscalSettings } from './entities/company-fiscal-settings.entity';

import { FiscalPeriodService } from './services/fiscal-period.service';
import { FiscalPeriodRepository } from './repositories/fiscal-period.repository';
// import { FiscalPeriodController } from './controllers/fiscal-period.controller';
@Module({
  imports: [
    TypeOrmModule.forFeature([
      FiscalPeriod,
      CompanyFiscalSettings,
    ]),
  ],
  // controllers: [FiscalPeriodController],

  providers: [
    FiscalPeriodRepository,
    FiscalPeriodService,
  ],

  exports: [
    FiscalPeriodRepository,
    FiscalPeriodService,
  ],
})
export class FiscalPeriodModule {}