import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AccountingEvent } from '../entities/accounting-event.entity';
import { AccountingEventMappingLine } from '../entities/accounting-event-mapping-line.entity';
import { ChartOfAccount } from '../entities/coa.entity';
import { AccountingEventAdminRepository } from './repositories/accounting-event-admin.repository';
import { AccountingEventMappingLineAdminRepository } from './repositories/accounting-event-mapping-line-admin.repository';
import { AccountingEventsService } from './services/accounting-events.service';
import { AccountingEventsController } from './controllers/accounting-events.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([AccountingEvent, AccountingEventMappingLine, ChartOfAccount]),
  ],
  controllers: [AccountingEventsController],
  providers: [
    AccountingEventAdminRepository,
    AccountingEventMappingLineAdminRepository,
    AccountingEventsService,
  ],
  exports: [AccountingEventsService],
})
export class AccountingEventsModule {
}
