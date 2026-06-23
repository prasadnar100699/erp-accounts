import { Controller, Get } from '@nestjs/common';
import { CurrenciesService } from '../services/currencies.service';

@Controller('accounting/currencies')
export class CurrenciesController {
  constructor(
    private readonly currenciesService: CurrenciesService,
  ) {}

  @Get()
  async getCurrencies() {
    return this.currenciesService.getCurrencies();
  }
}