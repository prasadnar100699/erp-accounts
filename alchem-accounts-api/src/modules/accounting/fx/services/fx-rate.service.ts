// src/modules/accounting/fx/services/fx-rate.service.ts
import { Injectable, BadRequestException, Logger, NotFoundException } from '@nestjs/common';
import axios from 'axios';
import { FxDailyRateRepository } from '../repositories/fx-daily-rate.repository';
import { FxRateHistoryRepository } from '../repositories/fx-rate-history.repository';
import { FxInvoiceRepository } from '../repositories/fx-invoice.repository';
import { FxValidator } from '../validators/fx.validator';
import { DailyRateItemDto } from '../dto/daily-rate-item.dto';
import { AddRateDto } from '../dto/add-rate.dto';

// NOTE: these are intentionally NOT top-level consts read at module-import
// time. Reading process.env at import time can race with dotenv/ConfigModule
// initialization depending on module load order, silently freezing stale
// (often "disabled"/empty) values for the lifetime of the process. Each is
// read fresh inside the methods below instead.
function getLocalCurrency(): string {
  return (process.env.FX_API_BASE || 'BIF').toUpperCase();
}
function getFxApiUrl(): string {
  return process.env.FX_API_URL || '';
}
function isFxApiEnabled(): boolean {
  return process.env.FX_API_ENABLED === 'true';
}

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
        /** AP / supplier rate */
        rate_byr: row.rate_byr != null ? Number(row.rate_byr) : null,
        /** AR / client rate */
        rate_slr: row.rate_slr != null ? Number(row.rate_slr) : null,
        /** Legacy single rate (prefer market/avg, else byr, else slr) */
        rate: row.exchange_rate != null ? Number(row.exchange_rate) : null,
        source: 'Manual',
        created_by: '',
        created_at: row.created_at ? String(row.created_at) : null,
      })),
      total,
      skip,
      limit,
    };
  }

  async deleteDailyRate(rateId: number, companyKey: number) {
    const deleted = await this.fxDailyRateRepository.softDeleteById(rateId, companyKey);
    if (!deleted) {
      throw new NotFoundException(`Daily rate ${rateId} not found`);
    }

    return {
      success: true,
      message: 'Daily rate deleted successfully',
    };
  }

  /**
   * Returns the set of active currencies plus, for each, any existing
   * BYR (AP) / SLR (AR) rates on rateDate and the most recent rates before it —
   * used to prefill the "Maintain Daily Rates" bulk-entry modal.
   */
  async getDailyRatesSetup(rateDate: string) {
    const localCurrency = getLocalCurrency();
    const currencies = await this.fxDailyRateRepository.findActiveCurrencies();

    const result = await Promise.all(
      currencies.map(async (row) => {
        const currencyCode = (row.currency_code || '').trim().toUpperCase();
        const currencyName = (row.currency_name || '').trim();

        if (currencyCode === localCurrency) {
          return {
            currency: currencyCode,
            currency_name: currencyName,
            rate_byr: 1,
            rate_slr: 1,
            rate: 1,
            previous_rate_byr: 1,
            previous_rate_slr: 1,
            previous_rate: 1,
          };
        }

        const existing = await this.fxDailyRateRepository.findByCurrencyAndDate(
          currencyCode,
          rateDate,
        );
        const previous = await this.fxDailyRateRepository.findLatestBeforeDate(
          currencyCode,
          rateDate,
        );

        return {
          currency: currencyCode,
          currency_name: currencyName,
          rate_byr: existing?.rate_byr != null ? Number(existing.rate_byr) : null,
          rate_slr: existing?.rate_slr != null ? Number(existing.rate_slr) : null,
          rate: existing?.exchange_rate != null ? Number(existing.exchange_rate) : null,
          previous_rate_byr: previous?.rate_byr != null ? Number(previous.rate_byr) : null,
          previous_rate_slr: previous?.rate_slr != null ? Number(previous.rate_slr) : null,
          previous_rate: previous?.exchange_rate != null ? Number(previous.exchange_rate) : null,
        };
      }),
    );

    return {
      success: true,
      rate_date: rateDate,
      local_currency: localCurrency,
      currencies: result,
    };
  }

  async saveDailyRatesBulk(rateDate: string, rates: DailyRateItemDto[], companyKey = 1) {
    const localCurrency = getLocalCurrency();

    if (!rates || rates.length === 0) {
      throw new BadRequestException('No exchange rates supplied');
    }

    let savedCount = 0;

    for (const item of rates) {
      const currencyCode = item.currency.toUpperCase().trim();

      let rateByr = item.rate_byr != null ? Number(item.rate_byr) : null;
      let rateSlr = item.rate_slr != null ? Number(item.rate_slr) : null;
      let sharedRate = item.rate != null ? Number(item.rate) : null;

      if (currencyCode === localCurrency) {
        rateByr = 1;
        rateSlr = 1;
        sharedRate = 1;
      }

      // At least one rate must be present
      if (
        (rateByr == null || rateByr <= 0) &&
        (rateSlr == null || rateSlr <= 0) &&
        (sharedRate == null || sharedRate <= 0)
      ) {
        throw new BadRequestException(
          `Invalid exchange rate for ${currencyCode}: provide rate_byr (AP) and/or rate_slr (AR)`,
        );
      }

      if (rateByr != null && rateByr > 0) {
        this.fxValidator.assertPositiveRate(rateByr, `${currencyCode} BYR`);
      }
      if (rateSlr != null && rateSlr > 0) {
        this.fxValidator.assertPositiveRate(rateSlr, `${currencyCode} SLR`);
      }
      if (sharedRate != null && sharedRate > 0) {
        this.fxValidator.assertPositiveRate(sharedRate, currencyCode);
      }

      await this.fxDailyRateRepository.upsert(
        rateDate,
        currencyCode,
        {
          rate_byr: rateByr,
          rate_slr: rateSlr,
          rate: sharedRate,
        },
        companyKey,
      );
      savedCount += 1;
    }

    return {
      success: true,
      message: 'Daily rates saved successfully (BYR + SLR)',
      local_currency: localCurrency,
      count: savedCount,
    };
  }

  async getLiveDailyRates() {
    const localCurrency = getLocalCurrency();

    if (!isFxApiEnabled()) {
      throw new BadRequestException('FX API disabled');
    }

    let data: any;
    try {
      const response = await axios.get(`${getFxApiUrl()}/${localCurrency}`, { timeout: 30000 });
      data = response.data;
    } catch (err: any) {
      throw new BadRequestException(`Unable to fetch live FX rates: ${err.message}`);
    }

    const rates = data?.rates ?? {};
    const currencies = await this.fxDailyRateRepository.findActiveCurrencies();

    const result = currencies.map((row) => {
      const currencyCode = (row.currency_code || '').trim().toUpperCase();
      const currencyName = (row.currency_name || '').trim();

      if (currencyCode === localCurrency) {
        return {
          currency: currencyCode,
          currency_name: currencyName,
          is_local_currency: true,
          live_rate: 1.0,
          live_rate_byr: 1.0,
          live_rate_slr: 1.0,
        };
      }

      const apiRate = rates[currencyCode];
      let liveRate: number | null = null;

      if (apiRate != null) {
        try {
          const parsed = Number(apiRate);
          if (parsed > 0) {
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
        // Live API has a single mid rate; expose it for both sides as a starting point
        live_rate_byr: liveRate,
        live_rate_slr: liveRate,
      };
    });

    return {
      success: true,
      local_currency: localCurrency,
      base_currency: localCurrency,
      provider: 'open.er-api.com',
      updated_at: data?.time_last_update_utc ?? null,
      currencies: result,
    };
  }

  async getSuggestedRate(currency: string, rateDate: string) {
    const localCurrency = getLocalCurrency();
    const normalizedCurrency = currency.toUpperCase().trim();

    const saved =
      (await this.fxDailyRateRepository.findByCurrencyAndDate(
        normalizedCurrency,
        rateDate,
      )) ??
      (await this.fxDailyRateRepository.findLatestBeforeDate(
        normalizedCurrency,
        rateDate,
      ));
    if (saved) {
      return {
        success: true,
        currency: normalizedCurrency,
        rate_date: saved.rate_date,
        source: 'DATABASE',
        suggested_rate: saved.exchange_rate != null ? Number(saved.exchange_rate) : null,
        suggested_rate_byr: saved.rate_byr != null ? Number(saved.rate_byr) : null,
        suggested_rate_slr: saved.rate_slr != null ? Number(saved.rate_slr) : null,
      };
    }

    try {
      const response = await axios.get(`${getFxApiUrl()}/${localCurrency}`, { timeout: 30000 });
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
        suggested_rate_byr: liveRate,
        suggested_rate_slr: liveRate,
      };
    } catch {
      return {
        success: true,
        currency: normalizedCurrency,
        rate_date: rateDate,
        source: 'NONE',
        suggested_rate: null,
        suggested_rate_byr: null,
        suggested_rate_slr: null,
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

    // History table was dropped — skip audit insert if repository/table is unavailable
    try {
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
    } catch (e: any) {
      this.logger.warn(`[FX] rate history skip (table may be dropped): ${e.message}`);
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

    try {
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
    } catch (e: any) {
      this.logger.warn(`[FX] rate history skip (table may be dropped): ${e.message}`);
    }

    await this.fxInvoiceRepository.updateApPaymentFxRate(
      dto.invoice_id,
      dto.rate,
      dto.payment_date ?? null,
    );
  }

  private async addRevaluationRate(dto: AddRateDto) {
    if (!dto.currency || !dto.payment_date) {
      throw new BadRequestException('currency and payment_date are required');
    }

    const currencyCode = dto.currency.toUpperCase().trim();
    const companyKey = dto.company_key ?? 1;

    const existing = await this.fxDailyRateRepository.findByCurrencyAndDate(
      currencyCode,
      dto.payment_date,
    );

    const oldRate = existing?.exchange_rate != null ? Number(existing.exchange_rate) : null;

    try {
      if (oldRate !== Number(dto.rate)) {
        await this.fxRateHistoryRepository.record({
          company_key: companyKey,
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
    } catch (e: any) {
      this.logger.warn(`[FX] rate history skip (table may be dropped): ${e.message}`);
    }

    // Revaluation rate: apply same value to both BYR and SLR unless specified otherwise
    await this.fxDailyRateRepository.upsert(
      dto.payment_date,
      currencyCode,
      { rate: dto.rate, rate_byr: dto.rate, rate_slr: dto.rate },
      companyKey,
    );
  }
}
