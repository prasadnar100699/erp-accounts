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
// Entities
import { ApPayment } from '../entities/ap-payment.entity';
import { ApPaymentAudit } from '../entities/ap-payment-audit.entity';
import { ApInvoiceState } from '../entities/ap-invoice-state.entity';

// Repositories
import { ApPaymentRepository } from './repositories/ap-payment.repository';
import { ApAuditRepository } from './repositories/ap-audit.repository';
import { ApInvoiceStateRepository } from './repositories/ap-invoice-state.repository';
import { PaymentWaitingRepository } from './repositories/payment-waiting.repository';
import { PurchaseRepository } from './repositories/purchase.repository';

// Services
import { ApService } from './services/ap.service';
import { SupplierPaymentService } from './services/supplier-payment.service';
import { ApFxRateService } from './services/ap-fx-rate.service';

// Controller
import { ApController } from './controllers/ap.controller';
import { InvoiceDetailsController } from './controllers/invoice-details.controller';
import { BankSlipService } from './services/bank-slip.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      ApPayment,
      ApPaymentAudit,
      ApInvoiceState,
    ]),

    forwardRef(() => PostingModule),

    FiscalPeriodModule,
    VoucherModule,
    PaymentModeModule,
    CurrenciesModule,

    BankModule,
    CoaModule,
    CompanyModule,
    forwardRef(() => BankSlipModule),
  ],

  controllers: [
    ApController,
    InvoiceDetailsController,
  ],

  providers: [
    ApService,
    SupplierPaymentService,
    ApFxRateService,

    // Repositories
    ApPaymentRepository,
    ApAuditRepository,
    ApInvoiceStateRepository,
    PaymentWaitingRepository,
    PurchaseRepository,
    BankSlipService,
  ],

  exports: [
    // Services
    ApService,
    SupplierPaymentService,
    ApFxRateService,

    // Repositories shared with BankSlipModule
    ApPaymentRepository,
    ApAuditRepository,
    ApInvoiceStateRepository,
    PaymentWaitingRepository,
    PurchaseRepository,
  ],
})
export class ApModule {}