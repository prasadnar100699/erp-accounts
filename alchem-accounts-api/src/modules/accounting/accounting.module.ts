import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Existing Modules
import { CoaModule } from './coa/coa.module';
import { CurrenciesModule } from './currency/currency.module';
import { GeneralLedgerModule } from './general-ledger/general-ledger.module';
import { VoucherModule } from './voucher/voucher.module';
import { FiscalPeriodModule } from './fiscal-period/fiscal-period.module';
import { PostingModule } from './posting/posting.module';
import { SyncModule } from './sync/sync.module';
import { ARModule } from './ar/ar.module';
import { PaymentModeModule } from './payment-mode/payment-mode.module';
// Entity Configurations for Named Connections
import { SalesHead } from './integration/entities/sales-head.entity';
import { ClientMaster } from './integration/entities/client-master.entity';

@Module({
  imports: [
    CoaModule,
    CurrenciesModule,
    GeneralLedgerModule,
    VoucherModule,
    FiscalPeriodModule,
    PostingModule,
    SyncModule,
    ARModule,
    PaymentModeModule,
    // Explicitly inject entities into the isolated 'sales' connection space
    TypeOrmModule.forFeature([SalesHead, ClientMaster], 'sales'),
  ],
  controllers: [],
  providers: [],
  exports: [
    CoaModule,
    CurrenciesModule,
    GeneralLedgerModule,
    VoucherModule,
    FiscalPeriodModule,
    PostingModule,
    ARModule,
  ],
})
export class AccountingModule {}