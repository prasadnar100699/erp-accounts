// src/modules/accounting/ar/ar.module.ts
import { Module, forwardRef } from '@nestjs/common';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';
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
import { VoucherModule } from '../voucher/voucher.module'; // 1. Import VoucherModule
import { PaymentModeModule } from '../payment-mode/payment-mode.module'; // Ensure payment mode is here if needed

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
import { ARSalesPrintRepository } from './repositories/ar-sales-print.repository';
import { ARManualAdjustmentRepository } from './repositories/ar-manual-adjustment.repository';
import { ARLedgerRepository } from './repositories/ar-ledger.repository';
import { SalesRepository } from '../sync/repositories/sales.repository';
import { ARAgingRepository } from './repositories/ar-aging.repository';

// Services
import { ARService } from './services/ar.service';
import { ReceiptValidationService } from './services/receipt-validation.service';
import { ReceiptWorkflowService } from './services/receipt-workflow.service';
import { DebtorBalanceService } from './services/debtor-balance.service';
import { UnallocatedBalanceService } from './services/unallocated-balance.service';
import { ReceiptAllocationService } from './services/receipt-allocation.service';
import { ReceiptPaymentService } from './services/receipt-payment.service';
import { ReceiptAuditService } from './services/receipt-audit.service';
import { StiTriggerService } from './services/sti-trigger.service';
import { ARSalesPrintService } from './services/ar-sales-print.service';
import { ARCreditInvoiceRepository } from './repositories/ar-credit-invoice.repository';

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
      ARAgingRepository,
    ]),
    forwardRef(() => PostingModule),
    FiscalPeriodModule, // 2. Cleanly provides FiscalPeriodService to AR context
    VoucherModule,      // 3. Cleanly provides VoucherNumberService to AR context
    PaymentModeModule,  // 4. Provides PaymentModeRepository to ReceiptValidationService
  ],
  controllers: [ARController],
  providers: [
    ARService,
    ReceiptValidationService,
    ReceiptWorkflowService,
    DebtorBalanceService,
    UnallocatedBalanceService,
    ReceiptAllocationService,
    ReceiptPaymentService,
    ReceiptAuditService,
    StiTriggerService,
    ARSalesPrintService,
    SalesRepository,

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
    ARSalesPrintRepository,
    ARManualAdjustmentRepository,
    ARLedgerRepository,
    ARAgingRepository,
    ARCreditInvoiceRepository,
    JwtAuthGuard,
  ],
  exports: [ARService],
})
export class ARModule {}