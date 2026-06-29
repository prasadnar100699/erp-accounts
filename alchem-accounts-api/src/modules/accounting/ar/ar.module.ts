// src/modules/accounting/ar/ar.module.ts
import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Entities
import { ARReceipt } from '../entities/ar-receipt.entity';
import { ARReceiptAllocation } from '../entities/ar-receipt-allocation.entity';
import { ARReceiptPaymentDetail } from '../entities/ar-receipt-payment-detail.entity';
import { ARUnallocatedBalance } from '../entities/ar-unallocated-balance.entity';
import { ARAuditLog } from '../entities/ar-audit-log.entity';
import { ARInvoiceState } from '../entities/ar-invoice-state.entity';
import { ARDebtorAccount } from '../entities/ar-debtor-account.entity';
import { ARManualAdjustment } from '../entities/ar-manual-adjustment.entity';
import { ARLedger } from '../entities/ar-ledger.entity';

// Modules
import { PostingModule } from '../posting/posting.module';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';

// Repositories
import { ARReceiptRepository } from './repositories/ar-receipt.repository';
import { ARReceiptAllocationRepository } from './repositories/ar-receipt-allocation.repository';
import { ARReceiptPaymentDetailRepository } from './repositories/ar-receipt-payment-detail.repository';
import { ARUnallocatedBalanceRepository } from './repositories/ar-unallocated-balance.repository';
import { ARAuditRepository } from './repositories/ar-audit.repository';
import { ARInvoiceStateRepository } from './repositories/ar-invoice-state.repository';
import { ARDebtorAccountRepository } from './repositories/ar-debtor-account.repository';
import { ARCustomerRepository } from './repositories/ar-customer.repository';
import { ARBankRepository } from './repositories/ar-bank.repository';
import { ARManualAdjustmentRepository } from './repositories/ar-manual-adjustment.repository';
import { ARLedgerRepository } from './repositories/ar-ledger.repository';

// Services
import { ARService } from './services/ar.service';
import { ReceiptAllocationService } from './services/receipt-allocation.service';
import { ReceiptPaymentService } from './services/receipt-payment.service';
import { ReceiptAuditService } from './services/receipt-audit.service';
import { ReceiptNumberService } from './services/receipt-number.service';

// Controllers
import { ARController } from './controllers/ar.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ARReceipt,
      ARReceiptAllocation,
      ARReceiptPaymentDetail,
      ARUnallocatedBalance,
      ARAuditLog,
      ARInvoiceState,
      ARDebtorAccount,
      ARManualAdjustment,
      ARLedger,
    ]),
    forwardRef(() => PostingModule),
    FiscalPeriodModule,
  ],
  controllers: [ARController],
  providers: [
    ARService,
    ReceiptAllocationService,
    ReceiptPaymentService,
    ReceiptAuditService,
    ReceiptNumberService,

    // Repositories
    ARReceiptRepository,
    ARReceiptAllocationRepository,
    ARReceiptPaymentDetailRepository,
    ARUnallocatedBalanceRepository,
    ARAuditRepository,
    ARInvoiceStateRepository,
    ARDebtorAccountRepository,
    ARCustomerRepository,
    ARBankRepository,
    ARManualAdjustmentRepository,
    ARLedgerRepository,
  ],
  exports: [ARService],
})
export class ARModule {}