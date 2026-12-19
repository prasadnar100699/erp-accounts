// src/modules/sales-reports/sales-reports.module.ts
//
// Separate module for all Sales reports. Add new reports (credit sales,
// sales summary, ...) as sibling folders next to `cash/`.
// Register in AppModule:  imports: [..., SalesReportsModule]
import { Module } from '@nestjs/common';

import { JwtAuthGuard } from '../../../common/guards/jwt.guard';
import { CashSalesReportController } from './cash/controllers/cash-sales-report.controller';
import { CashSalesReportService } from './cash/services/cash-sales-report.service';
import { CashSalesReportRepository } from './cash/repositories/cash-sales-report.repository';
import { CreditSalesReportController } from '../sales-credit-note/credit/controllers/credit-sales-report.controller';
import { CreditSalesReportService } from '../sales-credit-note/credit/services/credit-sales-report.service';
import { CreditSalesReportRepository } from '../sales-credit-note/credit/repositories/credit-sales-report.repository';
import { ClientSalesReportController } from './client-sales-report.controller';
import { ClientSalesReportService } from './client-sales-report.service';

@Module({
  // Uses the already-configured DataSources: default (Accounts), 'sales', 'users'.
  controllers: [CashSalesReportController, CreditSalesReportController, ClientSalesReportController],
  providers: [
    CashSalesReportService,
    CashSalesReportRepository,
    CreditSalesReportService,
    CreditSalesReportRepository,
    ClientSalesReportService,
    JwtAuthGuard,
  ],
  exports: [CashSalesReportService, CreditSalesReportService],
})
export class SalesReportsModule {}
