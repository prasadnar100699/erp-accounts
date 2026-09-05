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

@Module({
  imports: [
    TypeOrmModule.forFeature([AccountingEvent, AccountingEventMappingLine, ApInvoiceState, AgentPayment]),
    PostingModule,
    FiscalPeriodModule,
    BankSlipModule,
    SyncModule,
  ],
  controllers: [AgentInvoiceController, AgentPaymentController],
  providers: [
    AgentInvoiceService,
    AgentPaymentService,
    AgentInvoiceRepository,
    AgentPaymentRepository,
  ],
})
export class PayablesModule {}