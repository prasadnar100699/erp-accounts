// src/modules/accounting/cashier/cashier.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CashierController } from './controllers/cashier.controller';
import { CashierService } from './services/cashier.service';
import { CashierRepository } from './repositories/cashier.repository';

import { StiInvoice } from '../integration/entities/sti-invoice.entity';
import { SalesHead } from '../integration/entities/sales-head.entity';
import { ClientMaster } from '../integration/entities/client-master.entity';
import { ClientContactDetails } from '../integration/entities/client-contact-details.entity';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';

@Module({
  imports: [
    // Self-contained registration against the 'sales' connection so this
    // module compiles and works regardless of what IntegrationModule
    // already registers. TypeORM shares a single repository instance per
    // (entity, connection) pair app-wide, so this does not create
    // duplicate/conflicting repositories even though SalesHead and
    // ClientMaster are also registered elsewhere (e.g. IntegrationModule).
    TypeOrmModule.forFeature(
      [StiInvoice, SalesHead, ClientMaster, ClientContactDetails],
      'sales',
    ),
  ],
  controllers: [CashierController],
  providers: [CashierService, CashierRepository],
  exports: [CashierService],
})
export class CashierModule {}
