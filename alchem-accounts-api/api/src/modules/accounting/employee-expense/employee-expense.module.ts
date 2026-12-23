// src/modules/accounting/employee-expense/employee-expense.module.ts
import { Module } from '@nestjs/common';
import { EmployeeExpenseController } from './controllers/employee-expense.controller';
import { EmployeeExpenseService } from './services/employee-expense.service';
import { EmployeeExpenseRepository } from './repositories/employee-expense.repository';
import { VoucherModule } from '../voucher/voucher.module';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';
import { TypeOrmModule } from '@nestjs/typeorm';
import { EmployeeExpenseAccounting } from '../entities/employee-expense-accounting.entity';
import { EmployeeExpensePayment } from '../entities/employee-expense-payment.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([EmployeeExpenseAccounting, EmployeeExpensePayment]),
    VoucherModule,
    FiscalPeriodModule,
  ],
  controllers: [EmployeeExpenseController],
  providers: [EmployeeExpenseService, EmployeeExpenseRepository],
  exports: [EmployeeExpenseService, EmployeeExpenseRepository],
})
export class EmployeeExpenseModule {}
