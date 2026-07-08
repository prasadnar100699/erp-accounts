import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { AuditLog } from './entities/audit-log.entity';

import { AuditController } from './controllers/audit.controller';

import { AuditRepository } from './repositories/audit.repository';

import { AuditService } from './services/audit.service';
import { AuditLogService } from './services/audit-log.service';
import { AuditSummaryService } from './services/audit-summary.service';
import { AuditExportService } from './services/audit-export.service';

import {
  GLAuditProvider,
  APAuditProvider,
  ARAuditProvider,
  ExpenseAuditProvider,
  FXAuditProvider,
  SyncAuditProvider,
  TechnicalAuditProvider,
} from './providers';

@Module({
  imports: [TypeOrmModule.forFeature([AuditLog])],

  controllers: [AuditController],

  providers: [
    // Providers - each one only knows its own tables.
    GLAuditProvider,
    APAuditProvider,
    ARAuditProvider,
    ExpenseAuditProvider,
    FXAuditProvider,
    SyncAuditProvider,
    TechnicalAuditProvider,

    // Aggregator
    AuditRepository,

    // Services
    AuditService,
    AuditLogService,
    AuditSummaryService,
    AuditExportService,
  ],

  exports: [AuditLogService, AuditRepository],
})
export class AuditModule {}
