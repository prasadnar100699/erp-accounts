// src/database/seeders/bank-slip-template.seeder.ts

import { Injectable } from '@nestjs/common';
import {
  InjectDataSource,
  InjectRepository,
} from '@nestjs/typeorm';
import {
  DataSource,
  Repository,
} from 'typeorm';

import { BaseSeeder } from './base-seeder';

import {
  BankSlipTemplateSeedConfig,
  BankSlipTemplateSeed,
} from '../types/seed-config.types';

import { BankSlipTemplate } from '../../modules/accounting/bank-slip/entities/bank-slip-template.entity';

@Injectable()
export class BankSlipTemplateSeeder extends BaseSeeder {
  readonly name = 'Bank Slip Templates';
  readonly order = 6;

  private readonly JSON_PATH =
    'src/database/config/bank/seed_bank_slip_templates.json';

  constructor(
    @InjectRepository(BankSlipTemplate)
    private readonly repository: Repository<BankSlipTemplate>,

    @InjectDataSource()
    dataSource: DataSource,
  ) {
    super(dataSource);
  }

  async seed(): Promise<void> {
    const config =
      this.loadJson<BankSlipTemplateSeedConfig>(
        this.JSON_PATH,
      );

    if (!config.templates?.length) {
      this.warn('No bank slip templates found.');
      return;
    }

    this.info(`Template : ${config.template_name}`);
    this.info(`Version  : ${config.version}`);
    this.info(`Records  : ${config.templates.length}`);
    this.info('');

    const existing = await this.repository.find();

    const existingMap = new Map<
      string,
      BankSlipTemplate
    >();

    existing.forEach((template) => {
      existingMap.set(
        template.template_no.toString(),
        template,
      );

      existingMap.set(
        template.template_uid,
        template,
      );

      existingMap.set(
        template.slip_module,
        template,
      );
    });

    let created = 0;
    let updated = 0;
    let skipped = 0;

    for (const template of config.templates) {
      const entity =
        existingMap.get(
          template.template_no.toString(),
        ) ??
        existingMap.get(
          template.template_uid,
        ) ??
        existingMap.get(
          template.slip_module,
        );

      if (!entity) {
        await this.createTemplate(template);
        created++;
      } else {
        const changed =
          await this.updateTemplate(
            entity,
            template,
          );

        if (changed) {
          updated++;
        } else {
          skipped++;
        }
      }
    }

    this.printSummary({
      created,
      updated,
      skipped,
      disabled: 0,
    });

    this.info(
      `Total Templates : ${await this.repository.count()}`,
    );
  }

  private async createTemplate(
    template: BankSlipTemplateSeed,
  ): Promise<void> {
    const entity =
      this.repository.create({
        bank_id: null,
        slip_module: template.slip_module,
        template_no: template.template_no,
        template_uid: template.template_uid,
      });

    await this.repository.save(entity);

    this.info(
      `Created template ${template.template_uid}`,
    );
  }

  private async updateTemplate(
    entity: BankSlipTemplate,
    template: BankSlipTemplateSeed,
  ): Promise<boolean> {
    let changed = false;

    if (
      entity.template_no !==
      template.template_no
    ) {
      entity.template_no =
        template.template_no;
      changed = true;
    }

    if (
      entity.template_uid !==
      template.template_uid
    ) {
      entity.template_uid =
        template.template_uid;
      changed = true;
    }

    if (
      entity.slip_module !==
      template.slip_module
    ) {
      entity.slip_module =
        template.slip_module;
      changed = true;
    }

    if (changed) {
      await this.repository.save(entity);

      this.info(
        `Updated template ${template.template_uid}`,
      );
    }

    return changed;
  }
}