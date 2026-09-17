import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PayrollController } from './controllers/payroll.controller';
import { CashPayrollController } from './controllers/cash-payroll.controller';
import { BankPayrollController } from './controllers/bank-payroll.controller';   // ← NEW

import { SalarySyncService } from './services/salary-sync.service';
import { CashPayrollService } from './services/cash-payroll.service';
import { BankPayrollService } from './services/bank-payroll.service';             // ← NEW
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
    CashPayrollController,
    BankPayrollController,          // ← NEW
  ],
  providers: [
    SalarySyncService,
    CashPayrollService,
    BankPayrollService,             // ← NEW
    SalarySyncRepository,
  ],
  exports: [SalarySyncService, CashPayrollService, BankPayrollService],
})
export class PayrollModule {}