// src/modules/accounting/cashier/cashier.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CashierController } from './controllers/cashier.controller';
import { CashierService } from './services/cashier.service';
import { CashierRepository } from './repositories/cashier.repository';

import { StiInvoice } from '../integration/entities/sti-invoice.entity';
import { SalesHead } from '../integration/entities/sales-head.entity';
import { ClientMaster } from '../integration/entities/client-master.entity';
import { ClientContactDetails } from '../integration/entities/client-contact-details.entity';
import { StiExpenseDetails } from '../entities/sti_expense_details.entity';
import { CashTransactionRepository } from './repositories/cash-transaction.repository';
import { CashTransaction } from '../entities/cash-transaction.entity';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';
@Module({
  imports: [
    // Sales DB (read-only from this module's perspective) -- unchanged.
    TypeOrmModule.forFeature(
      [StiInvoice, SalesHead, ClientMaster, ClientContactDetails],
      'sales',
    ),
    // Accounts DB (default connection) -- where the Confirm Payment
    // snapshot is written. No connection name = default connection.
    TypeOrmModule.forFeature([StiExpenseDetails, CashTransaction]),
  ],
  controllers: [CashierController],
  providers: [CashierService, CashierRepository, CashTransactionRepository, JwtAuthGuard],
  exports: [CashierService, CashTransactionRepository],
})
export class CashierModule {}