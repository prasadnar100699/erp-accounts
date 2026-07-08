import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { BaseSeeder } from './base-seeder';

import {
  AccountingEventMappingsSeedConfig,
  AccountingEventMappingSeed,
  AccountingEventMappingLineSeed,
} from '../types/seed-config.types';

import { AccountingEvent } from '../../modules/accounting/entities/accounting-event.entity';
import { AccountingEventMappingLine } from '../../modules/accounting/entities/accounting-event-mapping-line.entity';
import { ChartOfAccount } from '../../modules/accounting/entities/coa.entity';

@Injectable()
export class AccountingEventMappingsSeeder extends BaseSeeder {
  readonly name = 'Accounting Event Mappings';
  readonly order = 5;

  private readonly JSON_PATH =
    'src/database/config/accounting/seed_accounting_event_mappings.json';

  constructor(
    @InjectRepository(AccountingEvent)
    private readonly eventRepository: Repository<AccountingEvent>,

    @InjectRepository(AccountingEventMappingLine)
    private readonly mappingRepository: Repository<AccountingEventMappingLine>,

    @InjectRepository(ChartOfAccount)
    private readonly coaRepository: Repository<ChartOfAccount>,
  ) {
    // @ts-ignore
    super(
      mappingRepository.manager.connection ??
        mappingRepository.manager.dataSource,
    );
  }

  async seed(): Promise<void> {
    const config = this.loadJson<AccountingEventMappingsSeedConfig>(this.JSON_PATH);

    if (!config.mappings?.length) {
      this.warn('No accounting mappings found.');
      return;
    }

    this.info(`Template : ${config.template_name}`);
    this.info(`Version  : ${config.version}`);
    this.info(`Mappings : ${config.mappings.length}`);
    this.info('');

    const eventMap = new Map<string, AccountingEvent>();
    const events = await this.eventRepository.find();
    events.forEach((e) => eventMap.set(e.eventCode, e));

    const coaMap = new Map<string, ChartOfAccount>();
    const accounts = await this.coaRepository.find();
    accounts.forEach((coa) => coaMap.set(coa.code, coa));

    const existingCount = await this.mappingRepository.count();

    if (existingCount > 0) {
      await this.mappingRepository.clear();
    }

    this.info(`Deleted ${existingCount} existing mapping lines`);

    let created = 0;

    for (const mapping of config.mappings) {
      await this.createMapping(mapping, eventMap, coaMap);
      created += mapping.lines.length;
    }

    this.printSummary({
      created,
      updated: 0,
      skipped: 0,
      disabled: 0,
    });

    this.info(`Total Mapping Lines : ${await this.mappingRepository.count()}`);
  }

  private async createMapping(
    mapping: AccountingEventMappingSeed,
    eventMap: Map<string, AccountingEvent>,
    coaMap: Map<string, ChartOfAccount>,
  ): Promise<void> {
    const event = eventMap.get(mapping.event_code);
    if (!event) {
      this.warn(`Accounting Event not found : ${mapping.event_code}`);
      return;
    }

    for (const line of mapping.lines) {
      await this.createLine(event, line, coaMap);
    }
  }

  private async createLine(
    event: AccountingEvent,
    line: AccountingEventMappingLineSeed,
    coaMap: Map<string, ChartOfAccount>,
  ): Promise<void> {
    let accountId: number | null = null;

    if (!line.is_dynamic) {
      if (!line.account_code) {
        throw new Error(`${event.eventCode} : account_code missing`);
      }

      const account = coaMap.get(line.account_code);
      if (!account) {
        throw new Error(`COA not found : ${line.account_code}`);
      }

      accountId = account.id;
    }

    const entity = this.mappingRepository.create();

    entity.eventId = event.id;
    entity.accountId = accountId;
    entity.entryType = line.entry_type as 'DEBIT' | 'CREDIT'; // Type assertion
    entity.sequence = line.sequence;
    entity.sourceField = line.source_field ?? null;
    entity.isDynamic = line.is_dynamic ? 1 : 0;               // Convert boolean/number
    entity.dynamicSource = line.dynamic_source ?? null;
    entity.description = line.description ?? null;
    entity.fixedAmount = line.fixed_amount != null 
      ? String(line.fixed_amount) 
      : null;                                                // Convert to string
    entity.amountModifier = line.amount_modifier ?? null;
    entity.isActive = 1;

    await this.mappingRepository.save(entity);
  }
}