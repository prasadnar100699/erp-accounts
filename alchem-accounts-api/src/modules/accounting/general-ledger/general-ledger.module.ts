// src/modules/accounting/general-ledger/general-ledger.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { GeneralLedgerService } from './services/general-ledger.service';
import { GeneralLedgerController } from './controllers/general-ledger.controller';
import { GeneralLedgerRepository } from './repositories/general-ledger.repository';
import { GeneralLedgerEntry } from '../entities/general-ledger-entry.entity';

import { CoaModule } from '../coa/coa.module';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';   // ← Import this

@Module({
  imports: [
    CoaModule,
    FiscalPeriodModule,           // ← This makes FiscalPeriodRepository available
    TypeOrmModule.forFeature([GeneralLedgerEntry]),
  ],
  controllers: [GeneralLedgerController],
  providers: [
    GeneralLedgerService,
    GeneralLedgerRepository,
  ],
  exports: [
    GeneralLedgerService,
    GeneralLedgerRepository,
  ],
})
export class GeneralLedgerModule {}