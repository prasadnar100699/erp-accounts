// src/modules/accounting/fiscal-period/fiscal-period.module.ts
import {
  Injectable,
  BadRequestException,
} from '@nestjs/common';

import { FiscalPeriodRepository } from '../repositories/fiscal-period.repository';

@Injectable()
export class FiscalPeriodService {
  constructor(
    private readonly fiscalRepo: FiscalPeriodRepository,
  ) {}

  async validateFiscalPeriod(
    fiscalPeriodId?: number,
  ) {
    if (!fiscalPeriodId) {
      throw new BadRequestException(
        'Fiscal period is required',
      );
    }

    const period =
      await this.fiscalRepo.findById(
        fiscalPeriodId,
      );

    if (!period) {
      throw new BadRequestException(
        'Fiscal period not found',
      );
    }

    if (period.locked) {
      throw new BadRequestException(
        'Fiscal period is locked',
      );
    }

    return period;
  }

  async getCurrentFiscalPeriod() {
    return this.fiscalRepo.getCurrentFiscalPeriod();
  }

  async getFiscalPeriodForDate(targetDate: Date) {
    const period = await this.fiscalRepo.findByDate(targetDate);
    if (period) {
      return period;
    }
    return this.fiscalRepo.getCurrentFiscalPeriod();
  }

  async getFiscalPeriodById(id: number) {
    return this.fiscalRepo.findById(id);
  }

  async getAllFiscalPeriods() {
    return this.fiscalRepo.findAll();
  }

  async closeFiscalPeriod(id:number){
  const fp=await this.validateFiscalPeriod(id);
  await this.fiscalRepo.close(id);
  }

  async createFiscalPeriod(data: {
    company_key: number;
    year: number;
    start_date: string;
    end_date: string;
    period_name: string;
  }) {
    return this.fiscalRepo.create({
      company_key: data.company_key,
      year: data.year,
      start_date: new Date(data.start_date),
      end_date: new Date(data.end_date),
      period_name: data.period_name,
      status: 'OPEN',
      locked: false,
      created_at: new Date(),
    });
  }

  async reopenFiscalPeriod(id: number) {
    const period = await this.fiscalRepo.findById(id);

    if (!period) {
      throw new BadRequestException('Fiscal period not found');
    }

    await this.fiscalRepo.reopen(id);
  }

  async setCurrentFiscalPeriod(
    fiscalPeriodId: number,
  ) {
    const period =
      await this.fiscalRepo.findById(
        fiscalPeriodId,
      );

    if (!period) {
      throw new BadRequestException(
        'Fiscal period not found',
      );
    }

    await this.fiscalRepo.setCurrentFiscalPeriod(
      fiscalPeriodId,
    );

    return this.getCurrentFiscalPeriod();
  }
}