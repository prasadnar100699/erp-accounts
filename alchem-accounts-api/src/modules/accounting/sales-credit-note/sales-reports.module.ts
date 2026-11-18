// src/modules/accounting/sales-reports/sales-reports.module.ts
//
// Separate module for all Sales reports (cash + credit). Add new reports as
// sibling folders next to `cash/` and `credit/`.
import { Module } from '@nestjs/common';

import { JwtAuthGuard } from '../../../common/guards/jwt.guard';
import { CashSalesReportController } from '../sales-reports/cash/controllers/cash-sales-report.controller';
import { CashSalesReportService } from '../sales-reports/cash/services/cash-sales-report.service';
import { CashSalesReportRepository } from '../sales-reports/cash/repositories/cash-sales-report.repository';
import { CreditSalesReportController } from './credit/controllers/credit-sales-report.controller';
import { CreditSalesReportService } from './credit/services/credit-sales-report.service';
import { CreditSalesReportRepository } from './credit/repositories/credit-sales-report.repository';

@Module({
  // Uses the already-configured DataSources: default (Accounts), 'sales', 'users'.
  controllers: [CashSalesReportController, CreditSalesReportController],
  providers: [
    CashSalesReportService,
    CashSalesReportRepository,
    CreditSalesReportService,
    CreditSalesReportRepository,
    JwtAuthGuard,
  ],
  exports: [CashSalesReportService, CreditSalesReportService],
})
export class SalesReportsModule {}
