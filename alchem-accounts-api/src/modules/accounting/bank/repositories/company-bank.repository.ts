import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { CompanyBankDetails } from '../entities/company-bank.entity';

@Injectable()
export class CompanyBankRepository {
  constructor(
    @InjectRepository(CompanyBankDetails, 'users')
    private readonly repo: Repository<CompanyBankDetails>,
  ) {}

  async findAll() {
    return this.repo.find({ where: { delete_flag: false }, order: { bank_name: 'ASC' } });
  }

  async findOne(id: number) {
    return this.repo.findOne({ where: { company_bank_details_key: id } });
  }

  async create(data: Partial<CompanyBankDetails>) {
    const ent = this.repo.create(data as any);
    return this.repo.save(ent);
  }

  async update(id: number, data: Partial<CompanyBankDetails>) {
    await this.repo.update({ company_bank_details_key: id } as any, data as any);
    return this.findOne(id);
  }

  async delete(id: number) {
    await this.repo.update({ company_bank_details_key: id } as any, { delete_flag: true, active_status: false } as any);
    return true;
  }
}
