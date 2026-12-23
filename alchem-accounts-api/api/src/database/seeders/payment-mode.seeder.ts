import { Injectable } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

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

    @InjectDataSource()
    dataSource: DataSource,
  ) {
    super(dataSource);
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
      if (mode.code !== undefined) entity.code = mode.code;
      if (mode.category !== undefined) entity.category = mode.category;
      if (mode.auto_post !== undefined) entity.autoPost = mode.auto_post;
      if (mode.allow_cash_client !== undefined) {
        entity.allowCashClient = mode.allow_cash_client;
      }
      if (mode.allow_credit_client !== undefined) {
        entity.allowCreditClient = mode.allow_credit_client;
      }
      if (mode.show_in_cashier !== undefined) {
        entity.showInCashier = mode.show_in_cashier;
      }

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