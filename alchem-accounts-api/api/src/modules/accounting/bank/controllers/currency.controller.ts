import { Controller, Get, Post, Body, UsePipes, ValidationPipe, HttpCode } from '@nestjs/common';
import { CurrenciesService } from '../../currency/services/currencies.service';
import { CreateCurrencyDto } from '../../currency/dto/create-currency.dto';
import { CurrencyResponseDto } from '../../currency/dto/currency-response.dto';

@Controller('banks/currencies')
export class BankCurrencyController {
  constructor(private readonly currenciesService: CurrenciesService) {}

  @Get()
  async list(): Promise<CurrencyResponseDto[]> {
    return this.currenciesService.getCurrencies();
  }

  @Post()
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  @HttpCode(201)
  async create(@Body() body: CreateCurrencyDto): Promise<CurrencyResponseDto> {
    return this.currenciesService.create(body as CreateCurrencyDto) as Promise<CurrencyResponseDto>;
  }
}
