import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BankMaster } from './entities/bank-master.entity';
import { BankDetails } from './entities/bank-details.entity';
import { BankLedgerMapping } from '../entities/bank-ledger-mapping.entity';
import { FiscalPeriod } from '../fiscal-period/entities/fiscal-period.entity';

import { BankSlipModule } from '../bank-slip/bank-slip.module';
import { BankMasterRepository } from './repositories/bank-master.repository';
import { BankDetailsRepository } from './repositories/bank-details.repository';
import { BankLedgerRepository } from './repositories/bank-ledger.repository';

import { BankMasterService } from './services/bank-master.service';
import { CompanyBankService } from './services/company-bank.service';
import { BankLedgerService } from './services/bank-ledger.service';
import { BankSlipService } from './services/bank-slip.service';
import { BankConfigurationService } from './services/bank-configuration.service';

import { BankMasterController } from './controllers/bank-master.controller';
import { CompanyBankController } from './controllers/company-bank.controller';
import { BankLedgerController } from './controllers/bank-ledger.controller';
import { BankSlipController } from './controllers/bank-slip.controller';
import { BankCurrencyController } from './controllers/currency.controller';

import { CoaModule } from '../coa/coa.module';
import { CurrenciesModule } from '../currency/currency.module';

@Module({
  imports: [
    // accounts DB (default)
    TypeOrmModule.forFeature([BankLedgerMapping, FiscalPeriod]),
    // users DB
    TypeOrmModule.forFeature([BankMaster], 'users'),
    // inventory DB
    TypeOrmModule.forFeature([BankDetails], 'inventory'),
    forwardRef(() => CoaModule),
    CurrenciesModule,
    forwardRef(() => BankSlipModule),
  ],
  controllers: [
    BankMasterController,
    CompanyBankController,
    BankLedgerController,
    BankSlipController,
    BankCurrencyController,
  ],
  providers: [
    BankMasterRepository,
    BankDetailsRepository,
    BankLedgerRepository,
    BankMasterService,
    CompanyBankService,
    BankLedgerService,
    BankSlipService,
    BankConfigurationService,
  ],
  exports: [
    CompanyBankService,
    BankLedgerService,
    BankSlipService,
    BankConfigurationService,
  ],
})
export class BankModule {}
