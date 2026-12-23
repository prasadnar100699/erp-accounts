import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BankDetails } from '../entities/bank-details.entity';

/**
 * bank_details lives in the INVENTORY DB (connection name: 'inventory')
 */
@Injectable()
export class BankDetailsRepository {
  constructor(
    @InjectRepository(BankDetails, 'inventory')
    private readonly repo: Repository<BankDetails>,
  ) {}

  async findAll(companyKey?: number) {
    const where: any = {
      active_status: true as any,
      module_key: 0,
      module_name: 'BENEFICIARY',
    };
    if (companyKey != null) {
      where.company_key = companyKey;
    }
    return this.repo.find({ where, order: { bank_details_key: 'ASC' } });
  }

  async findOne(id: number) {
    return this.repo.findOne({
      where: { bank_details_key: id },
    });
  }

  async findByBankKey(bankKey: number, companyKey?: number) {
    const where: any = { bank_key: bankKey };
    if (companyKey != null) {
      where.company_key = companyKey;
    }
    return this.repo.findOne({ where });
  }

  async create(data: Partial<BankDetails>) {
    const entity = this.repo.create(data as any);
    return this.repo.save(entity);
  }

  async update(id: number, data: Partial<BankDetails>) {
    await this.repo.update({ bank_details_key: id }, data as any);
    return this.findOne(id);
  }

  async delete(id: number) {
    await this.repo.delete({ bank_details_key: id });
    return true;
  }
}
