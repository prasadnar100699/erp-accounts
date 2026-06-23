import { Injectable } from '@nestjs/common';
import { CurrenciesRepository } from '../repositories/currencies.repository';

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
}