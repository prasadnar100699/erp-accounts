
import { Module, forwardRef } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

// Modules
import { PostingModule } from '../posting/posting.module';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';
import { VoucherModule } from '../voucher/voucher.module';
import { PaymentModeModule } from '../payment-mode/payment-mode.module';
import { CurrenciesModule } from '../currency/currency.module';
import { BankModule } from '../bank/bank.module';
import { BankSlipModule } from '../bank-slip/bank-slip.module';
import { CoaModule } from '../coa/coa.module';
import { CompanyModule } from '../company/company.module';
import { FxModule } from '../fx/fx.module';

// Entities
import { ApPayment } from '../entities/ap-payment.entity';
import { ApPaymentAudit } from '../entities/ap-payment-audit.entity';
import { ApInvoiceState } from '../entities/ap-invoice-state.entity';
import { ApPaymentSwiftDocument } from '../entities/ap-payment-swift-document.entity';
import { ApDeletionSaga } from '../entities/ap-deletion-saga.entity';
import { ApPaymentWorkflow } from '../entities/ap-payment-workflow.entity';

// Repositories
import { ApPaymentRepository } from './repositories/ap-payment.repository';
import { ApAuditRepository } from './repositories/ap-audit.repository';
import { ApInvoiceStateRepository } from './repositories/ap-invoice-state.repository';
import { PaymentWaitingRepository } from './repositories/payment-waiting.repository';
import { PurchaseRepository } from './repositories/purchase.repository';
import { ApPaymentWorkflowRepository } from './repositories/ap-payment-workflow.repository';
import { ApSwiftDocumentRepository } from './repositories/ap-swift-document.repository';
import { SupplierLedgerRepository } from './repositories/supplier-ledger.repository';

// Services
import { ApService } from './services/ap.service';
import { SupplierPaymentService } from './services/supplier-payment.service';
import { ApFxRateService } from './services/ap-fx-rate.service';
import { BankSlipService } from './services/bank-slip.service';
import { PaymentDeletionGuardService } from './services/payment-deletion-guard.service';
import { PaymentWorkflowService } from './services/payment-workflow.service';
import { PurchaseInvoiceService } from './services/purchase-invoice.service';
import { SupplierLedgerService } from './services/supplier-ledger.service';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';

// Controllers
import { ApController } from './controllers/ap.controller';
import { InvoiceDetailsController } from './controllers/invoice-details.controller';
import { SupplierLedgerController } from './controllers/supplier-ledger.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      // Existing AP entities
      ApPayment,
      ApPaymentAudit,
      ApInvoiceState,

      // Supplier payment workflow entities
      ApPaymentWorkflow,
      ApPaymentSwiftDocument,
      ApDeletionSaga,
    ]),

    // Accounting posting
    forwardRef(() => PostingModule),

    // Core modules
    FiscalPeriodModule,
    VoucherModule,
    PaymentModeModule,
    CurrenciesModule,
    BankModule,
    CoaModule,
    CompanyModule,
    FxModule,

    // Bank slip integration
    forwardRef(() => BankSlipModule),
  ],

  controllers: [
    ApController,
    InvoiceDetailsController,
    SupplierLedgerController,
  ],

  providers: [
    // Core AP services
    ApService,
    SupplierPaymentService,
    ApFxRateService,
    BankSlipService,

    // Existing repositories
    ApPaymentRepository,
    ApAuditRepository,
    ApInvoiceStateRepository,
    PaymentWaitingRepository,
    PurchaseRepository,
    SupplierLedgerRepository,

    // Supplier payment workflow repositories
    ApPaymentWorkflowRepository,
    ApSwiftDocumentRepository,

    // Supplier payment workflow services
    PaymentDeletionGuardService,
    PaymentWorkflowService,
    PurchaseInvoiceService,
    SupplierLedgerService,
    JwtAuthGuard,
  ],

  exports: [
    // Core AP services
    ApService,
    SupplierPaymentService,
    ApFxRateService,

    // Existing repositories shared with other modules
    ApPaymentRepository,
    ApAuditRepository,
    ApInvoiceStateRepository,
    PaymentWaitingRepository,
    PurchaseRepository,
    SupplierLedgerRepository,

    // Workflow services
    PaymentDeletionGuardService,
    PaymentWorkflowService,

    // Workflow repositories (available to importing modules)
    ApPaymentWorkflowRepository,
    ApSwiftDocumentRepository,
  ],
})
export class ApModule {}
