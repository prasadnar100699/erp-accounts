// src/modules/accounting/fx/fx.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { FxDailyRate } from './entities/fx-daily-rate.entity';
import { FxRateHistory } from './entities/fx-rate-history.entity';
import { FxRevaluationRun } from './entities/fx-revaluation-run.entity';
import { FxRevaluationLine } from './entities/fx-revaluation-line.entity';
import { FxAccountMapping } from './entities/fx-account-mapping.entity';

import { FxController } from './controllers/fx.controller';
import { FxMappingController } from './controllers/fx-mapping.controller';

import { FxInvoiceService } from './services/fx-invoice.service';
import { FxRateService } from './services/fx-rate.service';
import { FxValidationService } from './services/fx-validation.service';
import { FxRevaluationService } from './services/fx-revaluation.service';
import { FxMappingService } from './services/fx-mapping.service';
import { FxSettlementService } from './services/fx-settlement.service';

import { FxInvoiceRepository } from './repositories/fx-invoice.repository';
import { FxDailyRateRepository } from './repositories/fx-daily-rate.repository';
import { FxRateHistoryRepository } from './repositories/fx-rate-history.repository';
import { FxRevaluationRepository } from './repositories/fx-revaluation.repository';
import { FxAccountMappingRepository } from './repositories/fx-account-mapping.repository';

import { FxValidator } from './validators/fx.validator';

import { PostingModule } from '../posting/posting.module';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';
import { CompanyModule } from '../company/company.module';

@Module({
  imports: [
    // All FX entities live on the default (accounts) DataSource.
    TypeOrmModule.forFeature([
      FxDailyRate,
      FxRateHistory,
      FxRevaluationRun,
      FxRevaluationLine,
      FxAccountMapping,
    ]),
    // Provides SupplierLedgerService, reused for ensure_supplier_ledger().
    PostingModule,
    // Provides FiscalPeriodService, used to stamp fiscal_period_id on FX journals.
    FiscalPeriodModule,
    CompanyModule,
  ],
  controllers: [FxController, FxMappingController],
  providers: [
    FxInvoiceService,
    FxRateService,
    FxValidationService,
    FxRevaluationService,
    FxMappingService,
    FxSettlementService,
    FxInvoiceRepository,
    FxDailyRateRepository,
    FxRateHistoryRepository,
    FxRevaluationRepository,
    FxAccountMappingRepository,
    FxValidator,
  ],
  exports: [FxSettlementService],
})
export class FxModule {}
