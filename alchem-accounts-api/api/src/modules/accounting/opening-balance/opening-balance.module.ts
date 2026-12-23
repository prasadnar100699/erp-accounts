// src/modules/accounting/opening-balance/opening-balance.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { OpeningBalanceController } from './controllers/opening-balance.controller';
import { OpeningBalanceTemplateService } from './services/opening-balance-template.service';
import { OpeningBalanceImportService } from './services/opening-balance-import.service';
import { OpeningBalanceRepository } from './repositories/opening-balance.repository';

import { GeneralLedgerEntry } from '../entities/general-ledger-entry.entity';
import { JournalEntry } from '../entities/journal-entry.entity';
import { JournalLine } from '../entities/journal-line.entity';

// Adjust this import path to wherever your CoaModule lives
import { CoaModule } from '../coa/coa.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      GeneralLedgerEntry,
      JournalEntry,
      JournalLine,
    ]),
    CoaModule, // needed for CoaRepository used by template + import services
  ],
  controllers: [OpeningBalanceController],
  providers: [
    OpeningBalanceTemplateService,
    OpeningBalanceImportService,
    OpeningBalanceRepository,
  ],
  exports: [OpeningBalanceRepository],
})
export class OpeningBalanceModule {}