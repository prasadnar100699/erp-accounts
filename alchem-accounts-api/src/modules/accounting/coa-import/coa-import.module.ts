// src/modules/accounting/coa-import/coa-import.module.ts
/**
 * Wire this module into AccountingModule (or AppModule).
 * Requires VoucherModule (PostingService, VoucherNumberService),
 * CoaModule (CoaRepository, used by CoaImportService), and
 * named connections: default, inventory, sales.
 *
 * Registers both:
 *  - General COA import  (CoaImportController: template / validate / confirm)
 *  - Party import        (CoaPartyImportController: suppliers / clients)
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
import { PartyOpeningBalanceHistory } from '../entities/party-opening-balance-history.entity';

import { VoucherModule } from '../voucher/voucher.module';
import { CurrenciesModule } from '../currency/currency.module';
import { CoaModule } from '../coa/coa.module';
import { CompanyModule } from '../company/company.module'; // ← adjust path if needed

import { CoaImportBatch } from '../entities/coa-import-batch.entity';

// General COA import
import { CoaImportController } from './controllers/coa-import.controller';
import { CoaImportTemplateService } from './services/coa-import-template.service';
import { CoaImportService } from './services/coa-import.service';
import { CoaImportRepository } from './repository/coa-import.repository';

// Party (supplier / client) import
import { CoaPartyImportController } from './controllers/coa-party-import.controller';
import { CoaPartyTemplateService } from './services/coa-party-template.service';
import { CoaPartyImportService } from './services/coa-party-import.service';
import { CoaPartyOpeningService } from './services/coa-party-opening.service';
import { PartyOpeningBalanceManagementService } from './services/party-opening-balance-management.service';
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
      PartyOpeningBalanceHistory,
    ]),
    TypeOrmModule.forFeature([SupplierMaster], 'inventory'),
    TypeOrmModule.forFeature([ClientMaster], 'sales'),
    VoucherModule,
    CurrenciesModule,
    CoaModule, // exports CoaRepository, needed by CoaImportService
    CompanyModule, // exports CompanyService, needed by CoaImportService
  ],
  controllers: [CoaImportController, CoaPartyImportController],
  providers: [
    // General COA import
    CoaImportTemplateService,
    CoaImportService,
    CoaImportRepository,

    // Party import
    CoaPartyTemplateService,
    CoaPartyImportService,
    CoaPartyOpeningService,
    PartyOpeningBalanceManagementService,
    CoaPartyImportSessionService,
  ],
  exports: [
    CoaImportTemplateService,
    CoaImportService,
    CoaImportRepository,
    CoaPartyTemplateService,
    CoaPartyImportService,
    CoaPartyOpeningService,
    PartyOpeningBalanceManagementService,
    CoaPartyImportSessionService,
  ],
})
export class CoaImportModule {}