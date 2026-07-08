// src/database/database-bootstrap.module.ts

import { Global, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { DatabaseBootstrapService } from './bootstrap/database-bootstrap.service';
import { SeedManagerService } from './seeders/seed-manager.service';

// Seeders
import { MasterCoaSeeder } from './seeders/master-coa.seeder';
import { PaymentModeSeeder } from './seeders/payment-mode.seeder';
import { AccountingEventsSeeder } from './seeders/accounting-events.seeder';
import { AccountingEventMappingsSeeder } from './seeders/accounting-event-mappings.seeder';
import { BankSlipTemplateSeeder } from './seeders/bank-slip-template.seeder';

// Entities
import { ChartOfAccount } from '../modules/accounting/entities/coa.entity';
import { PaymentMode } from '../modules/accounting/entities/payment-mode.entity';
import { AccountingEvent } from '../modules/accounting/entities/accounting-event.entity';
import { AccountingEventMappingLine } from '../modules/accounting/entities/accounting-event-mapping-line.entity';
import { BankSlipTemplate } from '../modules/accounting/bank-slip/entities/bank-slip-template.entity';

@Global()
@Module({
  imports: [
    TypeOrmModule.forFeature([
      ChartOfAccount,
      PaymentMode,
      AccountingEvent,
      AccountingEventMappingLine,
      BankSlipTemplate,
    ]),
  ],

  providers: [
    DatabaseBootstrapService,

    SeedManagerService,

    MasterCoaSeeder,
    PaymentModeSeeder,
    AccountingEventsSeeder,
    AccountingEventMappingsSeeder,
    BankSlipTemplateSeeder,
  ],

  exports: [
    DatabaseBootstrapService,
    SeedManagerService,
  ],
})
export class DatabaseBootstrapModule {}