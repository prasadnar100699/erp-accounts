// src/modules/accounting/fx/services/fx-validation.service.ts
import { Injectable, BadRequestException } from '@nestjs/common';
import { FxInvoiceRepository } from '../repositories/fx-invoice.repository';
import { FxDailyRateRepository } from '../repositories/fx-daily-rate.repository';
import { FxRevaluationRepository } from '../repositories/fx-revaluation.repository';
import { FxValidationIssue, FxValidationResult } from '../interfaces/fx-validation-result.interface';

const LOCAL_CURRENCY = (process.env.FX_API_BASE || 'BIF').toUpperCase();

@Injectable()
export class FxValidationService {
  constructor(
    private readonly fxInvoiceRepository: FxInvoiceRepository,
    private readonly fxDailyRateRepository: FxDailyRateRepository,
    private readonly fxRevaluationRepository: FxRevaluationRepository,
  ) {}

  async validateFx(module: string, revaluationDate: string, companyKey: number): Promise<FxValidationResult> {
    const normalizedModule = module.toUpperCase();
    if (normalizedModule !== 'AP' && normalizedModule !== 'AR') {
      throw new BadRequestException('Invalid module');
    }

    const issues: FxValidationIssue[] = [];
    const summary = {
      invoice_rates_missing: 0,
      payment_rates_missing: 0,
      revaluation_rates_missing: 0,
    };

    // Duplicate revaluation check
    const existingRun = await this.fxRevaluationRepository.findPostedRun(
      companyKey,
      normalizedModule,
      revaluationDate,
    );
    if (existingRun) {
      issues.push({
        invoice_id: null,
        invoice_no: '',
        currency: '',
        invoice_date: null,
        payment_date: null,
        status: null,
        outstanding_amount: null,
        invoice_fx_rate: null,
        payment_fx_rate: null,
        required_rate_type: 'REVALUATION',
        type: 'DUPLICATE_REVALUATION',
        date: null,
        message: `Revaluation already posted for ${normalizedModule} on ${revaluationDate}`,
        run_id: existingRun.id,
      });
    }

    // Load available daily-rate currencies for this date — note: Python's
    // original query has no company_key filter here either, preserved as-is.
    const dailyRates = await this.fxDailyRateRepository.findDistinctCurrenciesForDate(revaluationDate, companyKey);
    const availableRates = new Set(dailyRates.map((r) => (r.currency_code || '').toUpperCase()));

    const invoices =
      normalizedModule === 'AP'
        ? await this.fxInvoiceRepository.findAllApInvoiceStateForValidation(companyKey)
        : await this.fxInvoiceRepository.findAllArInvoiceStateForValidation(companyKey);

    const missingRevaluationCurrencies = new Set<string>();

    for (const row of invoices) {
      const currency = (row.currency_code || '').trim().toUpperCase();
      if (currency === LOCAL_CURRENCY) continue;

      const outstandingAmount = Number(row.outstanding_amount ?? 0);

      if (row.invoice_fx_rate == null) {
        summary.invoice_rates_missing += 1;
        issues.push({
          invoice_id: row.source_invoice_id,
          invoice_no: row.invoice_number,
          currency,
          invoice_date: row.invoice_date,
          payment_date: row.payment_date,
          status: row.status,
          outstanding_amount: outstandingAmount,
          invoice_fx_rate: row.invoice_fx_rate,
          payment_fx_rate: row.payment_fx_rate,
          required_rate_type: 'INVOICE',
          type: 'INVOICE_RATE',
          date: row.invoice_date,
          message: 'Invoice FX Rate Missing',
        });
      }

      if (['PAID', 'PARTIAL'].includes(row.status) && row.payment_fx_rate == null) {
        summary.payment_rates_missing += 1;
        issues.push({
          invoice_id: row.source_invoice_id,
          invoice_no: row.invoice_number,
          currency,
          invoice_date: row.invoice_date,
          payment_date: row.payment_date,
          status: row.status,
          outstanding_amount: outstandingAmount,
          invoice_fx_rate: row.invoice_fx_rate,
          payment_fx_rate: row.payment_fx_rate,
          required_rate_type: 'PAYMENT',
          type: 'PAYMENT_RATE',
          date: row.payment_date,
          message: 'Payment FX Rate Missing',
        });
      }

      if (outstandingAmount <= 0) continue;

      if (!availableRates.has(currency) && !missingRevaluationCurrencies.has(currency)) {
        missingRevaluationCurrencies.add(currency);
        summary.revaluation_rates_missing += 1;
        issues.push({
          invoice_id: null,
          invoice_no: 'DAILY RATE',
          currency,
          invoice_date: null,
          payment_date: null,
          status: null,
          outstanding_amount: null,
          invoice_fx_rate: null,
          payment_fx_rate: null,
          required_rate_type: 'REVALUATION',
          type: 'REVALUATION_RATE',
          date: revaluationDate,
          message: `Daily Revaluation Rate Missing for ${currency}`,
        });
      }
    }

    return {
      success: true,
      module: normalizedModule as 'AP' | 'AR',
      revaluation_date: revaluationDate,
      passed: issues.length === 0,
      total_issues: issues.length,
      summary,
      issues,
    };
  }
}
