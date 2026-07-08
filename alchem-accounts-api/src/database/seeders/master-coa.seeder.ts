import { Injectable } from '@nestjs/common';
import { InjectRepository, InjectDataSource } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { BaseSeeder } from './base-seeder';
import {
  MasterCoaSeedConfig,
  CoaSeedAccount,
} from '../types/seed-config.types';

import { ChartOfAccount } from '../../modules/accounting/entities/coa.entity';

@Injectable()
export class MasterCoaSeeder extends BaseSeeder {
  readonly name = 'Master Chart Of Accounts';
  readonly order = 1;

  private readonly JSON_PATH =
    'src/database/config/coa/seed_master_coa.json';

  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly coaRepository: Repository<ChartOfAccount>,

    @InjectDataSource()
    dataSource: DataSource,
  ) {
    super(dataSource);
  }

  async seed(): Promise<void> {
    const config =
      this.loadJson<MasterCoaSeedConfig>(this.JSON_PATH);

    if (!config.accounts?.length) {
      this.warn('No accounts found in JSON.');
      return;
    }

    this.info(`Template : ${config.template_name}`);
    this.info(`Version  : ${config.version}`);
    this.info(`Accounts : ${config.accounts.length}`);
    this.info('');

    let created = 0;
    let updated = 0;
    let skipped = 0;

    const accountMap = new Map<string, ChartOfAccount>();

    /**
     * ----------------------------------------------------------
     * PASS 1
     * Create / Update Accounts
     * ----------------------------------------------------------
     */

    for (const account of config.accounts) {
      this.validateAccount(account);

      let entity = await this.coaRepository.findOne({
        where: {
          code: account.code,
        },
      });

      if (!entity) {
        entity = this.coaRepository.create({
          code: account.code,
        });

        created++;
      } else {
        updated++;
      }

      entity.name = account.name;
      entity.description = account.description ?? '';
      entity.account_type = account.account_type;
      entity.normal_balance = account.normal_balance ?? '';

      entity.allow_posting =
        account.allow_posting ?? false;

      entity.is_group =
        account.is_group ?? false;

      entity.is_locked =
        account.is_locked ?? true;

      entity.system_account =
        account.system_account ?? true;

      entity.is_active =
        account.is_active ?? true;

      entity.currency =
        account.currency ?? 'INR';

      entity.is_default_control =
        account.is_default_control ?? false;

      await this.coaRepository.save(entity);

      accountMap.set(entity.code, entity);
    }

    /**
     * ----------------------------------------------------------
     * PASS 2
     * Build Parent Hierarchy
     * ----------------------------------------------------------
     */

    for (const account of config.accounts) {
      if (!account.parent_code) {
        continue;
      }

      const child = accountMap.get(account.code);
      const parent = accountMap.get(account.parent_code);

      if (!child) {
        continue;
      }

      if (!parent) {
        this.warn(
          `Parent account ${account.parent_code} not found for ${account.code}`,
        );
        continue;
      }

      if (child.parent_id !== parent.id) {
        child.parent_id = parent.id;

        await this.coaRepository.save(child);
      }
    }

    /**
     * ----------------------------------------------------------
     * PASS 3
     * Force Default Control Accounts
     * ----------------------------------------------------------
     */

    const defaultControls = [
      '1110',
      '1200',
      '2100',
    ];

    await this.coaRepository
      .createQueryBuilder()
      .update()
      .set({
        is_default_control: true,
      })
      .where('code IN (:...codes)', {
        codes: defaultControls,
      })
      .execute();

    /**
     * ----------------------------------------------------------
     * Statistics
     * ----------------------------------------------------------
     */

    const totalAccounts =
      await this.coaRepository.count();

    const totalGroups =
      await this.coaRepository.count({
        where: {
          is_group: true,
        },
      });

    const totalPosting =
      await this.coaRepository.count({
        where: {
          allow_posting: true,
        },
      });

    skipped =
      totalAccounts - created - updated;

    this.printSummary({
      created,
      updated,
      skipped,
    });

    this.info(`Total Accounts : ${totalAccounts}`);
    this.info(`Group Accounts : ${totalGroups}`);
    this.info(`Postable       : ${totalPosting}`);
  }

  /**
   * ----------------------------------------------------------
   * Validation
   * ----------------------------------------------------------
   */

  private validateAccount(
    account: CoaSeedAccount,
  ): void {
    if (!account.code) {
      throw new Error(
        'Account code is required.',
      );
    }

    if (!account.name) {
      throw new Error(
        `Account name missing for ${account.code}`,
      );
    }

    if (!account.account_type) {
      throw new Error(
        `Account type missing for ${account.code}`,
      );
    }
  }
}