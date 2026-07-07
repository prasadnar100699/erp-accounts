// src/modules/accounting/fx/services/fx-rate.service.ts
import { Injectable, BadRequestException, Logger } from '@nestjs/common';
import axios from 'axios';
import { FxDailyRateRepository } from '../repositories/fx-daily-rate.repository';
import { FxRateHistoryRepository } from '../repositories/fx-rate-history.repository';
import { FxInvoiceRepository } from '../repositories/fx-invoice.repository';
import { FxValidator } from '../validators/fx.validator';
import { DailyRateItemDto } from '../dto/daily-rate-item.dto';
import { AddRateDto } from '../dto/add-rate.dto';

const LOCAL_CURRENCY = (process.env.FX_API_BASE || 'BIF').toUpperCase();
const FX_API_URL = process.env.FX_API_URL;
const FX_API_ENABLED = process.env.FX_API_ENABLED === 'true';

@Injectable()
export class FxRateService {
  private readonly logger = new Logger(FxRateService.name);

  constructor(
    private readonly fxDailyRateRepository: FxDailyRateRepository,
    private readonly fxRateHistoryRepository: FxRateHistoryRepository,
    private readonly fxInvoiceRepository: FxInvoiceRepository,
    private readonly fxValidator: FxValidator,
  ) {}

  async getDailyRates(skip = 0, limit = 20) {
    const total = await this.fxDailyRateRepository.count();
    const rows = await this.fxDailyRateRepository.findPaginated(skip, limit);

    return {
      success: true,
      data: rows.map((row) => ({
        rate_id: row.rate_id,
        rate_date: String(row.rate_date),
        currency: row.currency_code,
        rate: Number(row.exchange_rate),
        source: 'Manual',
        created_by: '',
        created_at: row.created_at ? String(row.created_at) : null,
      })),
      total,
      skip,
      limit,
    };
  }

  async saveDailyRatesBulk(rateDate: string, rates: DailyRateItemDto[]) {
    if (!rates || rates.length === 0) {
      throw new BadRequestException('No exchange rates supplied');
    }

    let savedCount = 0;

    for (const item of rates) {
      const currencyCode = item.currency.toUpperCase().trim();
      let exchangeRate = Number(item.rate);

      if (currencyCode === LOCAL_CURRENCY) {
        exchangeRate = 1;
      }

      this.fxValidator.assertPositiveRate(exchangeRate, currencyCode);

      await this.fxDailyRateRepository.upsert(rateDate, currencyCode, exchangeRate);
      savedCount += 1;
    }

    return {
      success: true,
      message: 'Daily rates saved successfully',
      local_currency: LOCAL_CURRENCY,
      count: savedCount,
    };
  }

  async getLiveDailyRates() {
    if (!FX_API_ENABLED) {
      throw new BadRequestException('FX API disabled');
    }

    let data: any;
    try {
      const response = await axios.get(`${FX_API_URL}/${LOCAL_CURRENCY}`, { timeout: 30000 });
      data = response.data;
    } catch (err: any) {
      throw new BadRequestException(`Unable to fetch live FX rates: ${err.message}`);
    }

    const rates = data?.rates ?? {};
    const currencies = await this.fxDailyRateRepository.findActiveCurrencies();

    const result = currencies.map((row) => {
      const currencyCode = (row.currency_code || '').trim().toUpperCase();
      const currencyName = (row.currency_name || '').trim();

      if (currencyCode === LOCAL_CURRENCY) {
        return {
          currency: currencyCode,
          currency_name: currencyName,
          is_local_currency: true,
          live_rate: 1.0,
        };
      }

      const apiRate = rates[currencyCode];
      let liveRate: number | null = null;

      if (apiRate != null) {
        try {
          const parsed = Number(apiRate);
          if (parsed > 0) {
            // Example: API gives 1 BIF = 0.000335 USD; we need 1 USD = 2985.07 BIF
            liveRate = Math.round((1 / parsed) * 1e6) / 1e6;
          }
        } catch {
          liveRate = null;
        }
      }

      return {
        currency: currencyCode,
        currency_name: currencyName,
        is_local_currency: false,
        live_rate: liveRate,
      };
    });

    return {
      success: true,
      local_currency: LOCAL_CURRENCY,
      base_currency: LOCAL_CURRENCY,
      provider: 'open.er-api.com',
      updated_at: data?.time_last_update_utc ?? null,
      currencies: result,
    };
  }

