import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountResolverService } from './services/account-resolver.service';
import { CustomerLedgerService } from './services/customer-ledger.service';
import { SupplierLedgerService } from './services/supplier-ledger.service';
import { ChartOfAccount } from '../entities/coa.entity';
import { ARDebtorAccount } from '../entities/ar-debtor-account.entity';


@Module({
  imports: [
    TypeOrmModule.forFeature([ChartOfAccount, ARDebtorAccount]),
  ],
  providers: [
    AccountResolverService,
    CustomerLedgerService,
    SupplierLedgerService,
  ],
  exports: [
    AccountResolverService,
    CustomerLedgerService,
    SupplierLedgerService,
  ],
})
export class PostingModule {}