// src/modules/accounting/coa/coa.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CoaController } from './controllers/coa.controller';
import { CoaService } from './services/coa.service';
import { CoaRepository } from './repositories/coa.repository';
import { CoaAuditService } from './audit/coa-audit.service';
import { CoaPrimaryGroupSeeder } from './services/coa-primary-group.seeder';
import { ChartOfAccount } from '../entities/coa.entity';
// NOTE: also add CoaAuditLog to the `entities` array of your TypeORM root
// config (or rely on autoLoadEntities) so the coa_audit_logs table is known.
import { CoaAuditLog } from '../entities/coa-audit-log.entity';
import { CompanyModule } from '../company/company.module';
import { ApprovalModule } from '../../approval/approval.module';

@Module({
  imports: [TypeOrmModule.forFeature([ChartOfAccount, CoaAuditLog]), CompanyModule, ApprovalModule],
  controllers: [CoaController],
  providers: [CoaService, CoaRepository, CoaAuditService, CoaPrimaryGroupSeeder],
  // CoaRepository is exported for GeneralLedgerModule; CoaAuditService is
  // exported so the import modules can write audit rows too.
  exports: [CoaService, CoaRepository, CoaAuditService],
})
export class CoaModule {}
