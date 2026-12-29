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

/** BRB average rate (local units per 1 foreign unit), served by Frankfurter. */
async function fetchBrbRate(currency: string, local: string, date?: string) {
  const { data } = await axios.get(
    `${getFxApiUrl()}/rate/${currency.toLowerCase()}/${local.toLowerCase()}`,
    { params: date ? { date } : {}, timeout: 10000 },
  );
  const rate = Number(data?.rate);
  if (!(rate > 0)) throw new Error(`No BRB rate for ${currency}`);
  return { rate, date: String(data.date) };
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

  async getDailyRates(companyKey: number, skip = 0, limit = 20) {
    const total = await this.fxDailyRateRepository.count(companyKey);
    const rows = await this.fxDailyRateRepository.findPaginated(skip, limit, companyKey);

    return {
      success: true,
      data: rows.map((row) => ({
        rate_id: row.rate_id,
        rate_date: String(row.rate_date),
        currency: row.currency_code,
        /** AP / supplier rate */
        rate_byr: row.rate_byr != null ? Number(row.rate_byr) : null,
        rate_avg: row.forex_rate_avg != null ? Number(row.forex_rate_avg) : null,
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
  async getDailyRatesSetup(rateDate: string, companyKey: number) {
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
            rate_avg: 1,
            previous_rate_avg: 1,
          };
        }

        const existing = await this.fxDailyRateRepository.findByCurrencyAndDate(
          currencyCode,
          rateDate,
          companyKey,
        );
        const previous = await this.fxDailyRateRepository.findLatestBeforeDate(
          currencyCode,
          rateDate,
          companyKey,
        );

        return {
          currency: currencyCode,
          currency_name: currencyName,
          rate_byr: existing?.rate_byr != null ? Number(existing.rate_byr) : null,
          rate_slr: existing?.rate_slr != null ? Number(existing.rate_slr) : null,
          rate: existing?.exchange_rate != null ? Number(existing.exchange_rate) : null,
          rate_avg: existing?.rate_avg != null ? Number(existing.rate_avg) : null,
          previous_rate_avg: previous?.rate_avg != null ? Number(previous.rate_avg) : null,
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

  async saveDailyRatesBulk(rateDate: string, rates: DailyRateItemDto[], companyKey: number) {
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
      let rateAvg = item.rate_avg != null ? Number(item.rate_avg) : null;

      if (currencyCode === localCurrency) {
        rateByr = 1;
        rateSlr = 1;
        sharedRate = 1;
        rateAvg = 1;
      }

      // Every foreign currency row must contain an average conversion rate.
      // BYR and SLR remain separate operational rates, not conversion fallbacks.
      if (currencyCode !== localCurrency && (rateAvg == null || rateAvg <= 0) &&
          (sharedRate == null || sharedRate <= 0)) {
        throw new BadRequestException(
          `Average conversion rate (rate_avg) is required for ${currencyCode}`,
        );
      }

      if (rateAvg != null && rateAvg > 0) {
        this.fxValidator.assertPositiveRate(rateAvg, `${currencyCode} AVG`);
      }

      // At least one rate must be present
      if (
        (rateByr == null || rateByr <= 0) &&
        (rateSlr == null || rateSlr <= 0) &&
        (sharedRate == null || sharedRate <= 0) &&
        (rateAvg == null || rateAvg <= 0)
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
          rate_avg: rateAvg,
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

  async getLiveDailyRates(rateDate?: string) {
    const localCurrency = getLocalCurrency();
    if (!isFxApiEnabled()) {
      throw new BadRequestException('FX API disabled');
    }

    const currencies = await this.fxDailyRateRepository.findActiveCurrencies();
    const result = await Promise.all(
      currencies.map(async (row) => {
        const code = (row.currency_code || '').trim().toUpperCase();
        const base = { currency: code, currency_name: (row.currency_name || '').trim() };
        if (code === localCurrency) {
          return { ...base, live_rate: 1, live_rate_date: rateDate ?? null };
        }
        try {
          const brb = await fetchBrbRate(code, localCurrency, rateDate);
          return { ...base, live_rate: brb.rate, live_rate_date: brb.date };
        } catch (err: any) {
          this.logger.warn(`[FX] BRB rate ${code}: ${err.message}`);
          return { ...base, live_rate: null, live_rate_date: null };
        }
      }),
    );

    if (!result.some((r) => r.currency !== localCurrency && r.live_rate != null)) {
      throw new BadRequestException('Unable to fetch BRB rates');
    }

    return {
      success: true,
      local_currency: localCurrency,
      base_currency: localCurrency,
      provider: 'BRB via Frankfurter',
      currencies: result,
    };
  }

  async getSuggestedRate(currency: string, rateDate: string, companyKey: number) {
    const localCurrency = getLocalCurrency();
    const normalizedCurrency = currency.toUpperCase().trim();

    const saved =
      (await this.fxDailyRateRepository.findByCurrencyAndDate(
        normalizedCurrency,
        rateDate,
        companyKey,
      )) ??
      (await this.fxDailyRateRepository.findLatestBeforeDate(
        normalizedCurrency,
        rateDate,
        companyKey,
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

    if (isFxApiEnabled()) {
      try {
        const brb = await fetchBrbRate(normalizedCurrency, localCurrency, rateDate);
        return {
          success: true,
          currency: normalizedCurrency,
          rate_date: brb.date,
          source: 'BRB',
          suggested_rate: brb.rate,
          suggested_rate_byr: brb.rate,
          suggested_rate_slr: brb.rate,
        };
      } catch (err: any) {
        this.logger.warn(`[FX] BRB rate ${normalizedCurrency}: ${err.message}`);
      }
    }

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

  async addRate(dto: AddRateDto, companyKey: number) {
    const rateType = (dto.rate_type || 'INVOICE').toUpperCase();
    this.fxValidator.assertValidRateType(rateType);

    if (dto.rate == null || Number(dto.rate) <= 0) {
      throw new BadRequestException('Invalid exchange rate');
    }

    if (rateType === 'INVOICE') {
      await this.addInvoiceRate(dto, companyKey);
    } else if (rateType === 'PAYMENT') {
      await this.addPaymentRate(dto, companyKey);
    } else if (rateType === 'REVALUATION') {
      await this.addRevaluationRate(dto, companyKey);
    }

    return {
      success: true,
      invoice_id: dto.invoice_id,
      rate_type: rateType,
      rate: dto.rate,
      message: 'FX Rate saved successfully',
    };
  }

  private async addInvoiceRate(dto: AddRateDto, companyKey: number) {
    if (!dto.invoice_id) {
      throw new BadRequestException('invoice_id is required for INVOICE rate');
    }

    const invoice = await this.fxInvoiceRepository.findApInvoiceStateById(dto.invoice_id, companyKey);
    if (!invoice) {
      throw new BadRequestException('Invoice not found');
    }

    const oldRate = invoice.invoice_fx_rate != null ? Number(invoice.invoice_fx_rate) : null;

    // History table was dropped — skip audit insert if repository/table is unavailable
    try {
      if (oldRate !== Number(dto.rate)) {
        await this.fxRateHistoryRepository.record({
          company_key: companyKey,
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

    await this.fxInvoiceRepository.updateApInvoiceFxRate(dto.invoice_id, dto.rate, companyKey);
  }

  private async addPaymentRate(dto: AddRateDto, companyKey: number) {
    if (!dto.invoice_id) {
      throw new BadRequestException('invoice_id is required for PAYMENT rate');
    }

    const invoice = await this.fxInvoiceRepository.findApInvoiceStateById(dto.invoice_id, companyKey);
    if (!invoice) {
      throw new BadRequestException('Invoice not found');
    }

    const oldRate = invoice.payment_fx_rate != null ? Number(invoice.payment_fx_rate) : null;

    try {
      if (oldRate !== Number(dto.rate)) {
        await this.fxRateHistoryRepository.record({
          company_key: companyKey,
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
      companyKey,
    );
  }

  private async addRevaluationRate(dto: AddRateDto, companyKey: number) {
    if (!dto.currency || !dto.payment_date) {
      throw new BadRequestException('currency and payment_date are required');
    }

    const currencyCode = dto.currency.toUpperCase().trim();

    const existing = await this.fxDailyRateRepository.findByCurrencyAndDate(
      currencyCode,
      dto.payment_date,
      companyKey,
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
