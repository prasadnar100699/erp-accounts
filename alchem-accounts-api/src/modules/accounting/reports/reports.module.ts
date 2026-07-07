// src/modules/accounting/reports/reports.module.ts
import { Module } from '@nestjs/common';

import { FiscalPeriodModule } from '../fiscal-period/fiscal-period.module';

import { ReportsController } from './controllers/reports.controller';
import { BalanceSheetController } from './controllers/balance-sheet.controller';
import { ProfitLossController } from './controllers/profit-loss.controller';
import { CashFlowController } from './controllers/cash-flow.controller';

import { ReportsRepository } from './repositories/reports.repository';

import { TrialBalanceService } from './services/trial-balance.service';
import { ProfitLossService } from './services/profit-loss.service';
import { CashFlowService } from './services/cash-flow.service';
import { BalanceSheetService } from './services/balance-sheet.service';
import { ReportsService } from './services/reports.service';

@Module({
  imports: [FiscalPeriodModule],
  controllers: [
    ReportsController,
    BalanceSheetController,
    ProfitLossController,
    CashFlowController,
  ],
  providers: [
    ReportsRepository,
    TrialBalanceService,
    ProfitLossService,
    CashFlowService,
    BalanceSheetService,
    ReportsService,
  ],
  exports: [
    TrialBalanceService,
    ProfitLossService,
    CashFlowService,
    BalanceSheetService,
    ReportsService,
  ],
})
export class ReportsModule {}