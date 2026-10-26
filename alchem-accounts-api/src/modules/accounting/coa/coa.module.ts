// src/modules/accounting/coa/coa.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CoaController } from './controllers/coa.controller';
import { CoaService } from './services/coa.service';
import { CoaRepository } from './repositories/coa.repository';
import { ChartOfAccount } from '../entities/coa.entity';
import { CompanyModule } from '../company/company.module';

@Module({
  imports: [TypeOrmModule.forFeature([ChartOfAccount]), CompanyModule],
  controllers: [CoaController],
  providers: [CoaService, CoaRepository],
  // ── UPDATED EXPORTS ───────────────────────────────────────────────────────
  // Export CoaRepository so GeneralLedgerModule can safely inject it
  // ──────────────────────────────────────────────────────────────────────────
  exports: [CoaService, CoaRepository], 
})
export class CoaModule {}