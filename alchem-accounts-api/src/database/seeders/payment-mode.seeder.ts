import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { BaseSeeder } from './base-seeder';
import {
  PaymentModeSeed,
  PaymentModeSeedConfig,
} from '../types/seed-config.types';

import { PaymentMode } from '../../modules/accounting/entities/payment-mode.entity';

@Injectable()
export class PaymentModeSeeder extends BaseSeeder {
  readonly name = 'Payment Modes';
  readonly order = 3;

  private readonly JSON_PATH =
    'src/database/config/payment/seed_payment_modes.json';

  constructor(
    @InjectRepository(PaymentMode)
    private readonly paymentModeRepository: Repository<PaymentMode>,
  ) {
    // @ts-ignore
    super(
      paymentModeRepository.manager.connection ??
        paymentModeRepository.manager.dataSource,
    );
  }

  async seed(): Promise<void> {
    const config =
      this.loadJson<PaymentModeSeedConfig>(this.JSON_PATH);

    if (!config.payment_modes?.length) {
      this.warn('No payment modes found.');
      return;
    }

    this.info(`Template : ${config.template_name}`);
    this.info(`Version  : ${config.version}`);
    this.info(`Modes    : ${config.payment_modes.length}`);
    this.info('');

    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (const mode of config.payment_modes) {
      this.validate(mode);

      let entity =
        await this.paymentModeRepository.findOne({
          where: {
            name: mode.name,
          },
        });

      if (!entity) {
        entity = this.paymentModeRepository.create();
        entity.name = mode.name;
        created++;
      } else {
        updated++;
      }

      entity.description = mode.description ?? undefined;

      entity.isActive = mode.is_active ?? true;

      await this.paymentModeRepository.save(entity);
    }

    const total =
      await this.paymentModeRepository.count();

    skipped =
      total - created - updated;

    this.printSummary({
      created,
      updated,
      skipped,
    });

    this.info(`Total Payment Modes : ${total}`);
  }

  private validate(
    mode: PaymentModeSeed,
  ): void {
    if (!mode.name?.trim()) {
      throw new Error(
        'Payment mode name is required.',
      );
    }
  }
}