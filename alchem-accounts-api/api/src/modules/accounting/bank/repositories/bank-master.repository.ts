import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BankMaster } from '../entities/bank-master.entity';

@Injectable()
export class BankMasterRepository {
  constructor(
    @InjectRepository(BankMaster, 'users')
    private readonly repo: Repository<BankMaster>,
  ) {}

  async findActive() {
    return this.repo.find({
      where: { active_status: true as any, delete_flag: false as any },
      order: { bank_name: 'ASC' },
    });
  }

  async findByKey(bankKey: number) {
    return this.repo.findOne({
      where: { bank_key: bankKey },
    });
  }

  async create(data: Partial<BankMaster>) {
    const ent = this.repo.create(data as any);
    return this.repo.save(ent);
  }
}
