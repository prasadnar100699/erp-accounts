// src/modules/accounting/payables/payables.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentPayment } from '../entities/agent-payment.entity';
import { AgentInvoiceController } from './controllers/agent-invoice.controller';
import { AgentPaymentController } from './controllers/agent-payment.controller';
import { AgentInvoiceService } from './services/agent-invoice.service';
import { AgentPaymentService } from './services/agent-payment.service';
import { AgentInvoiceRepository } from './repositories/agent-invoice.repository';
import { AgentPaymentRepository } from './repositories/agent-payment.repository';
import { AccountingEvent } from '../entities/accounting-event.entity';
import { AccountingEventMappingLine } from '../entities/accounting-event-mapping-line.entity';
import { ApInvoiceState } from '../entities/ap-invoice-state.entity';
import { PostingModule } from '../posting/posting.module';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';
import { BankSlipModule } from '../bank-slip/bank-slip.module';
import { SyncModule } from '../sync/sync.module';
import { CashierModule } from '../cashier/cashier.module';  
import { VoucherModule } from '../voucher/voucher.module';
// Purchase Expense
import { PurchaseExpenseController } from './controllers/purchase-expense.controller';
import { PurchaseExpenseService } from './services/purchase-expense.service';
import { PurchaseExpenseRepository } from './repositories/purchase-expense.repository';


import { DmcController } from './controllers/dmc.controller';
import { DmcService } from './services/dmc.service';
import { DmcRepository } from './repositories/dmc.repository';

import { ExonerationPaymentController } from './controllers/exoneration-payment.controller';
import { ExonerationPaymentService } from './services/exoneration-payment.service';
import { ExonerationPaymentRepository } from './repositories/exoneration-payment.repository';

// Purchase Expense Payment
import { PurchaseExpensePaymentController } from './controllers/purchase-expense-payment.controller';
import { PurchaseExpensePaymentService } from './services/purchase-expense-payment.service';
import { PurchaseExpensePaymentRepository } from './repositories/purchase-expense-payment.repository';
import { PurchaseExpensePayment } from '../entities/purchase-expense-payment.entity';
import { ExonerationAccounting } from '../entities/exoneration-accounting.entity';
import { ExonerationPayment } from '../entities/exoneration-payment.entity';
import { DmcAccounting } from '../entities/dmc-accounting.entity';
import { PurchaseExpenseAccounting } from '../entities/purchase-expense-accounting.entity';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AccountingEvent,
      AccountingEventMappingLine,
      ApInvoiceState,
      AgentPayment,
      PurchaseExpensePayment,
      PurchaseExpenseAccounting,
      ExonerationAccounting,
      ExonerationPayment,
      DmcAccounting,
    ]),
    PostingModule,
    FiscalPeriodModule,
    BankSlipModule,
    SyncModule,
    CashierModule,
    VoucherModule,
  ],
  controllers: [
    AgentInvoiceController,
    AgentPaymentController,
    PurchaseExpenseController,
    PurchaseExpensePaymentController,  
    DmcController, 
    ExonerationPaymentController,       
  ],
  providers: [
    AgentInvoiceService,
    AgentPaymentService,
    AgentInvoiceRepository,
    AgentPaymentRepository,
    PurchaseExpenseService,
    PurchaseExpenseRepository,
    PurchaseExpensePaymentService,             
    PurchaseExpensePaymentRepository,   
    DmcService,
    DmcRepository,   
    ExonerationPaymentService, 
    ExonerationPaymentRepository,
    JwtAuthGuard
  ],
})
export class PayablesModule {}