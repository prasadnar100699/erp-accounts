// src/modules/accounting/coa/services/coa.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';

import { CoaRepository } from '../repositories/coa.repository';
import { CreateCoaDto } from '../dto/create-coa.dto';
import { UpdateCoaDto } from '../dto/update-coa.dto';

@Injectable()
export class CoaService {
  constructor(private readonly coaRepo: CoaRepository) {}

  async getTree() {
    return this.coaRepo.findTree();
  }

  async create(dto: CreateCoaDto) {
    const code = dto.code.trim();
    const name = dto.name.trim();

    // ── FIX: group → currency must always be NULL, not just posting=false ──
    if (dto.is_group) {
      dto.allow_posting = false;
      dto.currency = null as any;
    }

    // 1. Check unique code (global)
    const existingCode = await this.coaRepo.findByCode(code);
    if (existingCode) {
      throw new ConflictException(
        'This code already exists. Please enter a unique code.',
      );
    }

    // 2. Validate parent exists (if given)
    const parentId = dto.parent_id ?? null;
    if (parentId !== null) {
      const parentExists = await this.coaRepo.existsById(parentId);
      if (!parentExists) {
        throw new BadRequestException(
          `Parent account ${parentId} does not exist.`,
        );
      }
    }

    // 3. Check unique name under the same parent
    const existingName = await this.coaRepo.findByNameAndParent(name, parentId);
    if (existingName) {
      throw new ConflictException(
        'An account with this name already exists under the same parent. Please use a different name.',
      );
    }

    return this.coaRepo.create({ ...dto, code, name, parent_id: parentId });
  }

  async update(id: number, dto: UpdateCoaDto) {
    const account = await this.coaRepo.findOne(id);
    if (!account) {
      throw new NotFoundException('Account not found');
    }

    // ── FIX: system accounts get the same protection as locked accounts.
    // Previously only is_locked was checked, so a system_account that
    // wasn't also explicitly locked could still be edited through PATCH. ──
    if (account.is_locked) {
      throw new BadRequestException(
        'This account is locked and cannot be edited. Unlock it first.',
      );
    }
    if (account.system_account) {
      throw new BadRequestException(
        'This is a system account and cannot be edited.',
      );
    }

    const name = dto.name !== undefined ? dto.name.trim() : undefined;

    // Check name uniqueness under the same parent (when name is being changed)
    if (name && name !== account.name) {
      const parentId = dto.parent_id ?? account.parent_id ?? null;
      const existingName = await this.coaRepo.findByNameAndParent(name, parentId);
      if (existingName && existingName.id !== id) {
        throw new ConflictException(
          'An account with this name already exists under the same parent. Please use a different name.',
        );
      }
    }

    // ── Parent / hierarchy validation ──────────────────────────────────────
    if (dto.parent_id !== undefined && dto.parent_id !== null) {
      const newParentId = dto.parent_id;

      // No self-parent
      if (newParentId === id) {
        throw new BadRequestException('An account cannot be its own parent.');
      }

      // Parent must exist
      const parentExists = await this.coaRepo.existsById(newParentId);
      if (!parentExists) {
        throw new BadRequestException(
          `Parent account ${newParentId} does not exist.`,
        );
      }

      // No circular hierarchy: the new parent must not be a descendant of
      // this account (i.e. this account's id must not appear in the new
      // parent's ancestor chain).
      const ancestors = await this.coaRepo.getAncestorIds(newParentId);
      if (ancestors.includes(id)) {
        throw new BadRequestException(
          'This change would create a circular account hierarchy.',
        );
      }
    }

    // ── Group business rule, enforced on every update too ──────────────────
    const isGroup = dto.is_group ?? account.is_group;
    if (isGroup) {
      dto.allow_posting = false;
      dto.currency = null;
    }

    // ── Deactivation guard: if this update turns the account inactive,
    // it must not have active children or postings. ──
    if (dto.is_active === false && account.is_active) {
      await this.assertSafeToDeactivate(id);
    }

    try {
      return await this.coaRepo.update(id, {
        ...dto,
        ...(name !== undefined ? { name } : {}),
      } as any);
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

    // Only guard the active → inactive direction.
    if (account.is_active) {
      await this.assertSafeToDeactivate(id);
    }

    return this.coaRepo.update(id, {
      is_active: !account.is_active,
    });
  }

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

    if (account.is_active) {
      await this.assertSafeToDeactivate(id);
    }

    await this.coaRepo.update(id, {
      is_active: false,
    });

    return {
      success: true,
      message: 'Account deactivated successfully',
    };
  }

  // ── NEW ────────────────────────────────────────────────────────────────
  // Shared guard used by update(), toggleActive(), and deleteAccount() so
  // the "can't break accounting integrity" rule can't be bypassed by going
  // through a different endpoint.
  // ───────────────────────────────────────────────────────────────────────
  private async assertSafeToDeactivate(id: number): Promise<void> {
    const activeChildren = await this.coaRepo.findActiveChildren(id);
    if (activeChildren.length > 0) {
      throw new BadRequestException(
        'This account has active child accounts and cannot be deactivated. Deactivate or reassign its children first.',
      );
    }

    const hasPostings = await this.coaRepo.hasPostings(id);
    if (hasPostings) {
      throw new BadRequestException(
        'This account has posted transactions and cannot be deactivated.',
      );
    }
  }
}