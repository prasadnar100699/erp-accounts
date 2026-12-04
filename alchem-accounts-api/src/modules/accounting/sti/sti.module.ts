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
import { StiPaymentGroupItem } from '../entities/sti-payment-group-item.entity';
import { StiPaymentGroup } from '../entities/sti-payment-group.entity';
import { SalesHead } from '../integration/entities/sales-head.entity';
import { ClientMaster } from '../integration/entities/client-master.entity';
import { ClientContactDetails } from '../integration/entities/client-contact-details.entity';
import { StiGroupWorkflowService } from './services/sti-group-workflow.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([StiExpenseDetails, StiExpenseEntriesAudit, StiPaymentGroup, StiPaymentGroupItem]),
    TypeOrmModule.forFeature(
      [StiInvoice, SalesHead, ClientMaster, ClientContactDetails],
      'sales',
    ),
    VoucherModule,
  ],
  controllers: [ExpenseController],
  providers: [
    ExpenseAccountingService,
    ExpenseAccountingRepository,
    StiGroupWorkflowService,
  ],
  exports: [ExpenseAccountingService, StiGroupWorkflowService],
})
export class StiModule {}