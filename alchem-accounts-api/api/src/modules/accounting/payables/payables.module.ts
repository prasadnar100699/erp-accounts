
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentPaymentWorkflow } from '../entities/agent-payment-workflow.entity';
import { AgentPaymentWorkflowAudit } from '../entities/agent-payment-workflow-audit.entity';
import { AgentPayment } from '../entities/agent-payment.entity';
import { AccountingEvent } from '../entities/accounting-event.entity';
import { AccountingEventMappingLine } from '../entities/accounting-event-mapping-line.entity';
import { ApInvoiceState } from '../entities/ap-invoice-state.entity';
import { PurchaseExpensePayment } from '../entities/purchase-expense-payment.entity';
import { ExonerationAccounting } from '../entities/exoneration-accounting.entity';
import { ExonerationPayment } from '../entities/exoneration-payment.entity';
import { DmcAccounting } from '../entities/dmc-accounting.entity';
import { PurchaseExpenseAccounting } from '../entities/purchase-expense-accounting.entity';

import { PostingModule } from '../posting/posting.module';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';
import { BankSlipModule } from '../bank-slip/bank-slip.module';
import { SyncModule } from '../sync/sync.module';
import { CashierModule } from '../cashier/cashier.module';
import { VoucherModule } from '../voucher/voucher.module';
import { BankModule } from '../bank/bank.module';
import { FxModule } from '../fx/fx.module';

import { JwtAuthGuard } from '../../../common/guards/jwt.guard';

// Agent Invoice
import { AgentInvoiceController } from './controllers/agent-invoice.controller';
import { AgentInvoiceService } from './services/agent-invoice.service';
import { AgentInvoiceRepository } from './repositories/agent-invoice.repository';

// Agent Payment
import { AgentPaymentController } from './controllers/agent-payment.controller';
import { AgentPaymentService } from './services/agent-payment.service';
import { AgentPaymentRepository } from './repositories/agent-payment.repository';

// Purchase Expense
import { PurchaseExpenseController } from './controllers/purchase-expense.controller';
import { PurchaseExpenseService } from './services/purchase-expense.service';
import { PurchaseExpenseRepository } from './repositories/purchase-expense.repository';

// Purchase Expense Payment
import { PurchaseExpensePaymentController } from './controllers/purchase-expense-payment.controller';
import { PurchaseExpensePaymentService } from './services/purchase-expense-payment.service';
import { PurchaseExpensePaymentRepository } from './repositories/purchase-expense-payment.repository';

// DMC
import { DmcController } from './controllers/dmc.controller';
import { DmcService } from './services/dmc.service';
import { DmcRepository } from './repositories/dmc.repository';

// Exoneration Payment
import { ExonerationPaymentController } from './controllers/exoneration-payment.controller';
import { ExonerationPaymentService } from './services/exoneration-payment.service';
import { ExonerationPaymentRepository } from './repositories/exoneration-payment.repository';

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
      AgentPaymentWorkflow,
      AgentPaymentWorkflowAudit,
    ]),

    PostingModule,
    FiscalPeriodModule,
    BankSlipModule,
    BankModule,
    FxModule,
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
    AgentInvoiceRepository,

    AgentPaymentService,
    AgentPaymentRepository,

    PurchaseExpenseService,
    PurchaseExpenseRepository,

    PurchaseExpensePaymentService,
    PurchaseExpensePaymentRepository,

    DmcService,
    DmcRepository,

    ExonerationPaymentService,
    ExonerationPaymentRepository,

    JwtAuthGuard,
  ],
})
export class PayablesModule {}
