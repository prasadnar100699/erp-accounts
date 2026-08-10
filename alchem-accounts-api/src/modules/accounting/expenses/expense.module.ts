// src/modules/accounting/expense/expense.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ExpenseController } from './controllers/expense.controller';
import { ExpenseAccountingService } from './services/expense-accounting.service';
import { ExpenseAccountingRepository } from './repositories/expense-accounting.repository';

import { StiExpenseDetails } from '../entities/sti_expense_details.entity';
import { StiExpenseEntriesAudit } from '../entities/sti_expense_entries_audit.entity';

// VoucherModule already exports VoucherService AND PostingService —
// importing it is all that's needed to reuse both engines.
import { VoucherModule } from '../voucher/voucher.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([StiExpenseDetails, StiExpenseEntriesAudit]),
    VoucherModule,
  ],
  controllers: [ExpenseController],
  providers: [ExpenseAccountingService, ExpenseAccountingRepository],
  exports: [ExpenseAccountingService],
})
export class ExpenseModule {}
