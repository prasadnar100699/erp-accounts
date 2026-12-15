// src/modules/accounting/coa/services/coa.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { ApprovalService } from '../../../approval/approval.service';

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
    private readonly approvalService: ApprovalService,
  ) {}

  async getTree() {
    return this.coaRepo.findTree();
  }

  /** COA is the first consumer of the shared company-scoped approval framework. */
  async getApprovalSettings(userKey: number) {
    const config = await this.approvalService.getModuleSettings(userKey, 'COA');
    return {
      create_enabled: !!config.operations.CREATE,
      edit_enabled: !!config.operations.EDIT,
      delete_enabled: !!config.operations.DELETE,
      approver_ids: config.approvers.map((u: any) => String(u.user_key)),
      approvers: config.approvers,
    };
  }

  async saveApprovalSettings(
    input: { create_enabled?: boolean; edit_enabled?: boolean; delete_enabled?: boolean; approver_ids?: string[] },
    userKey: number,
  ) {
    const operations: any = {};
    if (input.create_enabled !== undefined) operations.CREATE = input.create_enabled;
    if (input.edit_enabled !== undefined) operations.EDIT = input.edit_enabled;
    if (input.delete_enabled !== undefined) operations.DELETE = input.delete_enabled;
    const result = await this.approvalService.saveModuleSettings(userKey, 'COA', {
      operations,
      ...(input.approver_ids !== undefined ? { approver_ids: input.approver_ids.map(Number) } : {}),
    });
    return {
      create_enabled: !!result.operations.CREATE,
      edit_enabled: !!result.operations.EDIT,
      delete_enabled: !!result.operations.DELETE,
      approver_ids: result.approvers.map((u: any) => String(u.user_key)),
      approvers: result.approvers,
    };
  }

  private async queueForApproval(
    operation: 'CREATE' | 'EDIT' | 'DELETE',
    payload: Record<string, any>,
    actor?: AuditActor,
  ) {
    const userKey = Number(actor?.id);
    if (!Number.isInteger(userKey) || userKey <= 0) {
      throw new BadRequestException('Unable to identify the user submitting this COA change.');
    }
    return this.approvalService.submitRequest({
      userKey,
      moduleCode: 'COA',
      operation,
      entityType: 'ChartOfAccount',
      entityId: payload?.id ?? null,
      payload,
    });
  }

  async getPendingApprovalInbox(actor?: AuditActor) {
    const userKey = Number(actor?.id);
    if (!Number.isInteger(userKey) || userKey <= 0) return [];
    return this.approvalService.listAssignedPendingRequests(userKey, 'COA');
  }

  async getMyApprovalRequests(actor?: AuditActor) {
    const userKey = Number(actor?.id);
    if (!Number.isInteger(userKey) || userKey <= 0) return [];
    return this.approvalService.listMyRequests(userKey, 'COA');
  }

  async getApprovalRequests(actor?: AuditActor) {
    const userKey = Number(actor?.id);
    if (!Number.isInteger(userKey) || userKey <= 0) return [];
    return this.approvalService.listRequests(userKey, 'COA');
  }

  async reviewApprovalRequest(
    id: number,
    decision: 'APPROVE' | 'REJECT',
    remarks: string | undefined,
    actor?: AuditActor,
  ) {
    if (decision !== 'APPROVE' && decision !== 'REJECT') {
      throw new BadRequestException('Decision must be APPROVE or REJECT.');
    }
    const userKey = Number(actor?.id);
    if (!Number.isInteger(userKey) || userKey <= 0) {
      throw new BadRequestException('Unable to identify the approving user.');
    }
    const request = await this.approvalService.claimForReview(id, userKey);
    try {
      const payload = typeof request.payload === 'string' ? JSON.parse(request.payload) : request.payload;
      if (decision === 'APPROVE') {
        if (request.operation_code === 'CREATE') await this.create(payload, actor, true);
        else if (request.operation_code === 'EDIT') await this.update(Number(payload.id), payload.changes, actor, true);
        else if (request.operation_code === 'DELETE') await this.deleteAccount(Number(payload.id), actor, true);
      }
      return await this.approvalService.finishReview(
        id,
        userKey,
        decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
        remarks,
      );
    } catch (error) {
      await this.approvalService.releaseReviewClaim(id);
      throw error;
    }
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

  async create(dto: CreateCoaDto, actor?: AuditActor, bypassApproval = false) {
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

    if (!bypassApproval) {
      const pending = await this.queueForApproval('CREATE', dto as any, actor);
      if (pending) return pending;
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

  async update(id: number, dto: UpdateCoaDto, actor?: AuditActor, bypassApproval = false) {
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
      if (this.isPrimary(account) || account.system_account) {
        throw new BadRequestException('Fixed primary groups cannot be moved.');
      }
      const parent = await this.resolveParent(newParentId);
      if (parent.id === account.parent_id) {
        throw new BadRequestException('This account is already under the selected parent.');
      }
      const ancestors = await this.coaRepo.getAncestorIds(newParentId);
      if (newParentId === id || ancestors.includes(id)) {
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

    if (!bypassApproval && diffTracked(account as any, { ...account, ...patch }).changed.length > 0) {
      const pending = await this.queueForApproval('EDIT', { id, changes: dto }, actor);
      if (pending) return pending;
    }

    // A parent change moves the selected node and its complete subtree.
    // Account type and normal balance are inherited from the destination's
    // fixed primary group; account IDs and posting references remain intact.
    if (patch.parent_id !== undefined && patch.parent_id !== null) {
      const destinationParent = await this.coaRepo.findOne(patch.parent_id);
      if (!destinationParent || !destinationParent.is_group) {
        throw new BadRequestException('Destination must be a valid group or sub-group.');
      }

      const all = await this.coaRepo.findAllForHierarchy();
      const byId = new Map(all.map((row) => [row.id, row]));
      let destinationPrimary: ChartOfAccount | undefined = destinationParent;
      const destinationSeen = new Set<number>();
      while (destinationPrimary?.parent_id != null) {
        if (destinationSeen.has(destinationPrimary.id)) {
          throw new BadRequestException('The destination hierarchy contains a circular relationship.');
        }
        destinationSeen.add(destinationPrimary.id);
        destinationPrimary = byId.get(destinationPrimary.parent_id);
      }
      if (!destinationPrimary || !this.isPrimary(destinationPrimary) || !destinationPrimary.system_account) {
        throw new BadRequestException('Destination must belong to one of the fixed primary groups.');
      }
      const destination = destinationParent;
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
          if (row.account_type !== destinationPrimary.account_type) {
            rowPatch.account_type = destinationPrimary.account_type;
          }
          const destinationNormalBalance =
            destinationPrimary.normal_balance ?? defaultNormalBalance(destinationPrimary.account_type);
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
   * Move a group, sub-group, or ledger beneath any eligible destination
   * group/sub-group. update() moves the full subtree and derives accounting
   * classification from the destination's fixed primary group.
   */
  async transferHierarchy(
    id: number,
    destinationParentId: number,
    actor?: AuditActor,
  ) {
    if (!Number.isInteger(destinationParentId) || destinationParentId <= 0) {
      throw new BadRequestException('A valid destination group is required.');
    }
    return this.update(
      id,
      { parent_id: destinationParentId } as UpdateCoaDto,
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

  async deleteAccount(id: number, actor?: AuditActor, bypassApproval = false) {
    const account = await this.coaRepo.findOne(id);
    if (!account) throw new NotFoundException('Account not found');
    if (this.isPrimary(account)) {
      throw new BadRequestException(
        'Primary groups are fixed and cannot be deleted.',
      );
    }

    if (!bypassApproval) {
      const pending = await this.queueForApproval('DELETE', { id }, actor);
      if (pending) return pending;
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
