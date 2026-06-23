// src/modules/accounting/coa/services/coa.service.ts
import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';

import { CoaRepository } from '../repositories/coa.repository';
import { CreateCoaDto } from '../dto/create-coa.dto';
import { UpdateCoaDto } from '../dto/update-coa.dto';

@Injectable()
export class CoaService {
  constructor(
    private readonly coaRepo: CoaRepository,
  ) {}

  async getTree() {
    return this.coaRepo.findTree();
  }

  async create(dto: CreateCoaDto) {
    if (dto.is_group) {
      dto.allow_posting = false;
    }
    return this.coaRepo.create(dto);
  }

  async update(id: number, dto: UpdateCoaDto) {
    const account = await this.coaRepo.findOne(id);

    if (!account) {
      throw new NotFoundException('Account not found');
    }

    const isGroup = dto.is_group ?? account.is_group;

    if (isGroup) {
      dto.allow_posting = false;
    }

    try {
      return await this.coaRepo.update(id, dto as any);
    } catch (error) {
      console.error('COA UPDATE ERROR:', error);
      throw error;
    }
  }

  async toggleActive(id: number) {
    const account = await this.coaRepo.findOne(id);

    if (!account) {
      throw new NotFoundException('Account not found');
    }

    return this.coaRepo.update(id, {
      is_active: !account.is_active,
    });
  }

  // ── UPDATED ───────────────────────────────────────────────────────────────
  // Replaced lockAccount with toggleLock to match Python flipping architecture
  // ──────────────────────────────────────────────────────────────────────────
  async toggleLock(id: number) {
    const account = await this.coaRepo.findOne(id);

    if (!account) {
      throw new NotFoundException('Account not found');
    }

    const updatedLockStatus = !account.is_locked;

    await this.coaRepo.update(id, {
      is_locked: updatedLockStatus,
    });

    return {
      success: true,
      is_locked: updatedLockStatus,
      message: updatedLockStatus ? 'Account locked' : 'Account unlocked',
    };
  }

  async deleteAccount(id: number) {
    const account = await this.coaRepo.findOne(id);

    if (!account) {
      throw new NotFoundException('Account not found');
    }

    await this.coaRepo.update(id, {
      is_active: false,
    });

    return {
      success: true,
      message: 'Account deactivated successfully',
    };
  }
}