// src/modules/accounting/expenses/expenses.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AgentInvoiceController } from './controllers/agent-invoice.controller';
import { AgentPaymentController } from './controllers/agent-payment.controller';
import { AgentInvoiceService } from './services/agent-invoice.service';
import { AgentPaymentService } from './services/agent-payment.service';
import { ExpenseAccountingService } from './services/expense-accounting.service';
import { AgentInvoiceRepository } from './repositories/agent-invoice.repository';
import { AgentPaymentRepository } from './repositories/agent-payment.repository';
import { AccountingEvent } from '../entities/accounting-event.entity';
import { AccountingEventMappingLine } from '../entities/accounting-event-mapping-line.entity';
import { ApInvoiceState } from '../entities/ap-invoice-state.entity';
import { PostingModule } from '../posting/posting.module';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';
import { BankSlipModule } from '../bank-slip/bank-slip.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AccountingEvent, AccountingEventMappingLine, ApInvoiceState]),
    PostingModule,
    FiscalPeriodModule,
    BankSlipModule,
  ],
  controllers: [AgentInvoiceController, AgentPaymentController],
  providers: [
    AgentInvoiceService,
    AgentPaymentService,
    ExpenseAccountingService,
    AgentInvoiceRepository,
    AgentPaymentRepository,
  ],
})
export class ExpensesModule {}