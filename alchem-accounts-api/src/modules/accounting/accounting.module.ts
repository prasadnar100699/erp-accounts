// src/modules/accounting/accounting.module.ts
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
import { ApModule } from './ap/ap.module'; // 1. Added ApModule
import { PaymentModeModule } from './payment-mode/payment-mode.module';
import { BankModule } from './bank/bank.module';
import { ExpensesModule } from './expenses/expenses.module';
// Entity Configurations for Named Connections
import { SalesHead } from './integration/entities/sales-head.entity';
import { ClientMaster } from './integration/entities/client-master.entity';
import { Supplier } from './integration/entities/supplier.entity'; // 2. Added Purchase Entities
import { PaymentWaiting } from './integration/entities/payment-waiting.entity';
import { CommercialInvoice } from './integration/entities/commercial-invoice.entity';
import { CommercialInvoiceDetail } from './integration/entities/commercial-invoice-detail.entity';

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
    ApModule, // 3. Registered ApModule
    PaymentModeModule,
    BankModule,
    ExpensesModule,
    // Explicitly inject entities into the isolated 'sales' connection space
    TypeOrmModule.forFeature([SalesHead, ClientMaster], 'sales'),
    // Explicitly inject entities into the isolated 'inventory' connection space
    TypeOrmModule.forFeature([Supplier, PaymentWaiting, CommercialInvoice, CommercialInvoiceDetail], 'inventory'),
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
    ApModule,
    BankModule,
    ExpensesModule,
  ],
})
export class AccountingModule {}