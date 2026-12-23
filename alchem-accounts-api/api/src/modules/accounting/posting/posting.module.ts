import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountResolverService } from './services/account-resolver.service';
import { CustomerLedgerService } from './services/customer-ledger.service';
import { SupplierLedgerService } from './services/supplier-ledger.service';
import { EventPostingService } from './services/event-posting.service';
import { PostingEngineService } from './services/posting-engine.service';
import { JournalBuilderService } from './services/journal-builder.service';
import { AmountResolverService } from './services/amount-resolver.service';
import { EmployeeLedgerService } from './services/employee-ledger.service';

// Repositories
import { AccountingEventRepository } from './repositories/accounting-event.repository';
import { AccountingEventMappingRepository } from './repositories/accounting-event-mapping.repository';

// Cross-Module dependencies
import { VoucherModule } from '../voucher/voucher.module';

// Core Entities
import { ChartOfAccount } from '../entities/coa.entity';
import { EmployeeCoaMapping } from '../entities/employee-coa-mapping.entity';
import { ARDebtorAccount } from '../entities/ar-debtor-account.entity';
import { SupplierCoaMapping } from '../entities/supplier-coa-mapping.entity';
import { ApSupplierAccount } from '../entities/ap-supplier-account.entity';
import { SupplierMaster } from '../integration/entities/supplier-master.entity';
import { SupportingAccounts } from '../integration/entities/supporting-accounts.entity';
// Import the missing event entities used by your custom repositories
import { AccountingEvent } from '../entities/accounting-event.entity';
import { AccountingEventMappingLine } from '../entities/accounting-event-mapping-line.entity';
import { IntegrationModule } from '../integration/integration.module';
import { CompanyFiscalSettings } from '../fiscal-period/entities/company-fiscal-settings.entity';
import { ARModule } from '../ar/ar.module';
import { ARBankRepository } from '../ar/repositories/ar-bank.repository';
import { CompanyModule } from '../company/company.module';
import { CurrenciesModule } from '../currency/currency.module';
import { PartyCoaMappingService } from '../party-ledger/services/party-coa-mapping.service';


@Module({
  imports: [

    TypeOrmModule.forFeature([
        ChartOfAccount,
        EmployeeCoaMapping,
        ARDebtorAccount,
        SupplierCoaMapping,
        ApSupplierAccount,
        AccountingEvent,
        AccountingEventMappingLine,
        CompanyFiscalSettings,
    ]),

    TypeOrmModule.forFeature(
        [
            SupplierMaster,
            SupportingAccounts,
        ],
        'inventory',
    ),

    VoucherModule,
    IntegrationModule,
    CompanyModule,
    CurrenciesModule,
    forwardRef(() => ARModule),
  ],
  providers: [
    AccountResolverService,
    CustomerLedgerService,
    SupplierLedgerService,
    EventPostingService,
    PostingEngineService,
    JournalBuilderService,
    AmountResolverService,
    EmployeeLedgerService,
    AccountingEventRepository,
    AccountingEventMappingRepository,
    ARBankRepository,
    PartyCoaMappingService,
  ],
  exports: [
    AccountResolverService,
    CustomerLedgerService,
    SupplierLedgerService,
    EventPostingService,
    PostingEngineService,
    ARBankRepository,
  ],
})
export class PostingModule {}