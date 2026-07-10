// src/modules/accounting/fiscal-period/repositories/fiscal-period.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';

import { FiscalPeriod } from '../entities/fiscal-period.entity';
import { CompanyFiscalSettings } from '../entities/company-fiscal-settings.entity';

@Injectable()
export class FiscalPeriodRepository {
  constructor(
    @InjectRepository(FiscalPeriod)
    private readonly fiscalRepo: Repository<FiscalPeriod>,

    @InjectRepository(CompanyFiscalSettings)
    private readonly settingsRepo: Repository<CompanyFiscalSettings>,
  ) {}

  async getCurrentFiscalPeriod() {
    const settings =
      await this.settingsRepo.findOne({
        where: {},
      });

    if (!settings?.current_fiscal_period_id) {
      return null;
    }

    return this.fiscalRepo.findOne({
      where: {
        id: settings.current_fiscal_period_id,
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

  // async getAllByCompany(companyKey: number) {
  //   return this.fiscalRepo.find({
  //     where: { company_key: companyKey },
  //     order: { year: 'DESC' }
  //   });
  // }

  // async getAll() {
  //   return this.fiscalRepo.find({
  //     order: { year: 'DESC' }
  //   });
  // }
}