import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PayrollController } from './controllers/payroll.controller';
import { BankPayrollController } from './controllers/bank-payroll.controller';

import { SalarySyncService } from './services/salary-sync.service';
import { BankPayrollService } from './services/bank-payroll.service';
import { SalarySyncRepository } from './repositories/salary-sync.repository';

import { PostingModule } from '../posting/posting.module';
import { PayrollTransaction } from '../entities/payroll-transactions.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([PayrollTransaction]),
    PostingModule,
  ],
  controllers: [
    PayrollController,
    BankPayrollController,
  ],
  providers: [
    SalarySyncService,
    BankPayrollService,
    SalarySyncRepository,
  ],
  exports: [SalarySyncService, BankPayrollService],
})
export class PayrollModule {}