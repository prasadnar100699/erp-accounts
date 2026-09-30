// src/modules/accounting/coa-import/coa-import.module.ts
/**
 * Wire this module into AccountingModule (or AppModule).
 * Requires VoucherModule (PostingService, VoucherNumberService) and
 * named connections: default, inventory, sales.
 *
 * If you already have a CoaImportModule for general COA import, merge
 * providers/controllers instead of registering twice.
 */
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ChartOfAccount } from '../entities/coa.entity';
import { SupplierCoaMapping } from '../entities/supplier-coa-mapping.entity';
import { ApSupplierAccount } from '../entities/ap-supplier-account.entity';
import { ARDebtorAccount } from '../entities/ar-debtor-account.entity';
import { SupplierMaster } from '../integration/entities/supplier-master.entity';
import { ClientMaster } from '../integration/entities/client-master.entity';
import { JournalEntry } from '../entities/journal-entry.entity';
import { JournalLine } from '../entities/journal-line.entity';

import { VoucherModule } from '../voucher/voucher.module';
import { CurrenciesModule } from '../currency/currency.module';

import { CoaImportBatch } from '../entities/coa-import-batch.entity';
import { CoaPartyImportController } from './controllers/coa-party-import.controller';
import { CoaPartyTemplateService } from './services/coa-party-template.service';
import { CoaPartyImportService } from './services/coa-party-import.service';
import { CoaPartyOpeningService } from './services/coa-party-opening.service';
import { CoaPartyImportSessionService } from './services/coa-party-import-session.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChartOfAccount,
      SupplierCoaMapping,
      ApSupplierAccount,
      ARDebtorAccount,
      JournalEntry,
      JournalLine,
      CoaImportBatch,
    ]),
    TypeOrmModule.forFeature([SupplierMaster], 'inventory'),
    TypeOrmModule.forFeature([ClientMaster], 'sales'),
    VoucherModule,
    CurrenciesModule,
  ],
  controllers: [CoaPartyImportController],
  providers: [
    CoaPartyTemplateService,
    CoaPartyImportService,
    CoaPartyOpeningService,
    CoaPartyImportSessionService,
  ],
  exports: [
    CoaPartyTemplateService,
    CoaPartyImportService,
    CoaPartyOpeningService,
    CoaPartyImportSessionService,
  ],
})
export class CoaImportModule {}
