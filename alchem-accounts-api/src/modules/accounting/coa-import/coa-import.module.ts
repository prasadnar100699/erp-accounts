// src/modules/accounting/coa-import/coa-import.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CoaImportController } from './controllers/coa-import.controller';
import { CoaImportTemplateService } from './services/coa-import-template.service';
import { CoaImportService } from './services/coa-import.service';
import { CoaImportRepository } from './repository/coa-import.repository';

import { ChartOfAccount } from '../entities/coa.entity';
import { CoaModule } from '../coa/coa.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ChartOfAccount]),
    CoaModule, // CoaRepository (findByCode, findAll)
  ],
  controllers: [CoaImportController],
  providers: [
    CoaImportTemplateService,
    CoaImportService,
    CoaImportRepository,
  ],
  exports: [CoaImportRepository],
})
export class CoaImportModule {}
