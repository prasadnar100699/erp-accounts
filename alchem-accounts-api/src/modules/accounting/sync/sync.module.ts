import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SyncController } from './controllers/sync.controller';

import { FullSyncService } from './services/full-sync.service';
import { SalesSyncService } from './services/sales-sync.service';
import { PurchaseSyncService } from './services/purchase-sync.service';
import { PostingHistoryService } from './services/posting-history.service';
import { PurchaseExpenseSyncService } from './services/purchase-expense-sync.service';

import { SalesRepository } from './repositories/sales.repository';
import { PurchaseRepository } from './repositories/purchase.repository';
import { ApSyncRepository } from './repositories/ap-sync.repository';
import { PostingHistoryRepository } from './repositories/posting-history.repository';
import { PurchaseExpenseSyncRepository } from './repositories/purchase-expense-sync.repository';

import { AgentInvoiceSyncRepository } from './repositories/agent-invoice-sync.repository';
import { AgentInvoiceSyncService } from './services/agent-invoice-sync.service';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';

import { PostingModule } from '../posting/posting.module';

// SALES
import { SalesHead } from '../integration/entities/sales-head.entity';
import { ClientMaster } from '../integration/entities/client-master.entity';

// INVENTORY
import { CommercialInvoice } from '../integration/entities/commercial-invoice.entity';
import { CommercialInvoiceDetail } from '../integration/entities/commercial-invoice-detail.entity';
import { PaymentWaitingList } from '../integration/entities/payment-waiting-list.entity';
import { SupplierMaster } from '../integration/entities/supplier-master.entity';
import { IntegrationModule } from '../integration/integration.module';

// AP-related entities (data models only, referenced directly by ApSyncRepository)
import { ApInvoiceState } from '../entities/ap-invoice-state.entity';
import { ApLedger } from '../entities/ap-ledger.entity';
import { ApSupplierAccount } from '../entities/ap-supplier-account.entity';
import { AccountingSyncLog } from '../entities/accounting-sync-log.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature(
      [
        SalesHead,
        ClientMaster,
      ],
      'sales',
    ),

    TypeOrmModule.forFeature(
      [
        CommercialInvoice,
        CommercialInvoiceDetail,
        PaymentWaitingList,
        SupplierMaster,
      ],
      'inventory',
    ),

    TypeOrmModule.forFeature(
      [
        ApInvoiceState,
        ApLedger,
        ApSupplierAccount,
        AccountingSyncLog,
      ],
      'default',
    ),

    PostingModule,
    FiscalPeriodModule,      // ✅ Import the module here
    IntegrationModule,
  ],

  controllers: [SyncController],

  providers: [
    SalesRepository,
    PurchaseRepository,
    ApSyncRepository,
    PostingHistoryRepository,

    SalesSyncService,
    PurchaseSyncService,
    FullSyncService,
    PostingHistoryService,

    AgentInvoiceSyncRepository,
    AgentInvoiceSyncService,

    PurchaseExpenseSyncRepository,
    PurchaseExpenseSyncService,
  ],

  exports: [
    FullSyncService,
    AgentInvoiceSyncService,
    ApSyncRepository,
    SalesRepository, // ✅ NEW — CreditNoteSyncService (sales-credit-note module) needs this
                      //    for applyCreditedAmount() / sales_head sync, same as ARModule does
  ],
})
export class SyncModule {}