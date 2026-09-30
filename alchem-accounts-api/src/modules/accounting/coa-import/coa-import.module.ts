// src/modules/accounting/coa-import/coa-import.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CoaImportController } from './controllers/coa-import.controller';
import { CoaPartyImportController } from './controllers/coa-party-import.controller';
import { CoaImportTemplateService } from './services/coa-import-template.service';
import { CoaImportService } from './services/coa-import.service';
import { CoaPartyTemplateService } from './services/coa-party-template.service';
import { CoaPartyImportService } from './services/coa-party-import.service';
import { CoaImportRepository } from './repository/coa-import.repository';

import { ChartOfAccount } from '../entities/coa.entity';
import { SupplierCoaMapping } from '../entities/supplier-coa-mapping.entity';
import { ApSupplierAccount } from '../entities/ap-supplier-account.entity';
import { ARDebtorAccount } from '../entities/ar-debtor-account.entity';
import { CoaModule } from '../coa/coa.module';
import { CurrenciesModule } from '../currency/currency.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ChartOfAccount, SupplierCoaMapping, ApSupplierAccount, ARDebtorAccount]),
    CoaModule,
    CurrenciesModule, // CurrenciesService: currency_key -> code for supplier currency
  ],
  controllers: [CoaImportController, CoaPartyImportController],
  providers: [
    CoaImportTemplateService,
    CoaImportService,
    CoaPartyTemplateService,
    CoaPartyImportService,
    CoaImportRepository,
  ],
  exports: [CoaImportRepository],
})
export class CoaImportModule {}