import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CurrencyMaster } from '../entities/currency-master.entity';

import { CurrenciesController } from './controllers/currencies.controller';
import { CurrenciesService } from './services/currencies.service';
import { CurrenciesRepository } from './repositories/currencies.repository';

@Module({
  imports: [
    TypeOrmModule.forFeature(
      [CurrencyMaster],
      'users',
    ),
  ],
  controllers: [
    CurrenciesController,
  ],
  providers: [
    CurrenciesService,
    CurrenciesRepository,
  ],
  exports: [
    CurrenciesService,
  ],
})
export class CurrenciesModule {}