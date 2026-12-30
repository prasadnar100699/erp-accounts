// src/modules/accounting/cashier-unified/cashier.module.ts
import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CashierController } from './controllers/cashier.controller';
import { CashierService } from './services/cashier.service';
import { CashHistoryDetailService } from './services/cash-history-detail.service';
import { CashVoucherService } from './services/cash-voucher.service';
import { CashierRepository } from './repositories/cashier.repository';
import { CashTransactionRepository } from './repositories/cash-transaction.repository';
import { CashVoucherRepository } from './repositories/cash-voucher.repository';
import { DocumentsModule } from '../documents/documents.module';
import { StiInvoice } from '../integration/entities/sti-invoice.entity';
import { SalesHead } from '../integration/entities/sales-head.entity';
import { ClientMaster } from '../integration/entities/client-master.entity';
import { ClientContactDetails } from '../integration/entities/client-contact-details.entity';
import { StiExpenseDetails } from '../entities/sti_expense_details.entity';
import { StiCashierPaymentGroup } from '../entities/sti-cashier-payment-group.entity';
import { StiCashierPaymentGroupItem } from '../entities/sti-cashier-payment-group-item.entity';
import { CashTransaction } from '../entities/cash-transaction.entity';
import { JwtAuthGuard } from '../../../common/guards/jwt.guard';
import { CashVoucherPrintService } from './services/cash-voucher-print.service';
import { forwardRef } from '@nestjs/common';
import { PostingModule } from '../posting/posting.module';
import { SyncModule } from '../sync/sync.module';
import { CashSalesRepository } from './repositories/cash-sales.repository';
import { CashSalesReceiveService } from './services/cash-sales-receive.service';
import { CashReceiveVoucherPrintService } from './services/cash-receive-voucher-print.service';
import { StiTriggerService } from '../ar/services/sti-trigger.service';
import { CashEmployeeExpenseService } from './services/cash-employee-expense.service';
import { CompanyModule } from '../company/company.module';
import { ARModule } from '../ar/ar.module';
import { CashierCustomerReceiptService } from './services/cashier-customer-receipt.service';
import { PaymentModeRulesService } from './services/payment-mode-rules.service';
import { ARReceipt } from '../entities/ar-receipt.entity';
import { ARReceiptAllocation } from '../entities/ar-receipt-allocation.entity';
import { ARInvoiceState } from '../entities/ar-invoice-state.entity';
import { CreditClientPaymentService } from './services/credit-client-payment.service';
import { CashierCashTransactionService } from './services/cashier-cash-transaction.service';
import { CashHandover } from '../entities/cash-handover.entity';
import { CashHandoverController } from './controllers/cash-handover.controller';
import { CashHandoverService } from './services/cash-handover.service';
import { CashHandoverPrintService } from './services/cash-handover-print.service';
import { VoucherModule } from '../voucher/voucher.module';
import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';
import { DailyCashReportLine } from '../entities/daily-cash-report-line.entity';
import { OtherCashReceived } from '../entities/other-cash-received.entity';
import { OtherCashReceivedController } from './controllers/other-cash-received.controller';
import { OtherCashReceivedAccountsController } from './controllers/other-cash-received-accounts.controller';
import { OtherCashReceivedService } from './services/other-cash-received.service';
import { DailyCashReport } from '../entities/daily-cash-report.entity';



@Module({
  imports: [
    TypeOrmModule.forFeature([StiInvoice, SalesHead, ClientMaster, ClientContactDetails], 'sales'),
    TypeOrmModule.forFeature([
      StiExpenseDetails,
      StiCashierPaymentGroup,
      StiCashierPaymentGroupItem,
      CashTransaction,
      ARReceipt,
      ARReceiptAllocation,
      ARInvoiceState,
      CashHandover,
      DailyCashReport,
      DailyCashReportLine,
      OtherCashReceived,
    ]),
    VoucherModule,
    FiscalPeriodModule,
    forwardRef(() => PostingModule),   // EventPostingService
    forwardRef(() => SyncModule),
    forwardRef(() => DocumentsModule),
    forwardRef(() => ARModule),
    CompanyModule,
  ],
  controllers: [CashierController, CashHandoverController, OtherCashReceivedController, OtherCashReceivedAccountsController],
  providers: [
    CashierService,
    CashHistoryDetailService,
    CashVoucherService,
    CashierRepository,
    CashTransactionRepository,
    CashVoucherPrintService,
    CashReceiveVoucherPrintService,
    CashVoucherRepository,
    JwtAuthGuard,
    CashSalesRepository,
    CashSalesReceiveService,
    StiTriggerService,
    CashEmployeeExpenseService,
    CashierCustomerReceiptService,
    PaymentModeRulesService,
    CreditClientPaymentService,
    CashierCashTransactionService,
    CashHandoverService,
    CashHandoverPrintService,
    OtherCashReceivedService,
  ],
  exports: [
    CashierService,
    CashTransactionRepository,
    CashVoucherService,
    CashVoucherPrintService,
    CashReceiveVoucherPrintService,
    CashSalesReceiveService,
    CashierCashTransactionService,
    PaymentModeRulesService, // NEW: used by CreditNoteRefundService (SalesCreditNoteModule)
  ],
})
export class CashierModule {}