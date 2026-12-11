// src/modules/accounting/coa/services/coa.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { ChartOfAccount } from '../../entities/coa.entity';
import { CoaRepository } from '../repositories/coa.repository';
import { CreateCoaDto } from '../dto/create-coa.dto';
import { UpdateCoaDto } from '../dto/update-coa.dto';
import { CoaAuditService } from '../audit/coa-audit.service';
import { AuditActor, diffTracked } from '../audit/coa-audit.types';
import {
  COA_CURRENCY,
  PRIMARY_GROUP_NAMES,
  defaultNormalBalance,
} from '../constants/coa.constants';

@Injectable()
export class CoaService {
  constructor(
    private readonly coaRepo: CoaRepository,
    private readonly dataSource: DataSource,
    private readonly audit: CoaAuditService,
  ) {}

  async getTree() {
    return this.coaRepo.findTree();
  }

  /* ───────────────────────── helpers ───────────────────────── */

  /** A top-level account (parent_id null) is a primary group: fixed, read-only. */
  private isPrimary(a: ChartOfAccount): boolean {
    return a.parent_id === null || a.parent_id === undefined;
  }

  /** Every account is BIF. Blank => BIF, anything else is rejected. */
  private normalizeCurrency(c?: string | null): string {
    const v = c?.trim().toUpperCase();
    if (!v) return COA_CURRENCY;
    if (v !== COA_CURRENCY) {
      throw new BadRequestException(
        `All accounts must use ${COA_CURRENCY} currency (got ${v}).`,
      );
    }
    return v;
  }

  private async resolveParent(parentId: number): Promise<ChartOfAccount> {
    const parent = await this.coaRepo.findOne(parentId);
    if (!parent) {
      throw new BadRequestException(`Parent account ${parentId} does not exist.`);
    }
    if (!parent.is_group) {
      throw new BadRequestException(
        `Parent "${parent.code} – ${parent.name}" is a ledger. Only groups can have sub-accounts.`,
      );
    }
    if (!parent.is_active) {
      throw new BadRequestException(
        `Parent "${parent.code} – ${parent.name}" is inactive.`,
      );
    }
    return parent;
  }

  /* ───────────────────────── create ───────────────────────── */

