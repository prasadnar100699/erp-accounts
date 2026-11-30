// src/modules/accounting/cashier-unified/cashier.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CashierController } from './controllers/cashier.controller';
import { CashierService } from './services/cashier.service';
import { CashHistoryDetailService } from './services/cash-history-detail.service';
import { CashVoucherService } from './services/cash-voucher.service';
import { CashierRepository } from './repositories/cashier.repository';
import { CashTransactionRepository } from './repositories/cash-transaction.repository';
import { CashVoucherRepository } from './repositories/cash-voucher.repository';
import { DocumentsModule } from '../documents/documents.module';
import { StiInvoice } from '../integration/entities/sti-invoice.entity';
import { SalesHead } from '../integration/entities/sales-head.entity';
import { ClientMaster } from '../integration/entities/client-master.entity';
import { ClientContactDetails } from '../integration/entities/client-contact-details.entity';
import { StiExpenseDetails } from '../entities/sti_expense_details.entity';
import { CashTransaction } from '../entities/cash-transaction.entity';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';
import { CashVoucherPrintService } from './services/cash-voucher-print.service';
import { forwardRef } from '@nestjs/common';
import { PostingModule } from '../posting/posting.module';
import { SyncModule } from '../sync/sync.module';
import { CashSalesRepository } from './repositories/cash-sales.repository';
import { CashSalesReceiveService } from './services/cash-sales-receive.service';
import { CashReceiveVoucherPrintService } from './services/cash-receive-voucher-print.service';
import { StiTriggerService } from '../ar/services/sti-trigger.service';
import { CashEmployeeExpenseService } from './services/cash-employee-expense.service';
import { CompanyModule } from '../company/company.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([StiInvoice, SalesHead, ClientMaster, ClientContactDetails], 'sales'),
    TypeOrmModule.forFeature([StiExpenseDetails, CashTransaction]),
    forwardRef(() => PostingModule),   // EventPostingService
    forwardRef(() => SyncModule),
    forwardRef(() => DocumentsModule),
    CompanyModule,
  ],
  controllers: [CashierController],
  providers: [
    CashierService,
    CashHistoryDetailService,
    CashVoucherService,
    CashierRepository,
    CashTransactionRepository,
    CashVoucherPrintService,
    CashReceiveVoucherPrintService,
    CashVoucherRepository,
    JwtAuthGuard,
    CashSalesRepository,
    CashSalesReceiveService,
    StiTriggerService,
    CashEmployeeExpenseService,
  ],
  exports: [CashierService, CashTransactionRepository, CashVoucherService, CashVoucherPrintService, CashReceiveVoucherPrintService, CashSalesReceiveService],
})
export class CashierModule {}