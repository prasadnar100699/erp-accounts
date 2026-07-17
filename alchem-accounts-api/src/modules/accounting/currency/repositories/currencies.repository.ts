import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, QueryRunner } from 'typeorm';

import { CurrencyMaster } from '../../entities/currency-master.entity';

@Injectable()
export class CurrenciesRepository {
  constructor(
    @InjectRepository(
      CurrencyMaster,
      'users',
    )
    private readonly repo: Repository<CurrencyMaster>,
  ) {}

  async findAll() {
    return this.repo.find({
      where: {
        active_status: true,
        delete_flag: false,
      },
      order: {
        currency_code: 'ASC',
      },
    });
  }

  async findByCode(code: string) {
    return this.repo.findOne({
      where: {
        currency_code: code,
      },
    });
  }

  async create(data: Partial<any>) {
    const ent = this.repo.create(data as any);
    return this.repo.save(ent);
  }

    async update(currency_key: number, data: Partial<any>) {
    await this.repo.update({ currency_key }, data);
    return this.repo.findOne({ where: { currency_key } });
  }

  async softDelete(currency_key: number) {
    await this.repo.update({ currency_key }, { 
      delete_flag: true, 
      active_status: false 
    });
    return { affected: 1 };
  }

  async findById(currency_key: number) {
    return this.repo.findOne({ where: { currency_key } });
  }
}