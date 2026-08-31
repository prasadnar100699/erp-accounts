// src/modules/accounting/sales-credit-note/sales-credit-note.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CreditNoteEntity } from '../integration/entities/credit-note.entity';
import { CreditNoteDetailEntity } from '../integration/entities/credit-note-detail.entity';

import { CreditNoteRepository } from './repositories/credit-note.repository';
import { SalesCreditNoteService } from './services/sales-credit-note.service';
import { CreditNoteSyncService } from './services/credit-note-sync.service';
import { SalesCreditNoteController } from './controllers/sales-credit-note.controller';

import { ARInvoiceStateRepository } from '../ar/repositories/ar-invoice-state.repository';
import { ARDebtorAccountRepository } from '../ar/repositories/ar-debtor-account.repository';
import { ARLedgerRepository } from '../ar/repositories/ar-ledger.repository';
import { ARUnallocatedBalanceRepository } from '../ar/repositories/ar-unallocated-balance.repository';

import { ARInvoiceState } from '../entities/ar-invoice-state.entity';
import { ARDebtorAccount } from '../entities/ar-debtor-account.entity';
import { ARLedger } from '../entities/ar-ledger.entity';
import { ARUnallocatedBalance } from '../entities/ar-unallocated-balance.entity';

import { SyncModule } from '../sync/sync.module';   // exports SalesRepository
import { VoucherModule } from '../voucher/voucher.module'; // exports PostingService

// NOTE: PostingModule (EventPostingService) is no longer imported here.
// Credit note posting no longer goes through the event/event-mapping
// engine — it posts manual, user-confirmed lines via PostingService
// (VoucherModule) instead. If nothing else in your app needs
// EventPostingService via this module, this import can stay removed.

@Module({
  imports: [
    TypeOrmModule.forFeature([CreditNoteEntity, CreditNoteDetailEntity], 'sales'),

    TypeOrmModule.forFeature(
      [ARInvoiceState, ARDebtorAccount, ARLedger, ARUnallocatedBalance],
      'default',
    ),

    SyncModule,
    VoucherModule,
  ],
  controllers: [SalesCreditNoteController],
  providers: [
    CreditNoteRepository,
    SalesCreditNoteService,
    CreditNoteSyncService,

    ARInvoiceStateRepository,
    ARDebtorAccountRepository,
    ARLedgerRepository,
    ARUnallocatedBalanceRepository,
  ],
  exports: [CreditNoteSyncService],
})
export class SalesCreditNoteModule {}