// services/bank-slip-template.service.ts
import { Injectable, NotFoundException } from '@nestjs/common';
import { BankSlipTemplateRepository } from '../repositories/bank-slip-template.repository';
import { AssignBankDto } from '../dto/assign-bank.dto';

@Injectable()
export class BankSlipTemplateService {
  constructor(private readonly repo: BankSlipTemplateRepository) {}

  async findAll() {
    return this.repo.findAll();
  }

  async findOne(id: number) {
    const tpl = await this.repo.findById(id);
    if (!tpl) throw new NotFoundException(`Template ${id} not found`);
    return tpl;
  }

  async assignBank(id: number, dto: AssignBankDto) {
    await this.findOne(id); // 404 guard
    return this.repo.assignBank(id, dto.bank_id ?? null);
  }
}