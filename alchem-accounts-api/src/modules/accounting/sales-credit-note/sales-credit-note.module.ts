// src/modules/accounting/sales-credit-note/sales-credit-note.module.ts
import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CreditNoteEntity } from '../integration/entities/credit-note.entity';
import { CreditNoteDetailEntity } from '../integration/entities/credit-note-detail.entity';

import { CreditNoteRepository } from './repositories/credit-note.repository';
import { SalesCreditNoteService } from './services/sales-credit-note.service';
import { CreditNoteSyncService } from './services/credit-note-sync.service';
import { SalesCreditNoteController } from './controllers/sales-credit-note.controller';

// AR repositories that CreditNoteSyncService depends on directly
import { ARInvoiceStateRepository } from '../ar/repositories/ar-invoice-state.repository';
import { ARDebtorAccountRepository } from '../ar/repositories/ar-debtor-account.repository';
import { ARLedgerRepository } from '../ar/repositories/ar-ledger.repository';
import { ARUnallocatedBalanceRepository } from '../ar/repositories/ar-unallocated-balance.repository';

// AR entities those repositories need registered on 'default' connection
import { ARInvoiceState } from '../entities/ar-invoice-state.entity';
import { ARDebtorAccount } from '../entities/ar-debtor-account.entity';
import { ARLedger } from '../entities/ar-ledger.entity';
import { ARUnallocatedBalance } from '../entities/ar-unallocated-balance.entity';

import { PostingModule } from '../posting/posting.module';   // EventPostingService
import { SyncModule } from '../sync/sync.module';             // SalesRepository (exported)

// NEW: VoucherModule exports PostingService, which we now use to look up
// (and, at posting time, require) the source sales invoice's journal/voucher.
import { VoucherModule } from '../voucher/voucher.module';

@Module({
  imports: [
    // Registered against the 'sales' connection (see database.config.ts /
    // getSalesDbConfig) — this module only ever reads, never writes, on
    // the sales side; writes now happen through CreditNoteSyncService via
    // the Accounts DB + SalesRepository.
    TypeOrmModule.forFeature([CreditNoteEntity, CreditNoteDetailEntity], 'sales'),

    // Accounts DB entities needed by the AR repositories below
    TypeOrmModule.forFeature(
      [ARInvoiceState, ARDebtorAccount, ARLedger, ARUnallocatedBalance],
      'default',
    ),

    forwardRef(() => PostingModule), // EventPostingService
    SyncModule,                      // exports SalesRepository
    VoucherModule,                   // NEW — exports PostingService (getExistingJournal)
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