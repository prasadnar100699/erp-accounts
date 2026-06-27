import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ARDebtorAccount } from '../entities/ar-debtor-account.entity';
import { ARInvoiceState } from '../entities/ar-invoice-state.entity';

import { ARController } from './controllers/ar.controller';
import { ARService } from './services/ar.service';

import { ARDebtorAccountRepository } from './repositories/ar-debtor-account.repository';
import { ARInvoiceStateRepository } from './repositories/ar-invoice-state.repository';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ARDebtorAccount,
      ARInvoiceState,
    ]),
  ],

  controllers: [
    ARController,
  ],

  providers: [
    ARService,
    ARDebtorAccountRepository,
    ARInvoiceStateRepository,
  ],

  exports: [
    ARService,
    ARDebtorAccountRepository,
    ARInvoiceStateRepository,
  ],
})
export class ARModule {}