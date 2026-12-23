// src/modules/accounting/voucher/voucher.module.ts

import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { VoucherController } from './controllers/voucher.controller';
import { VoucherService } from './services/voucher.service';
import { VoucherNumberService } from './services/voucher-number.service';
import { PostingService } from './services/posting.service';
import { JournalRepository } from './repositories/journal.repository';

import { GeneralLedgerEntry } from '../entities/general-ledger-entry.entity';
import { JournalEntry } from '../entities/journal-entry.entity';
import { JournalLine } from '../entities/journal-line.entity';
import { ChartOfAccount } from '../entities/coa.entity';
import { VoucherEditHistory } from '../entities/voucher-edit-history.entity';
import { VoucherPrintService } from './services/voucher-print.service';
import { ApprovalModule } from '../../approval/approval.module';

@Module({
  imports: [
    ApprovalModule,
    TypeOrmModule.forFeature([
      JournalEntry,
      JournalLine,
      ChartOfAccount,
      GeneralLedgerEntry,
      VoucherEditHistory,
    ]),
  ],
  controllers: [
    VoucherController,
  ],
  providers: [
    VoucherService,
    VoucherNumberService,
    JournalRepository,
    PostingService,
    VoucherPrintService,
  ],
  exports: [
    VoucherService,
    VoucherNumberService,
    PostingService,
  ],
})
export class VoucherModule {}
