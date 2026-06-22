// src/modules/accounting/coa/services/coa.service.ts
import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { CoaRepository } from '../repositories/coa.repository';
import { CreateCoaDto } from '../dto/create-coa.dto';
import { UpdateCoaDto } from '../dto/update-coa.dto';

@Injectable()
export class CoaService {
  constructor(private readonly coaRepo: CoaRepository) {}

  async getTree() {
    return this.coaRepo.findTree();
  }

  async getNextCode(parentId?: number) {
    // Implement logic similar to Python (calculate_next_code)
    // For now, simple version — improve later
    return { nextCode: '1000' }; // Placeholder
  }

  async create(dto: CreateCoaDto) {
    // Add full validation logic from Python (cycle check, code generation, etc.)
    const account = await this.coaRepo.create(dto as any);
    return account;
  }

  async update(id: number, dto: UpdateCoaDto) {
    const account = await this.coaRepo.findOne(id);
    if (!account) throw new NotFoundException('Account not found');

    if (account.is_locked) throw new BadRequestException('Account is locked');

    return this.coaRepo.update(id, dto as any);
  }

  async toggleActive(id: number) {
    // Implement full logic from Python
    const account = await this.coaRepo.findOne(id);
    if (!account) throw new NotFoundException('Account not found');

    account.is_active = !account.is_active;
    return this.coaRepo.update(id, { is_active: account.is_active });
  }

  async lockAccount(id: number) {
    const account = await this.coaRepo.findOne(id);
    if (!account) throw new NotFoundException('Account not found');
    return this.coaRepo.update(id, { is_locked: true });
  }
}