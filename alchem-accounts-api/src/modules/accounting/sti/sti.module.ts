// src/modules/accounting/sti/sti.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ExpenseController } from './controllers/sti.controller';
import { ExpenseAccountingService } from './services/sti-accounting.service';
import { ExpenseAccountingRepository } from './repositories/sti-accounting.repository';

import { StiExpenseDetails } from '../entities/sti_expense_details.entity';
import { StiExpenseEntriesAudit } from '../entities/sti_expense_entries_audit.entity';
import { StiInvoice } from '../integration/entities/sti-invoice.entity';
import { VoucherModule } from '../voucher/voucher.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([StiExpenseDetails, StiExpenseEntriesAudit]),
    TypeOrmModule.forFeature([StiInvoice], 'sales'),
    VoucherModule,
  ],
  controllers: [ExpenseController],
  providers: [ExpenseAccountingService, ExpenseAccountingRepository],
  exports: [ExpenseAccountingService],
})
export class StiModule {}