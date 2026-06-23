// src/modules/accounting/voucher/voucher.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { JournalEntry } from '../entities/journal-entry.entity';
import { JournalLine } from '../entities/journal-line.entity';
import { VoucherController } from './controllers/voucher.controller';
import { VoucherService } from './services/voucher.service';
import { JournalRepository } from './repositories/journal.repository';

@Module({
  imports: [
    // Register the entities so TypeORM can use them in this module
    TypeOrmModule.forFeature([JournalEntry, JournalLine]),
  ],
  controllers: [VoucherController],
  providers: [
    VoucherService,
    JournalRepository, // Register your custom repository
  ],
  exports: [VoucherService], // Export it if accounting.module.ts needs it
})
export class VoucherModule {}