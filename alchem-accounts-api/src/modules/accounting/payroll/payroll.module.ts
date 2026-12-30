import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PayrollController } from './controllers/payroll.controller';
import { BankPayrollController } from './controllers/bank-payroll.controller';
import { PayrollAccountingConfigController } from './controllers/payroll-accounting-config.controller';
import { PayrollSourceDiscoveryController } from './controllers/payroll-source-discovery.controller';

import { SalarySyncService } from './services/salary-sync.service';
import { BankPayrollService } from './services/bank-payroll.service';
import { PayrollAccountingConfigService } from './services/payroll-accounting-config.service';
import { PayrollSourceDiscoveryService } from './services/payroll-source-discovery.service';
import { SalarySyncRepository } from './repositories/salary-sync.repository';

import { PostingModule } from '../posting/posting.module';
import { CompanyModule } from '../company/company.module';

import { PayrollTransaction } from '../entities/payroll-transactions.entity';
import { PayrollSourceField } from '../entities/payroll-source-field.entity';
import {
  PayrollComponentMaster,
  PayrollAccountingMapping,
  PayrollAccountingMappingLine,
  PayrollAccountingMappingApproval,
  PayrollAccountingPosting,
  PayrollAccountingPostingLine,
} from './entities';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PayrollTransaction,
      PayrollSourceField,
      PayrollComponentMaster,
      PayrollAccountingMapping,
      PayrollAccountingMappingLine,
      PayrollAccountingMappingApproval,
      PayrollAccountingPosting,
      PayrollAccountingPostingLine,
    ]),
    PostingModule,
    CompanyModule,
  ],
  controllers: [
    PayrollController,
    BankPayrollController,
    PayrollAccountingConfigController,
    PayrollSourceDiscoveryController,
  ],
  providers: [
    SalarySyncRepository,
    SalarySyncService,
    BankPayrollService,
    PayrollAccountingConfigService,
    PayrollSourceDiscoveryService,
  ],
  exports: [
    SalarySyncService,
    BankPayrollService,
    PayrollAccountingConfigService,
  ],
})
export class PayrollModule {}
