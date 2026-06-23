import { Module } from '@nestjs/common';

import { CoaModule } from './coa/coa.module';
import { CurrenciesModule } from './currency/currency.module';
import { GeneralLedgerModule } from './general-ledger/general-ledger.module';
import { VoucherModule } from './voucher/voucher.module';

@Module({
  imports: [
    CoaModule,
    CurrenciesModule,
    GeneralLedgerModule,
    VoucherModule,
  ],
  exports: [
    CoaModule,
    CurrenciesModule,
    GeneralLedgerModule,
    VoucherModule,
  ],
})
export class AccountingModule {}