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
    return this.repo.find({
      order: {
        bank_name: 'ASC',
      },
    });
  }

  async findOne(id: number) {
    return this.repo.findOne({
      where: {
        company_bank_details_key: id,
      },
    });
  }

  async create(data: Partial<CompanyBankDetails>) {
    const entity = this.repo.create(data);
    return this.repo.save(entity);
  }

  async update(id: number, data: Partial<CompanyBankDetails>) {
    await this.repo.update(
      { company_bank_details_key: id },
      data,
    );

    return this.findOne(id);
  }

  async delete(id: number) {
    await this.repo.delete({
      company_bank_details_key: id,
    });

    return true;
  }
}