// src/modules/accounting/fx/controllers/fx.controller.ts
import {
  Controller, Get, Post, Delete, Body, Param, ParseIntPipe, Query,
  UnauthorizedException, NotFoundException, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from 'src/common/guards/jwt.guard';
import { ApiQuery, ApiTags } from '@nestjs/swagger';
import { FxInvoiceService } from '../services/fx-invoice.service';
import { FxRateService } from '../services/fx-rate.service';
import { FxValidationService } from '../services/fx-validation.service';
import { FxRevaluationService } from '../services/fx-revaluation.service';
import { FxInvoiceQueryDto } from '../dto/fx-invoice-query.dto';
import { SaveDailyRatesBulkDto } from '../dto/save-daily-rates-bulk.dto';
import { AddRateDto } from '../dto/add-rate.dto';
import { FxSettlementService } from '../services/fx-settlement.service';
import { CompanyService } from '../../company/company.service';
import type { AuthenticatedUser } from 'src/modules/auth/interfaces/current-user.interface';
import { CurrentUser } from 'src/common/decorators/current-user.decorator';

@ApiTags('FX')
@UseGuards(JwtAuthGuard)
@Controller('fx')
export class FxController {
  constructor(
    private readonly fxInvoiceService: FxInvoiceService,
    private readonly fxRateService: FxRateService,
    private readonly fxValidationService: FxValidationService,
    private readonly fxRevaluationService: FxRevaluationService,
    private readonly fxSettlementService: FxSettlementService,
    private readonly companyService: CompanyService,
  ) {}

  private async authenticatedCompanyKey(user: AuthenticatedUser): Promise<number> {
    if (!user) throw new UnauthorizedException('Authentication required');

    const rawUserKey = user.user_key ?? user.id;
    let companyKey: string | number | null = null;

    if (rawUserKey != null && Number.isSafeInteger(Number(rawUserKey)) && Number(rawUserKey) > 0) {
      companyKey = await this.companyService.getCompanyKeyForUser(Number(rawUserKey));
    }

    if (!companyKey) {
      const identity = (user as any).username ?? (user as any).email;
      if (identity && typeof this.companyService.getCompanyKeyForUserIdentity === 'function') {
        companyKey = await this.companyService.getCompanyKeyForUserIdentity(identity);
      }
    }

    const parsed = Number(companyKey);
    if (!Number.isSafeInteger(parsed) || parsed <= 0) {
      throw new NotFoundException('Company not found for logged-in user');
    }
    return parsed;
  }

  @Get('invoices')
  @ApiQuery({ name: 'module', enum: ['AP', 'AR'], required: true })
  @ApiQuery({ name: 'skip', required: false, type: Number })
  @ApiQuery({ name: 'limit', required: false, type: Number })
  async getFxInvoices(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: FxInvoiceQueryDto,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxInvoiceService.getInvoices(query.module, companyKey, query.skip, query.limit);
  }

  @Post('add-rate')
  async addRate(@CurrentUser() user: AuthenticatedUser, @Body() dto: AddRateDto) {
    const companyKey = await this.authenticatedCompanyKey(user);
    dto.company_key = companyKey;
    dto.changed_by = Number(user?.user_key ?? user?.id) || undefined;
    return this.fxRateService.addRate(dto, companyKey);
  }

  @Get('daily-rates/setup')
  async getDailyRatesSetup(
    @CurrentUser() user: AuthenticatedUser,
    @Query('rate_date') rateDate: string,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxRateService.getDailyRatesSetup(rateDate, companyKey);
  }

  @Get('daily-rates')
  async getDailyRates(
    @CurrentUser() user: AuthenticatedUser,
    @Query('skip') skip = '0',
    @Query('limit') limit = '20',
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxRateService.getDailyRates(companyKey, Number(skip), Number(limit));
  }

  @Delete('daily-rates/:rateId')
  async deleteDailyRate(
    @CurrentUser() user: AuthenticatedUser,
    @Param('rateId', ParseIntPipe) rateId: number,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxRateService.deleteDailyRate(rateId, companyKey);
  }

  @Post('daily-rates/bulk')
  async saveDailyRatesBulk(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: SaveDailyRatesBulkDto,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxRateService.saveDailyRatesBulk(dto.rate_date, dto.rates, companyKey);
  }

  @Get('daily-rates/live')
  async getLiveDailyRates(@Query('rate_date') rateDate?: string) {
    return this.fxRateService.getLiveDailyRates(rateDate);
  }

  @Get('suggested-rate')
  async getSuggestedRate(
    @CurrentUser() user: AuthenticatedUser,
    @Query('currency') currency: string,
    @Query('rate_date') rateDate: string,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxRateService.getSuggestedRate(currency, rateDate, companyKey);
  }

  @Get('validate')
  async validateFx(
    @CurrentUser() user: AuthenticatedUser,
    @Query('module') module: string,
    @Query('revaluation_date') revaluationDate: string,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxValidationService.validateFx(module, revaluationDate, companyKey);
  }

  @Get('revaluation/preview')
  async getRevaluationPreview(
    @CurrentUser() user: AuthenticatedUser,
    @Query('revaluation_date') revaluationDate: string,
    @Query('module') module = 'AP',
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);

    return this.fxRevaluationService.getRevaluationPreview(
      revaluationDate,
      companyKey,
      module,
    );
  }

  @Get('revaluation/accounting-preview')
  async getAccountingPreview(
    @CurrentUser() user: AuthenticatedUser,
    @Query('revaluation_date') revaluationDate: string,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxRevaluationService.getRevaluationAccountingPreview(revaluationDate, companyKey);
  }

  @Post('revaluation/post')
  async postRevaluation(
    @CurrentUser() user: AuthenticatedUser,
    @Query('revaluation_date') revaluationDate: string,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxRevaluationService.postRevaluation(revaluationDate, companyKey);
  }

  @Post('revaluation/reverse/:runId')
  async reverseRevaluation(
    @CurrentUser() user: AuthenticatedUser,
    @Param('runId', ParseIntPipe) runId: number,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxRevaluationService.reverseRevaluation(runId, companyKey);
  }

  @Get('settlements')
  async getSettlementReport(
    @CurrentUser() user: AuthenticatedUser,
    @Query('from_date') fromDate?: string,
    @Query('to_date') toDate?: string,
    @Query('transaction_type') transactionType?: string,
    @Query('currency') currency?: string,
    @Query('party_id') partyId?: string,
    @Query('status') status?: string,
    @Query('invoice_number') invoiceNumber?: string,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxSettlementService.report({
      fromDate, toDate, transactionType, currency, partyId,
      companyKey: String(companyKey), status, invoiceNumber,
    });
  }

  @Get('history')
  async getFxHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Query('skip') skip = '0',
    @Query('limit') limit = '20',
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxRevaluationService.getFxHistory(companyKey, Number(skip), Number(limit));
  }

  @Get('history/:runId')
  async getFxHistoryDetail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('runId', ParseIntPipe) runId: number,
  ) {
    const companyKey = await this.authenticatedCompanyKey(user);
    return this.fxRevaluationService.getFxHistoryDetail(runId, companyKey);
  }
}
