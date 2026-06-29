import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { PaymentMode } from '../entities/payment-mode.entity';
import { ChartOfAccount } from '../entities/coa.entity';

import { PaymentModeController } from './controllers/payment-mode.controller';
import { PaymentModeService } from './services/payment-mode.service';
import { PaymentModeRepository } from './repositories/payment-mode.repository';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      PaymentMode,
      ChartOfAccount,
    ]),
  ],
  controllers: [
    PaymentModeController,
  ],
  providers: [
    PaymentModeService,
    PaymentModeRepository,
  ],
  exports: [
    PaymentModeService,
    PaymentModeRepository,
  ],
})
export class PaymentModeModule {}