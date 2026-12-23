// services/bank-slip-template.service.ts
import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { BankSlipTemplateRepository } from '../repositories/bank-slip-template.repository';
import { AssignBankDto } from '../dto/assign-bank.dto';

@Injectable()
export class BankSlipTemplateService {
  constructor(private readonly repo: BankSlipTemplateRepository) {}

  async findAll() {
    const templates = await this.repo.findAll();
    const assignments = await this.repo.findAllAssignments();
    return templates.map((tpl) => ({
      ...tpl,
      bank_ids: assignments.get(tpl.id) ?? [],
    }));
  }

  async findOne(id: number) {
    const tpl = await this.repo.findById(id);
    if (!tpl) throw new NotFoundException(`Template ${id} not found`);
    const bank_ids = await this.repo.findBanksForTemplate(id);
    return { ...tpl, bank_ids };
  }

  async assignBank(id: number, dto: AssignBankDto) {
    await this.findOne(id); // 404 guard
    if (!dto.bank_id) {
      throw new BadRequestException('bank_id is required');
    }
    await this.repo.assignToBank(id, dto.bank_id);
    return {
      message: 'Template assigned',
      template_id: id,
      bank_ids: await this.repo.findBanksForTemplate(id),
    };
  }

  async unassignBank(id: number, bankId: number) {
    await this.findOne(id); // 404 guard
    await this.repo.unassignFromBank(id, bankId);
    return {
      message: 'Template unassigned',
      template_id: id,
      bank_ids: await this.repo.findBanksForTemplate(id),
    };
  }
}