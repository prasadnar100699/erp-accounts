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

  // async getAllByCompany(companyKey: number) {
  //   return this.fiscalRepo.getAllByCompany(companyKey);
  // }

  // async getAll() {
  //   return this.fiscalRepo.getAll();
  // }
}