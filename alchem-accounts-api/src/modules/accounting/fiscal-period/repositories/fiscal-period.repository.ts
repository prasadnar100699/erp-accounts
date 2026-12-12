// src/modules/accounting/fiscal-period/repositories/fiscal-period.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';

import { FiscalPeriod } from '../entities/fiscal-period.entity';
import { CompanyFiscalSettings } from '../entities/company-fiscal-settings.entity';
import { getBusinessToday } from '../../../../common/date/business-date.util';

@Injectable()
export class FiscalPeriodRepository {
  constructor(
    @InjectRepository(FiscalPeriod)
    private readonly fiscalRepo: Repository<FiscalPeriod>,

    @InjectRepository(CompanyFiscalSettings)
    private readonly settingsRepo: Repository<CompanyFiscalSettings>,
  ) {}

  async getCurrentFiscalPeriod(): Promise<FiscalPeriod | null> {
    // First try to get the configured current fiscal period
    const settings = await this.settingsRepo.findOne({
      where: {},
    });

    if (settings?.current_fiscal_period_id) {
      const currentPeriod = await this.fiscalRepo.findOne({
        where: {
          id: settings.current_fiscal_period_id,
        },
      });

      if (currentPeriod) {
        return currentPeriod;
      }
    }

    // Fallback:
    // Find the fiscal period containing today's date
    const today = getBusinessToday();

    const currentPeriod = await this.fiscalRepo
      .createQueryBuilder('fp')
      .where('fp.start_date <= :today', { today })
      .andWhere('fp.end_date >= :today', { today })
      .andWhere('fp.status = :status', { status: 'OPEN' })
      .orderBy('fp.year', 'DESC')
      .getOne();

    if (currentPeriod) {
      // Automatically save it as the current fiscal period
      await this.setCurrentFiscalPeriod(currentPeriod.id);

      return currentPeriod;
    }

    // Final fallback: latest open fiscal period
    return this.fiscalRepo.findOne({
      where: {
        status: 'OPEN',
      },
      order: {
        year: 'DESC',
      },
    });
  }

  async findById(id: number) {
    return this.fiscalRepo.findOne({
      where: { id },
    });
  }

  async findByDate(targetDate: Date): Promise<FiscalPeriod | null> {
    return this.fiscalRepo
      .createQueryBuilder('fp')
      .where('fp.start_date <= :targetDate', { targetDate })
      .andWhere('fp.end_date >= :targetDate', { targetDate })
      .getOne();
  }
  
  async findAll() {
    return this.fiscalRepo.find({
      order: {
        year: 'DESC',
      },
    });
  }

  async create(data: Partial<FiscalPeriod>) {
    const period = this.fiscalRepo.create(data);
    return this.fiscalRepo.save(period);
  }

  async close(id: number) {
    await this.fiscalRepo.update(
      id,
      {
        status: 'CLOSED',
        locked: true,
        updated_at: new Date(),
      },
    );
  }

  async reopen(id:number){
  await this.fiscalRepo.update(id,{
  status:'OPEN',
  locked:false,
  updated_at:new Date()
  });

  }

  async setCurrentFiscalPeriod(fiscalPeriodId: number) {
    const period = await this.fiscalRepo.findOne({
      where: {
        id: fiscalPeriodId,
      },
    });

    if (!period) {
      throw new Error(`Fiscal period ${fiscalPeriodId} not found`);
    }

    let settings = await this.settingsRepo.findOne({
      where: {
        company_key: period.company_key,
      },
    });

    if (settings) {
      settings.current_fiscal_period_id = fiscalPeriodId;
      settings.updated_at = new Date();

      return this.settingsRepo.save(settings);
    }

    const newSettings = this.settingsRepo.create({
      company_key: period.company_key,
      current_fiscal_period_id: fiscalPeriodId,
      fiscal_year_start_month: 1,
      fiscal_year_end_month: 12,
      created_at: new Date(),
      updated_at: new Date(),
    });

    return this.settingsRepo.save(newSettings);
  }
}