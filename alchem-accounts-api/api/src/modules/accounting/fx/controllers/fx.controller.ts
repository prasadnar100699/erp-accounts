// src/modules/accounting/fx/controllers/fx.controller.ts
import { Controller, Get, Post, Delete, Body, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { FxInvoiceService } from '../services/fx-invoice.service';
import { FxRateService } from '../services/fx-rate.service';
import { FxValidationService } from '../services/fx-validation.service';
import { FxRevaluationService } from '../services/fx-revaluation.service';
import { FxInvoiceQueryDto } from '../dto/fx-invoice-query.dto';
import { SaveDailyRatesBulkDto } from '../dto/save-daily-rates-bulk.dto';
import { AddRateDto } from '../dto/add-rate.dto';
import { FxSettlementService } from '../services/fx-settlement.service';

@ApiTags('FX')
@Controller('fx')
export class FxController {
  constructor(
    private readonly fxInvoiceService: FxInvoiceService,
    private readonly fxRateService: FxRateService,
    private readonly fxValidationService: FxValidationService,
    private readonly fxRevaluationService: FxRevaluationService,
    private readonly fxSettlementService: FxSettlementService,
  ) {}

  @Get('invoices')
  @ApiQuery({ name: 'module', enum: ['AP', 'AR'], required: true })
  @ApiQuery({ name: 'skip', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getFxInvoices(@Query() query: FxInvoiceQueryDto) {
    return this.fxInvoiceService.getInvoices(query.module, query.skip, query.limit);
  }

  @Post('add-rate')
  async addRate(@Body() dto: AddRateDto) {
    return this.fxRateService.addRate(dto);
  }

  @Get('daily-rates/setup')
  async getDailyRatesSetup(@Query('rate_date') rateDate: string) {
    return this.fxRateService.getDailyRatesSetup(rateDate);
  }

  @Get('daily-rates')
  async getDailyRates(@Query('skip') skip = '0', @Query('limit') limit = '20') {
    return this.fxRateService.getDailyRates(Number(skip), Number(limit));
  }

  @Delete('daily-rates/:rateId')
  async deleteDailyRate(
    @Param('rateId', ParseIntPipe) rateId: number,
    @Query('company_key', ParseIntPipe) companyKey: number,
  ) {
    return this.fxRateService.deleteDailyRate(rateId, companyKey);
  }

  @Post('daily-rates/bulk')
  async saveDailyRatesBulk(@Body() dto: SaveDailyRatesBulkDto) {
    return this.fxRateService.saveDailyRatesBulk(
      dto.rate_date,
      dto.rates,
      dto.company_key ?? 1,
    );
  }

  @Get('daily-rates/live')
  async getLiveDailyRates() {
    return this.fxRateService.getLiveDailyRates();
  }

  @Get('suggested-rate')
  async getSuggestedRate(@Query('currency') currency: string, @Query('rate_date') rateDate: string) {
    return this.fxRateService.getSuggestedRate(currency, rateDate);
  }

  @Get('validate')
  async validateFx(
    @Query('module') module: string,
    @Query('revaluation_date') revaluationDate: string,
  ) {
    return this.fxValidationService.validateFx(module, revaluationDate);
  }

  @Get('revaluation/preview')
  async getRevaluationPreview(
    @Query('revaluation_date') revaluationDate: string,
    @Query('module') module: string,
  ) {
    return this.fxRevaluationService.getRevaluationPreview(revaluationDate, module);
  }

  @Get('revaluation/accounting-preview')
  async getAccountingPreview(@Query('revaluation_date') revaluationDate: string) {
    return this.fxRevaluationService.getRevaluationAccountingPreview(revaluationDate);
  }

  @Post('revaluation/post')
  async postRevaluation(@Query('revaluation_date') revaluationDate: string) {
    return this.fxRevaluationService.postRevaluation(revaluationDate);
  }

  @Post('revaluation/reverse/:runId')
  async reverseRevaluation(@Param('runId', ParseIntPipe) runId: number) {
    return this.fxRevaluationService.reverseRevaluation(runId);
  }

  @Get('settlements')
  async getSettlementReport(
    @Query('from_date') fromDate?: string,
    @Query('to_date') toDate?: string,
    @Query('transaction_type') transactionType?: string,
    @Query('currency') currency?: string,
    @Query('party_id') partyId?: string,
    @Query('company_key') companyKey?: string,
    @Query('status') status?: string,
    @Query('invoice_number') invoiceNumber?: string,
  ) {
    return this.fxSettlementService.report({
      fromDate, toDate, transactionType, currency, partyId, companyKey, status, invoiceNumber,
    });
  }

  @Get('history')
  async getFxHistory(@Query('skip') skip = '0', @Query('limit') limit = '20') {
    return this.fxRevaluationService.getFxHistory(Number(skip), Number(limit));
  }

  @Get('history/:runId')
  async getFxHistoryDetail(@Param('runId', ParseIntPipe) runId: number) {
    return this.fxRevaluationService.getFxHistoryDetail(runId);
  }
}
