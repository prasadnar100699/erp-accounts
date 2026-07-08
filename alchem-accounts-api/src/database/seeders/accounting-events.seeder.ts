import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { BaseSeeder } from './base-seeder';
import {
  AccountingEventSeed,
  AccountingEventsSeedConfig,
} from '../types/seed-config.types';

import { AccountingEvent } from '../../modules/accounting/entities/accounting-event.entity';

@Injectable()
export class AccountingEventsSeeder extends BaseSeeder {
  readonly name = 'Accounting Events';
  readonly order = 4;

  private readonly JSON_PATH =
    'src/database/config/accounting/seed_accounting_events.json';

  constructor(
    @InjectRepository(AccountingEvent)
    private readonly eventRepository: Repository<AccountingEvent>,
  ) {
    // @ts-ignore
    super(
      eventRepository.manager.connection ??
      eventRepository.manager.dataSource,
    );
  }

  async seed(): Promise<void> {
    const config = this.loadJson<AccountingEventsSeedConfig>(this.JSON_PATH);

    if (!config.events?.length) {
      this.warn('No accounting events found.');
      return;
    }

    this.info(`Template : ${config.template_name}`);
    this.info(`Version  : ${config.version}`);
    this.info(`Events   : ${config.events.length}`);
    this.info('');

    const existingEvents = await this.eventRepository.find();

    const existingMap = new Map<string, AccountingEvent>();

    existingEvents.forEach((event) =>
      existingMap.set(event.eventCode, event),
    );

    const jsonCodes = new Set<string>();

    let created = 0;
    let updated = 0;
    let disabled = 0;
    let skipped = 0;

    for (const event of config.events) {
      this.validate(event);

      jsonCodes.add(event.event_code);

      let entity = existingMap.get(event.event_code);

      if (!entity) {
        entity = this.eventRepository.create();
        entity.eventCode = event.event_code;
        entity.eventName = event.event_name;
        entity.description = event.description ?? null;
        entity.isActive = Number(event.is_active ?? 1);   // Force number

        await this.eventRepository.save(entity);
        created++;
        continue;
      }

      let changed = false;

      if (entity.eventName !== event.event_name) {
        entity.eventName = event.event_name;
        changed = true;
      }

      if (entity.description !== (event.description ?? null)) {
        entity.description = event.description ?? null;
        changed = true;
      }

      const newIsActive = Number(event.is_active ?? 1);
      if (entity.isActive !== newIsActive) {
        entity.isActive = newIsActive;
        changed = true;
      }

      if (changed) {
        await this.eventRepository.save(entity);
        updated++;
      } else {
        skipped++;
      }
    }

    for (const entity of existingEvents) {
      if (!jsonCodes.has(entity.eventCode) && entity.isActive !== 0) {
        entity.isActive = 0;
        await this.eventRepository.save(entity);
        disabled++;
      }
    }

    this.printSummary({
      created,
      updated,
      skipped,
      disabled,
    });

    this.info(`Total Events : ${await this.eventRepository.count()}`);
  }

  private validate(event: AccountingEventSeed): void {
    if (!event.event_code?.trim()) {
      throw new Error('Accounting event code is required.');
    }

    if (!event.event_name?.trim()) {
      throw new Error(`Accounting event name missing for ${event.event_code}`);
    }
  }
}