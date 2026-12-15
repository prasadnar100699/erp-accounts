// src/modules/accounting/general-ledger/controllers/general-ledger.controller.ts
import { Controller, Get, Param, Query, ParseIntPipe, Res } from '@nestjs/common';
import type { Response } from 'express';
import { GeneralLedgerService } from '../services/general-ledger.service';
import { GeneralLedgerQueryDto } from '../dto/general-ledger-query.dto';

// ── FIXED ROUTE PREFIX ────────────────────────────────────────────────────
// Removed 'accounting/' so it matches your exact API structural endpoint
// ──────────────────────────────────────────────────────────────────────────
@Controller('general-ledger') 
export class GeneralLedgerController {
  constructor(private readonly glService: GeneralLedgerService) {}

  @Get('accounts/balances')
  getAccountBalances(@Query('account_ids') accountIds: string) {
    return this.glService.getAccountBalances(accountIds);
  }

  @Get('coa/flat')
  getCoaFlat(
    @Query('is_active') isActive?: string,
    @Query('fiscal_period_id') fiscalPeriodId?: string,
  ) {
    return this.glService.getFlatCoaWithBalances(
      isActive === 'true',
      fiscalPeriodId ? Number(fiscalPeriodId) : undefined,
    );
  }


  @Get(':accountId/print-data')
  getGeneralLedgerPrintData(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Query() query: GeneralLedgerQueryDto,
  ) {
    return this.glService.getLedgerPrintData(accountId, query);
  }

  @Get(':accountId/export')
  async exportGeneralLedger(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Query() query: GeneralLedgerQueryDto,
    @Res() response: Response,
  ) {
    const result = await this.glService.exportLedgerToExcel(accountId, query);
    response.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    response.setHeader('Content-Disposition', `attachment; filename="${result.fileName}"`);
    response.setHeader('Content-Length', result.buffer.length);
    response.end(result.buffer);
  }

  @Get(':accountId')
  getGeneralLedgerView(
    @Param('accountId', ParseIntPipe) accountId: number,
    @Query() query: GeneralLedgerQueryDto,
  ) {
    return this.glService.getLedgerView(accountId, query);
  }
}