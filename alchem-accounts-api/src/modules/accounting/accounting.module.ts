// src/modules/accounting/accounting.module.ts
import { Module } from '@nestjs/common';

import { CoaModule } from './coa/coa.module';
import { CurrenciesModule } from './currency/currency.module';
import { GeneralLedgerModule } from './general-ledger/general-ledger.module';
import { VoucherModule } from './voucher/voucher.module';
import { FiscalPeriodModule } from './fiscal-period/fiscal-period.module';
import { PostingModule } from './posting/posting.module';

@Module({
  imports: [
    CoaModule,
    CurrenciesModule,
    GeneralLedgerModule,
    VoucherModule,
    FiscalPeriodModule,
    PostingModule,
  ],
  exports: [
    CoaModule,
    CurrenciesModule,
    GeneralLedgerModule,
    VoucherModule,
    FiscalPeriodModule,
    PostingModule,
  ],
})
export class AccountingModule {}