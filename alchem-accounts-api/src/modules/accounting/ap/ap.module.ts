// src/modules/accounting/ap/ap.module.ts
import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Entities
// import { ApPayment } from '../entities/ap-payment.entity';
// import { ApPaymentAllocation } from '../entities/ap-payment-allocation.entity';
// import { ApBankSlip } from '../entities/ap-bank-slip.entity';
// import { ApSwiftUpload } from '../entities/ap-swift-upload.entity';
// import { ApAuditLog } from '../entities/ap-audit-log.entity';
// import { ApInvoiceState } from '../entities/ap-invoice-state.entity';
// import { ApSupplierAccount } from '../entities/ap-supplier-account.entity';
// import { ApLedger } from '../entities/ap-ledger.entity';

// Modules
import { PostingModule } from '../posting/posting.module';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';
import { VoucherModule } from '../voucher/voucher.module';
import { PaymentModeModule } from '../payment-mode/payment-mode.module';
import { CurrenciesModule } from '../currency/currency.module';
import { BankModule } from '../bank/bank.module';

// Entities
import { ApPayment } from '../entities/ap-payment.entity';

// Repositories
// import { ApPaymentRepository } from './repositories/ap-payment.repository';
// import { ApAllocationRepository } from './repositories/ap-allocation.repository';
// import { BankSlipRepository } from './repositories/bank-slip.repository';
// import { ApAuditRepository } from './repositories/ap-audit.repository';
// import { ApInvoiceStateRepository } from './repositories/ap-invoice-state.repository';
// import { ApSupplierAccountRepository } from './repositories/ap-supplier-account.repository';
// import { ApLedgerRepository } from './repositories/ap-ledger.repository';
// import { PaymentWaitingRepository } from './repositories/payment-waiting.repository';
// import { PurchaseRepository } from './repositories/purchase.repository';

// Services
import { ApService } from './services/ap.service';
// import { ApPaymentService } from './services/ap-payment.service';
// import { ApAllocationService } from './services/ap-allocation.service';
// import { ApInvoiceStateService } from './services/ap-invoice-state.service';
// import { ApBalanceService } from './services/ap-balance.service';
// import { ApValidationService } from './services/ap-validation.service';
// import { ApWorkflowService } from './services/ap-workflow.service';
// import { ApLedgerService } from './services/ap-ledger.service';
// import { SupplierPaymentService } from './services/supplier-payment.service';
// import { BankSlipService } from './services/bank-slip.service';
// import { SwiftService } from './services/swift.service';
// import { ApAuditService } from './services/ap-audit.service';

// Controllers
import { ApController } from './controllers/ap.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApPayment,
    ]),
    forwardRef(() => PostingModule),
    FiscalPeriodModule,
    VoucherModule,
    PaymentModeModule,
    CurrenciesModule,
    BankModule,
  ],
  controllers: [ApController],
  providers: [
    ApService,
    // ApPaymentService,
    // ApAllocationService,
    // ApInvoiceStateService,
    // ApBalanceService,
    // ApValidationService,
    // ApWorkflowService,
    // ApLedgerService,
    // SupplierPaymentService,
    // BankSlipService,
    // SwiftService,
    // StiTriggerService,
    // ApAuditService,

    // // Repositories
    // ApPaymentRepository,
    // ApAllocationRepository,
    // BankSlipRepository,
    // ApAuditRepository,
    // ApInvoiceStateRepository,
    // ApSupplierAccountRepository,
    // ApLedgerRepository,
    // PaymentWaitingRepository,
    // PurchaseRepository,
  ],
  exports: [ApService],
})
export class ApModule {}