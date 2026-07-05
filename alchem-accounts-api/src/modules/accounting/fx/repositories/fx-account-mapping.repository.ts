// src/modules/accounting/fx/repositories/fx-account-mapping.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FxAccountMapping } from '../entities/fx-account-mapping.entity';

@Injectable()
export class FxAccountMappingRepository {
  constructor(
    @InjectRepository(FxAccountMapping)
    private readonly repo: Repository<FxAccountMapping>,
  ) {}

  async getByModule(companyKey: number, module: string): Promise<FxAccountMapping | null> {
    return this.repo.findOne({ where: { company_key: companyKey, module } });
  }

  async upsert(data: {
    company_key: number;
    module: string;
    gain_account_id: number;
    loss_account_id: number;
  }): Promise<FxAccountMapping> {
    const existing = await this.getByModule(data.company_key, data.module);

    if (existing) {
      existing.gain_account_id = data.gain_account_id;
      existing.loss_account_id = data.loss_account_id;
      return this.repo.save(existing);
    }

    const created = this.repo.create(data);
    return this.repo.save(created);
  }
}