import { Injectable, Logger } from '@nestjs/common';

import { Seeder } from './seeder.interface';
import { MasterCoaSeeder } from './master-coa.seeder';
import { PaymentModeSeeder } from './payment-mode.seeder';
import { AccountingEventsSeeder } from './accounting-events.seeder';
import { AccountingEventMappingsSeeder } from './accounting-event-mappings.seeder';
import { BankSlipTemplateSeeder } from './bank-slip-template.seeder';

@Injectable()
export class SeedManagerService {
  private readonly logger = new Logger(SeedManagerService.name);

  constructor(
    private readonly masterCoaSeeder: MasterCoaSeeder,
    private readonly paymentModeSeeder: PaymentModeSeeder,
    private readonly accountingEventsSeeder: AccountingEventsSeeder,
    private readonly accountingEventMappingsSeeder: AccountingEventMappingsSeeder,
    private readonly bankSlipTemplateSeeder: BankSlipTemplateSeeder,
  ) {}

  async seed(): Promise<void> {
    this.logger.log('');
    this.logger.log('===============================================================');
    this.logger.log('Starting Database Seeding');
    this.logger.log('===============================================================');

    const seeders: Seeder[] = [
      this.masterCoaSeeder,
      this.paymentModeSeeder,
      this.accountingEventsSeeder,
      this.accountingEventMappingsSeeder,
      this.bankSlipTemplateSeeder,
    ];

    seeders.sort((a, b) => a.order - b.order);

    for (const seeder of seeders) {
        if (seeder.execute) {
            await seeder.execute();
        } else {
            await seeder.seed();
        }
    }

    this.logger.log('');
    this.logger.log('===============================================================');
    this.logger.log('Database Seeding Completed Successfully');
    this.logger.log('===============================================================');
    this.logger.log('');
  }
}