  async getSuggestedRate(currency: string, rateDate: string) {
    const normalizedCurrency = currency.toUpperCase().trim();

    const saved = await this.fxDailyRateRepository.findByCurrencyAndDate(normalizedCurrency, rateDate);
    if (saved) {
      return {
        success: true,
        currency: normalizedCurrency,
        rate_date: rateDate,
        source: 'DATABASE',
        suggested_rate: Number(saved.exchange_rate),
      };
    }

    try {
      const response = await axios.get(`${FX_API_URL}/${LOCAL_CURRENCY}`, { timeout: 30000 });
      const apiRate = response.data?.rates?.[normalizedCurrency];

      let liveRate: number | null = null;
      if (apiRate) {
        const parsed = Number(apiRate);
        if (parsed > 0) {
          liveRate = Math.round((1 / parsed) * 1e6) / 1e6;
        }
      }

      return {
        success: true,
        currency: normalizedCurrency,
        rate_date: rateDate,
        source: 'LIVE_API',
        suggested_rate: liveRate,
      };
    } catch {
      return {
        success: true,
        currency: normalizedCurrency,
        rate_date: rateDate,
        source: 'NONE',
        suggested_rate: null,
      };
    }
  }

  async addRate(dto: AddRateDto) {
    const rateType = (dto.rate_type || 'INVOICE').toUpperCase();
    this.fxValidator.assertValidRateType(rateType);

    if (dto.rate == null || Number(dto.rate) <= 0) {
      throw new BadRequestException('Invalid exchange rate');
    }

    if (rateType === 'INVOICE') {
      await this.addInvoiceRate(dto);
    } else if (rateType === 'PAYMENT') {
      await this.addPaymentRate(dto);
    } else if (rateType === 'REVALUATION') {
      await this.addRevaluationRate(dto);
    }

    return {
      success: true,
      invoice_id: dto.invoice_id,
      rate_type: rateType,
      rate: dto.rate,
      message: 'FX Rate saved successfully',
    };
  }

  private async addInvoiceRate(dto: AddRateDto) {
    if (!dto.invoice_id) {
      throw new BadRequestException('invoice_id is required for INVOICE rate');
    }

    const invoice = await this.fxInvoiceRepository.findApInvoiceStateById(dto.invoice_id);
    if (!invoice) {
      throw new BadRequestException('Invoice not found');
    }

    const oldRate = invoice.invoice_fx_rate != null ? Number(invoice.invoice_fx_rate) : null;

    if (oldRate !== Number(dto.rate)) {
      await this.fxRateHistoryRepository.record({
        company_key: dto.company_key ?? 1,
        source_type: 'AP',
        source_invoice_id: dto.invoice_id,
        currency_code: invoice.currency_code,
        rate_type: 'INVOICE',
        old_rate: oldRate,
        new_rate: dto.rate,
        changed_by: dto.changed_by ?? null,
        change_reason: dto.notes ?? null,
      });
    }

    await this.fxInvoiceRepository.updateApInvoiceFxRate(dto.invoice_id, dto.rate);
  }

  private async addPaymentRate(dto: AddRateDto) {
    if (!dto.invoice_id) {
      throw new BadRequestException('invoice_id is required for PAYMENT rate');
    }

    const invoice = await this.fxInvoiceRepository.findApInvoiceStateById(dto.invoice_id);
    if (!invoice) {
      throw new BadRequestException('Invoice not found');
    }

    const oldRate = invoice.payment_fx_rate != null ? Number(invoice.payment_fx_rate) : null;

    if (oldRate !== Number(dto.rate)) {
      await this.fxRateHistoryRepository.record({
        company_key: dto.company_key ?? 1,
        source_type: 'AP',
        source_invoice_id: dto.invoice_id,
        currency_code: invoice.currency_code,
        rate_type: 'PAYMENT',
        old_rate: oldRate,
        new_rate: dto.rate,
        changed_by: dto.changed_by ?? null,
        change_reason: dto.notes ?? null,
      });
    }

    await this.fxInvoiceRepository.updateApPaymentFxRate(
      dto.invoice_id,
      dto.rate,
      dto.payment_date ?? null,
    );
  }

  private async addRevaluationRate(dto: AddRateDto) {
    if (!dto.currency || !dto.payment_date || !dto.company_key) {
      throw new BadRequestException('currency, payment_date and company_key are required');
    }

    const currencyCode = dto.currency.toUpperCase().trim();
    const existing = await this.fxDailyRateRepository.findByCurrencyAndDate(
      currencyCode,
      dto.payment_date,
    );

    const oldRate = existing ? Number(existing.exchange_rate) : null;

    if (oldRate !== Number(dto.rate)) {
      await this.fxRateHistoryRepository.record({
        company_key: dto.company_key,
        source_type: 'DAILY_RATE',
        source_invoice_id: null,
        currency_code: currencyCode,
        rate_type: 'REVALUATION',
        old_rate: oldRate,
        new_rate: dto.rate,
        changed_by: dto.changed_by ?? null,
        change_reason: dto.notes ?? null,
      });
    }

    await this.fxDailyRateRepository.upsert(dto.payment_date, currencyCode, dto.rate);
  }
}