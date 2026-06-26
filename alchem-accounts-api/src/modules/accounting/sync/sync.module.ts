import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { SyncController } from './controllers/sync.controller';

import { FullSyncService } from './services/full-sync.service';
import { SalesSyncService } from './services/sales-sync.service';
import { PurchaseSyncService } from './services/purchase-sync.service';

import { SalesRepository } from './repositories/sales.repository';
import { PurchaseRepository } from './repositories/purchase.repository';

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

    PostingModule,
    IntegrationModule,
  ],

  controllers: [SyncController],

  providers: [
    SalesRepository,
    PurchaseRepository,
    SalesSyncService,
    PurchaseSyncService,
    FullSyncService,
  ],

  exports: [FullSyncService],
})
export class SyncModule {}