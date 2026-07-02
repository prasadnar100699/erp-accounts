import { Injectable } from '@nestjs/common';
import { BankMasterRepository } from '../repositories/bank-master.repository';

@Injectable()
export class BankMasterService {
  constructor(private readonly repo: BankMasterRepository) {}

  async getActiveBanks() {
    return this.repo.findActive();
  }

  async create(data: any) {
    return this.repo.create(data);
  }
}
