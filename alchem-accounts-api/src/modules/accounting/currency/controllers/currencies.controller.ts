import { Controller, Get, Post, Put, Delete, Body, Param, ParseIntPipe, HttpCode, HttpStatus } from '@nestjs/common';
import { CurrenciesService } from '../services/currencies.service';
import { CreateCurrencyDto } from '../dto/create-currency.dto';
import { UpdateCurrencyDto } from '../dto/update-currency.dto';

@Controller('accounting/currencies')
export class CurrenciesController {
  constructor(
    private readonly currenciesService: CurrenciesService,
  ) {}

  @Get()
  async getCurrencies() {
    return this.currenciesService.getCurrencies();
  }

  @Post()
  async create(@Body() createCurrencyDto: CreateCurrencyDto) {
    return this.currenciesService.create(createCurrencyDto);
  }

  @Get(':id')
  async getCurrency(@Param('id', ParseIntPipe) id: number) {
    return this.currenciesService.getCurrencyById(id);
  }

  @Put(':id')
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateCurrencyDto: UpdateCurrencyDto,
  ) {
    return this.currenciesService.update(id, updateCurrencyDto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Param('id', ParseIntPipe) id: number) {
    return this.currenciesService.remove(id);
  }
}