  async create(dto: CreateCoaDto, actor?: AuditActor) {
    const code = dto.code.trim();
    const name = dto.name.trim();

    // Top level is fixed to the 7 primary groups.
    if (dto.parent_id === undefined || dto.parent_id === null) {
      throw new BadRequestException(
        `Top-level groups are fixed. Create the account under one of: ${PRIMARY_GROUP_NAMES.join(', ')}.`,
      );
    }

    const parent = await this.resolveParent(dto.parent_id);

    // Type is inherited from the parent chain.
    if (dto.account_type && dto.account_type !== parent.account_type) {
      throw new BadRequestException(
        `Account type must be ${parent.account_type} to match its parent "${parent.name}".`,
      );
    }

    const currency = this.normalizeCurrency(dto.currency);
    const is_group = !!dto.is_group;
    const allow_posting = is_group ? false : dto.allow_posting ?? true;

    // 1. Unique code (global)
    if (await this.coaRepo.findByCode(code)) {
      throw new ConflictException(
        'This code already exists. Please enter a unique code.',
      );
    }

    // 2. Unique name under same parent
    if (await this.coaRepo.findByNameAndParent(name, parent.id)) {
      throw new ConflictException(
        'An account with this name already exists under the same parent. Please use a different name.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const created = await this.coaRepo.create(
        {
          code,
          name,
          description: dto.description,
          account_type: parent.account_type,
          normal_balance:
            dto.normal_balance ??
            parent.normal_balance ??
            defaultNormalBalance(parent.account_type),
          parent_id: parent.id,
          is_group,
          allow_posting,
          currency,
          is_default_control: dto.is_default_control ?? false,
        } as Partial<ChartOfAccount>,
        manager,
      );

      await this.audit.record(
        {
          account: created,
          action: 'CREATE',
          before: null,
          after: created,
          actor,
          summary: `Created ${is_group ? 'group' : 'ledger'} "${name}" (${code}) under "${parent.name}"`,
        },
        manager,
      );

      return created;
    });
  }

  /* ───────────────────────── update ───────────────────────── */

  async update(id: number, dto: UpdateCoaDto, actor?: AuditActor) {
    const account = await this.coaRepo.findOne(id);
    if (!account) {
      throw new NotFoundException('Account not found');
    }

    // Lock/system flags do not hide or disable Edit/Move. Keep structural
    // safeguards (primary-root rules, cycles, and destination validation).

    const patch: Partial<ChartOfAccount> = {};

    // ── parent (re-parenting) ──
    if (dto.parent_id === null) {
      throw new BadRequestException(
        'An account cannot be moved to the top level. Top-level groups are fixed.',
      );
    }
    let newParentId = account.parent_id as number;
    if (dto.parent_id !== undefined && dto.parent_id !== account.parent_id) {
      newParentId = dto.parent_id;

      if (newParentId === id) {
        throw new BadRequestException('An account cannot be its own parent.');
      }
      const parent = await this.resolveParent(newParentId);
      // Transfers are intentionally between the seven fixed primary groups.
      // This prevents a move into an arbitrary nested group and keeps the
      // destination predictable for accounting users.
      if (!this.isPrimary(parent) || !parent.system_account) {
        throw new BadRequestException(
          'Choose one of the seven fixed primary groups as the destination.',
        );
      }
      const ancestors = await this.coaRepo.getAncestorIds(newParentId);
      if (ancestors.includes(id)) {
        throw new BadRequestException(
          'This change would create a circular account hierarchy.',
        );
      }
      patch.parent_id = newParentId;
    }

    // ── name ──
    if (dto.name !== undefined) {
      const name = dto.name.trim();
      if (name && name !== account.name) {
        const clash = await this.coaRepo.findByNameAndParent(name, newParentId);
        if (clash && clash.id !== id) {
          throw new ConflictException(
            'An account with this name already exists under the same parent. Please use a different name.',
          );
        }
        patch.name = name;
      }
    }

    if (dto.description !== undefined) {
      patch.description = dto.description?.trim() || (null as any);
    }
    if (dto.normal_balance !== undefined) patch.normal_balance = dto.normal_balance;
    if (dto.is_default_control !== undefined) {
      patch.is_default_control = dto.is_default_control;
    }

    // ── group / ledger ──
    if (dto.is_group !== undefined && dto.is_group !== account.is_group) {
      if (this.isPrimary(account) && !dto.is_group) {
        throw new BadRequestException('A primary group must remain a group.');
      }
      if (!dto.is_group) {
        const kids = await this.coaRepo.findChildren(id);
        if (kids.length > 0) {
          throw new BadRequestException(
            'This group has sub-accounts and cannot be converted to a ledger.',
          );
        }
      }
      patch.is_group = dto.is_group;
    }
    const isGroup = patch.is_group ?? account.is_group;
    if (isGroup) {
      patch.allow_posting = false; // groups never post
    } else if (dto.allow_posting !== undefined) {
      patch.allow_posting = dto.allow_posting;
    } else if (patch.is_group === false) {
      patch.allow_posting = true; // group -> ledger defaults to postable
    }

    // ── currency: BIF only ──
    if (dto.currency !== undefined) {
      patch.currency = this.normalizeCurrency(dto.currency);
    }

    // ── activation ──
    if (dto.is_active !== undefined && dto.is_active !== account.is_active) {
      if (!dto.is_active) await this.assertSafeToDeactivate(id);
      patch.is_active = dto.is_active;
    }

    // A parent change is a hierarchy transfer. Reclassify every descendant
    // to the destination primary group's account type in one DB transaction;
    // IDs, parent-child links, normal balances and postings remain untouched.
    if (patch.parent_id !== undefined && patch.parent_id !== null) {
      const destination = await this.coaRepo.findOne(patch.parent_id);
      if (!destination) throw new BadRequestException('Destination primary group was not found.');

      const all = await this.coaRepo.findAllForHierarchy();
      const byId = new Map(all.map((row) => [row.id, row]));
      const descendants: ChartOfAccount[] = [];
      const queue = [id];
      const visited = new Set<number>();
      while (queue.length) {
        const currentId = queue.shift()!;
        if (visited.has(currentId)) {
          throw new BadRequestException('The account hierarchy contains a circular relationship.');
        }
        visited.add(currentId);
        const current = byId.get(currentId);
        if (!current) continue;
        descendants.push(current);
        all.filter((row) => row.parent_id === currentId).forEach((child) => queue.push(child.id));
      }
      // Locked/system descendants move with their parent as part of the
      // same hierarchy transfer; lock status is preserved unchanged.

      const sourcePrimary = (() => {
        let current: ChartOfAccount | undefined = account;
        const seen = new Set<number>();
        while (current?.parent_id != null && !seen.has(current.id)) {
          seen.add(current.id);
          current = byId.get(current.parent_id);
        }
        return current?.name ?? 'Unknown primary group';
      })();

      return this.dataSource.transaction(async (manager) => {
        let movedRoot: ChartOfAccount | null = null;
        for (const row of descendants) {
          const rowPatch: Partial<ChartOfAccount> = {};
          if (row.id === id) rowPatch.parent_id = destination.id;
          if (row.account_type !== destination.account_type) {
            rowPatch.account_type = destination.account_type;
          }
          const destinationNormalBalance =
            destination.normal_balance ?? defaultNormalBalance(destination.account_type);
          if (row.normal_balance !== destinationNormalBalance) {
            rowPatch.normal_balance = destinationNormalBalance;
          }
          if (row.id === id) Object.assign(rowPatch, patch, { parent_id: destination.id });
          const { changed: rowChanged } = diffTracked(row as any, { ...row, ...rowPatch });
          if (!rowChanged.length) continue;
          const updated = await this.coaRepo.update(row.id, rowPatch, manager);
          const after = updated ?? { ...row, ...rowPatch };
          await this.audit.record(
            {
              account: after,
              action: 'TRANSFER',
              before: row as any,
              after: after as any,
              actor,
              summary: `Transferred ${row.is_group ? 'group' : 'ledger'} "${row.name}" from "${sourcePrimary}" to "${destination.name}"${row.id === id ? ' (hierarchy root)' : ' (inherited reclassification)'}`,
            },
            manager,
          );
          if (row.id === id) movedRoot = updated ?? after;
        }
        return movedRoot ?? this.coaRepo.findOne(id, manager);
      });
    }

    // Nothing actually changed -> no write, no audit noise.
    const { changed } = diffTracked(account as any, { ...account, ...patch });
    if (changed.length === 0) return account;

    const onlyActivation = changed.length === 1 && changed[0] === 'is_active';
    const action = onlyActivation
      ? patch.is_active
        ? 'ACTIVATE'
        : 'DEACTIVATE'
      : 'UPDATE';

    try {
      return await this.dataSource.transaction(async (manager) => {
        const updated = await this.coaRepo.update(id, patch, manager);
        await this.audit.record(
          {
            account: updated ?? account,
            action,
            before: account as any,
            after: (updated ?? { ...account, ...patch }) as any,
            actor,
            summary: `Updated ${changed.join(', ')}`,
          },
          manager,
        );
        return updated;
      });
    } catch (error) {
      console.error('COA UPDATE ERROR:', error);
      throw error;
    }
  }

  /**
   * Explicit hierarchy transfer endpoint. Accepts any movable non-primary
   * account (group, sub-group, or ledger) and moves it beneath one of the
   * seven fixed primary groups. update() performs the transactional subtree
   * reclassification so cross-type moves (ASSET -> EQUITY, etc.) are valid.
   */
  async transferToPrimaryGroup(
    id: number,
    destinationPrimaryGroupId: number,
    actor?: AuditActor,
  ) {
    if (!Number.isInteger(destinationPrimaryGroupId) || destinationPrimaryGroupId <= 0) {
      throw new BadRequestException('A valid destination primary group is required.');
    }
    return this.update(
      id,
      { parent_id: destinationPrimaryGroupId } as UpdateCoaDto,
      actor,
    );
  }

  /* ───────────────────────── activate / lock / delete ───────────────────────── */

  private async setActive(
    account: ChartOfAccount,
    active: boolean,
    actor?: AuditActor,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const updated = await this.coaRepo.update(
        account.id,
        { is_active: active },
        manager,
      );
      await this.audit.record(
        {
          account,
          action: active ? 'ACTIVATE' : 'DEACTIVATE',
          before: account as any,
          after: { ...account, is_active: active },
          actor,
          summary: `${active ? 'Restored' : 'Deactivated'} "${account.name}" (${account.code})`,
        },
        manager,
      );
      return updated;
    });
  }

  async toggleActive(id: number, actor?: AuditActor) {
    const account = await this.coaRepo.findOne(id);
    if (!account) throw new NotFoundException('Account not found');
    if (this.isPrimary(account)) {
      throw new BadRequestException(
        'Primary groups are fixed and cannot be deactivated.',
      );
    }

    // Only guard the active -> inactive direction.
    if (account.is_active) await this.assertSafeToDeactivate(id);

    return this.setActive(account, !account.is_active, actor);
  }

  async toggleLock(id: number, actor?: AuditActor) {
    const account = await this.coaRepo.findOne(id);
    if (!account) throw new NotFoundException('Account not found');
    if (this.isPrimary(account)) {
      throw new BadRequestException(
        'Primary groups are already fixed; they cannot be locked or unlocked.',
      );
    }

    const locked = !account.is_locked;

    await this.dataSource.transaction(async (manager) => {
      await this.coaRepo.update(id, { is_locked: locked }, manager);
      await this.audit.record(
        {
          account,
          action: locked ? 'LOCK' : 'UNLOCK',
          before: account as any,
          after: { ...account, is_locked: locked },
          actor,
          summary: `${locked ? 'Locked' : 'Unlocked'} "${account.name}" (${account.code})`,
        },
        manager,
      );
    });

    return {
      success: true,
      is_locked: locked,
      message: locked ? 'Account locked' : 'Account unlocked',
    };
  }

  async deleteAccount(id: number, actor?: AuditActor) {
    const account = await this.coaRepo.findOne(id);
    if (!account) throw new NotFoundException('Account not found');
    if (this.isPrimary(account)) {
      throw new BadRequestException(
        'Primary groups are fixed and cannot be deleted.',
      );
    }

    if (account.is_active) {
      await this.assertSafeToDeactivate(id);
      await this.setActive(account, false, actor);
    }

    return { success: true, message: 'Account deactivated successfully' };
  }

  private async assertSafeToDeactivate(id: number): Promise<void> {
    const activeChildren = await this.coaRepo.findActiveChildren(id);
    if (activeChildren.length > 0) {
      throw new BadRequestException(
        'This account has active child accounts and cannot be deactivated. Deactivate or reassign its children first.',
      );
    }

    if (await this.coaRepo.hasPostings(id)) {
      throw new BadRequestException(
        'This account has posted transactions and cannot be deactivated.',
      );
    }
  }
}
