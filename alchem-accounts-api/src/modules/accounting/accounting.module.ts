import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Existing Modules
import { CoaModule } from './coa/coa.module';
import { GeneralLedgerModule } from './general-ledger/general-ledger.module';
import { VoucherModule } from './voucher/voucher.module';
import { FiscalPeriodModule } from './fiscal-period/fiscal-period.module';
import { PostingModule } from './posting/posting.module';
import { SyncModule } from './sync/sync.module';
import { ARModule } from './ar/ar.module';
import { ApModule } from './ap/ap.module';
import { PaymentModeModule } from './payment-mode/payment-mode.module';
import { BankModule } from './bank/bank.module';
import { PayablesModule } from './payables/payables.module';
import { FxModule } from './fx/fx.module';
import { ReportsModule } from './reports/reports.module';
import { AuditModule } from './audit/audit.module';
import { CompanyModule } from './company/company.module';
import { SalesCreditNoteModule } from './sales-credit-note/sales-credit-note.module';
// ── NEW: Cashier ──
import { CashierModule } from './cashier/cashier.module';


// Entity Configurations for Named Connections
import { SalesHead } from './integration/entities/sales-head.entity';
import { ClientMaster } from './integration/entities/client-master.entity';
import { Supplier } from './integration/entities/supplier.entity';
import { PaymentWaiting } from './integration/entities/payment-waiting.entity';
import { CommercialInvoice } from './integration/entities/commercial-invoice.entity';
import { CommercialInvoiceDetail } from './integration/entities/commercial-invoice-detail.entity';
import { AccountingEventsModule } from './events/events.module';
import { CurrenciesModule } from './currency/currency.module';
import { ExpenseModule } from './expenses/expense.module';
import { OpeningBalanceModule } from './opening-balance/opening-balance.module';
import { CoaImportModule } from './coa-import/coa-import.module';


@Module({
  imports: [
    // Other modules
    CoaModule,
    CurrenciesModule,
    GeneralLedgerModule,
    VoucherModule,
    FiscalPeriodModule,
    PostingModule,
    SyncModule,
    ARModule,
    ApModule,
    PaymentModeModule,
    BankModule,
    PayablesModule,
    FxModule,
    ReportsModule,
    AuditModule,
    CompanyModule,
    AccountingEventsModule,
    CurrenciesModule,
    ExpenseModule,
    SalesCreditNoteModule,

    // ── NEW: Cashier ──
    CashierModule,
    OpeningBalanceModule,
    CoaImportModule,

    // Multi-database feature modules
    TypeOrmModule.forFeature([SalesHead, ClientMaster], 'sales'),
    TypeOrmModule.forFeature(
      [Supplier, PaymentWaiting, CommercialInvoice, CommercialInvoiceDetail],
      'inventory',
    ),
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
    PayablesModule,
    FxModule,
    ReportsModule,
    AuditModule,
    CompanyModule,
    AccountingEventsModule,
    CurrenciesModule,
    SalesCreditNoteModule,

    // ── NEW: Cashier ──
    CashierModule,
    ExpenseModule,
    OpeningBalanceModule,
    CoaImportModule,
  ],
})
export class AccountingModule {}