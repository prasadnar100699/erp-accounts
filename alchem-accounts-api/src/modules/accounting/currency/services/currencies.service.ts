import { Injectable } from '@nestjs/common';
import { CurrenciesRepository } from '../repositories/currencies.repository';
import { CreateCurrencyDto } from '../dto/create-currency.dto';

@Injectable()
export class CurrenciesService {
  constructor(
    private readonly currenciesRepo: CurrenciesRepository,
  ) {}

  async getCurrencies() {
    const currencies =
      await this.currenciesRepo.findAll();

    return currencies.map((currency) => ({
      currency_key: currency.currency_key,
      currency_code: currency.currency_code,
      currency_name: currency.currency_name,
      symbol: currency.symbol,
    }));
  }

  async create(dto: CreateCurrencyDto) {
    const exists = await this.currenciesRepo.findByCode(dto.currency_code);
    if (exists) {
      // return existing
      return {
        currency_key: exists.currency_key,
        currency_code: exists.currency_code,
        currency_name: exists.currency_name,
        symbol: exists.symbol,
      };
    }

    const created = await this.currenciesRepo.create({
      currency_name: dto.currency_name,
      currency_code: dto.currency_code,
      symbol: dto.symbol || null,
      delete_flag: false,
      active_status: true,
    });

    const rec = Array.isArray(created) ? created[0] : created;

    return {
      currency_key: rec.currency_key,
      currency_code: rec.currency_code,
      currency_name: rec.currency_name,
      symbol: rec.symbol,
    };
  }
}