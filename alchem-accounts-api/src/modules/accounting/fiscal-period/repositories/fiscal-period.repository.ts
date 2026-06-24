// src/modules/accounting/fiscal-period/repositories/fiscal-period.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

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
}