import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { CurrencyMaster } from '../../entities/currency-master.entity';

@Injectable()
export class CurrenciesRepository {
  constructor(
    @InjectRepository(CurrencyMaster, 'users')
    private readonly repo: Repository<CurrencyMaster>,
  ) {}

  async findAll() {
    return this.repo.find({
      where: {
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

  async create(data: Partial<CurrencyMaster>) {
    const ent = this.repo.create(data);
    return this.repo.save(ent);
  }

  async update(
    currency_key: number,
    data: Partial<CurrencyMaster>,
  ) {
    await this.repo.update({ currency_key }, data);

    return this.repo.findOne({
      where: { currency_key },
    });
  }

  async softDelete(currency_key: number) {
    const result = await this.repo.update(
      { currency_key },
      {
        delete_flag: true,
      },
    );

    return {
      affected: result.affected ?? 0,
    };
  }

  async findById(currency_key: number) {
    return this.repo.findOne({
      where: { currency_key },
    });
  }
}