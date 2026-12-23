// src/modules/accounting/coa/services/coa.service.ts
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { DataSource, EntityManager } from 'typeorm';
import { ApprovalService } from '../../../approval/approval.service';

import { ChartOfAccount } from '../../entities/coa.entity';
import { CoaRepository } from '../repositories/coa.repository';
import { CreateCoaDto } from '../dto/create-coa.dto';
import { UpdateCoaDto } from '../dto/update-coa.dto';
import { CoaAuditService } from '../audit/coa-audit.service';
import { AuditActor, diffTracked } from '../audit/coa-audit.types';
import { PartyCoaMappingService } from '../../party-ledger/services/party-coa-mapping.service';
import { CoaPartyOpeningService } from '../../coa-import/services/coa-party-opening.service';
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
    private readonly partyMapping: PartyCoaMappingService,
    private readonly partyOpening: CoaPartyOpeningService,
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

    if (!!dto.party_type !== !!dto.party_id) {
      throw new BadRequestException('party_type and party_id must be supplied together.');
    }
    if (dto.party_type && !dto.company_key) {
      throw new BadRequestException('company_key is required when linking a customer or supplier ledger.');
    }
    if (dto.party_type && isNaN(Number(dto.party_id))) {
      throw new BadRequestException('A valid party_id is required for party ledger mapping.');
    }
    if (dto.opening_balance?.enabled) {
      if (!dto.party_type || !dto.party_id || !dto.company_key) {
        throw new BadRequestException('Opening balance can only be supplied when a customer or supplier party is linked to the COA.');
      }
      if (!dto.opening_balance.effective_date || !dto.opening_balance.fiscal_period_id) {
        throw new BadRequestException('Opening balance effective_date and fiscal_period_id are required.');
      }
      const debit = Number(dto.opening_balance.debit ?? 0);
      const credit = Number(dto.opening_balance.credit ?? 0);
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0) {
        throw new BadRequestException('Opening debit and credit must be valid non-negative amounts.');
      }
      if (Math.round(debit * 100) !== debit * 100 || Math.round(credit * 100) !== credit * 100) {
        throw new BadRequestException('Opening debit and credit support a maximum of two decimal places.');
      }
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
      let openingJournalEntryId: number | undefined;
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

      if (dto.party_type && dto.party_id) {
        const queryRunner = manager.queryRunner;
        if (!queryRunner) throw new BadRequestException('COA transaction context is unavailable for party mapping.');
        await this.partyMapping.link(queryRunner, String(dto.company_key), dto.party_type, Number(dto.party_id), created.id, Number(actor?.id) || undefined);

        // Opening balance is posted only when the COA is actually created.
        // If approval is enabled, this method is invoked only after approval,
        // because reviewApprovalRequest() calls create(..., true).
        if (dto.opening_balance?.enabled) {
          const debit = Number(dto.opening_balance.debit ?? 0);
          const credit = Number(dto.opening_balance.credit ?? 0);
          if (debit !== 0 || credit !== 0) {
            const historyInsert: any = await manager.query(
              `INSERT INTO party_opening_balance_history
                (company_key, party_type, party_id, coa_account_id, fiscal_period_id,
                 opening_debit, opening_credit, effective_date, operation_status,
                 revision_no, created_by, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', 1, ?, NOW())`,
              [String(dto.company_key), dto.party_type, Number(dto.party_id), created.id,
                Number(dto.opening_balance.fiscal_period_id), debit, credit,
                dto.opening_balance.effective_date, Number(actor?.id) || null],
            );
            const historyId = Number(historyInsert?.insertId);
            if (!historyId) throw new BadRequestException('Unable to create party opening balance history.');
            const openingResult = await this.partyOpening.postOpeningJournal(
              {
                batchId: historyId,
                sessionId: `COA-CREATE-${historyId}`,
                type: dto.party_type === 'CUSTOMER' ? 'CLIENT' : 'SUPPLIER',
                voucherDate: String(dto.opening_balance.effective_date),
                fiscalPeriodId: Number(dto.opening_balance.fiscal_period_id),
                offsetAccountId: dto.opening_balance.offset_account_id,
                companyKey: String(dto.company_key),
                lines: [{
                  accountId: created.id,
                  accountCode: created.code,
                  accountName: created.name,
                  debit,
                  credit,
                  partyKey: Number(dto.party_id),
                }],
              },
              queryRunner,
            );
            if (!openingResult) throw new BadRequestException('Opening journal was not created.');
            await manager.query(
              `UPDATE party_opening_balance_history SET journal_entry_id = ? WHERE id = ?`,
              [openingResult.journalEntryId, historyId],
            );
            openingJournalEntryId = openingResult.journalEntryId;
          }
        }
      }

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

      return openingJournalEntryId
        ? {
            ...created,
            opening_balance_status: 'POSTED',
            opening_journal_entry_id: openingJournalEntryId,
          }
        : created;
    });
  }

  /* ───────────────────────── update ───────────────────────── */

  async update(id: number, dto: UpdateCoaDto, actor?: AuditActor, bypassApproval = false) {
    const account = await this.coaRepo.findOne(id);
    if (!account) {
      throw new NotFoundException('Account not found');
    }
    const openingBalanceRequested = dto.opening_balance?.enabled === true;
    if (openingBalanceRequested && dto.opening_balance) {
      if (account.is_group || dto.is_group === true) {
        throw new BadRequestException('Opening balances can only be added to party ledger accounts.');
      }
      if (!dto.company_key?.trim()) {
        throw new BadRequestException('company_key is required to save a party opening balance.');
      }
      if (!dto.opening_balance?.effective_date || !dto.opening_balance.fiscal_period_id) {
        throw new BadRequestException('Opening balance effective_date and fiscal_period_id are required.');
      }
      const debit = Number(dto.opening_balance.debit ?? 0);
      const credit = Number(dto.opening_balance.credit ?? 0);
      if (!Number.isFinite(debit) || !Number.isFinite(credit) || debit < 0 || credit < 0) {
        throw new BadRequestException('Opening debit and credit must be valid non-negative amounts.');
      }
      if (Math.round(debit * 100) !== debit * 100 || Math.round(credit * 100) !== credit * 100) {
        throw new BadRequestException('Opening debit and credit support a maximum of two decimal places.');
      }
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

    const { changed } = diffTracked(account as any, { ...account, ...patch });
    if (!bypassApproval && (changed.length > 0 || openingBalanceRequested)) {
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
    if (changed.length === 0 && !openingBalanceRequested) return account;

    const onlyActivation = changed.length === 1 && changed[0] === 'is_active';
    const action = onlyActivation
      ? patch.is_active
        ? 'ACTIVATE'
        : 'DEACTIVATE'
      : 'UPDATE';

    try {
      return await this.dataSource.transaction(async (manager) => {
        const updated = changed.length > 0
          ? await this.coaRepo.update(id, patch, manager)
          : account;
        const result = updated ?? account;
        if (changed.length > 0) {
          await this.audit.record(
            {
              account: result,
              action,
              before: account as any,
              after: result as any,
              actor,
              summary: `Updated ${changed.join(', ')}`,
            },
            manager,
          );
        }
        if (openingBalanceRequested) {
          const openingResult = await this.postOpeningBalanceRevision(
            manager,
            account,
            dto,
            actor,
          );
          return {
            ...result,
            opening_balance_status: openingResult.status,
            opening_balance_history_id: openingResult.historyId,
            opening_journal_entry_id: openingResult.journalEntryId,
          };
        }
        return result;
      });
    } catch (error) {
      console.error('COA UPDATE ERROR:', error);
      throw error;
    }
  }

  private async postOpeningBalanceRevision(
    manager: EntityManager,
    account: ChartOfAccount,
    dto: UpdateCoaDto,
    actor?: AuditActor,
  ): Promise<{
    status: 'POSTED' | 'NO_CHANGE';
    historyId: number | null;
    journalEntryId: number | null;
  }> {
    const opening = dto.opening_balance!;
    const companyKey = dto.company_key!.trim();
    const fiscalPeriodId = Number(opening.fiscal_period_id);
    const targetDebit = Number(opening.debit ?? 0);
    const targetCredit = Number(opening.credit ?? 0);
    const mappings: any[] = await manager.query(
      `SELECT party_type, party_id
         FROM party_coa_mapping
        WHERE company_key = ? AND coa_account_id = ? AND is_active = 1
        LIMIT 1 FOR UPDATE`,
      [companyKey, account.id],
    );
    if (!mappings.length) {
      throw new BadRequestException('This account is not an active party ledger for the selected company.');
    }
    const { party_type: partyType, party_id: partyId } = mappings[0];
    const runner = manager.queryRunner;
    if (!runner) throw new BadRequestException('COA transaction context is unavailable for opening balance posting.');

    const existingRows: any[] = opening.history_id
      ? await manager.query(
          `SELECT id, opening_debit, opening_credit, effective_date,
                  operation_status, journal_entry_id, revision_no
             FROM party_opening_balance_history
            WHERE id = ? AND company_key = ? AND party_type = ? AND party_id = ?
              AND coa_account_id = ? AND fiscal_period_id = ?
            LIMIT 1 FOR UPDATE`,
          [opening.history_id, companyKey, partyType, partyId, account.id, fiscalPeriodId],
        )
      : [];
    const existing = existingRows[0];
    if (opening.history_id && !existing) {
      throw new NotFoundException('The opening balance history entry was not found for this party and fiscal period.');
    }
    if (existing?.journal_entry_id != null) {
      if (
        String(existing.operation_status).toUpperCase() === 'POSTED' &&
        Number(existing.opening_debit) === targetDebit &&
        Number(existing.opening_credit) === targetCredit
      ) {
        return {
          status: 'POSTED',
          historyId: Number(existing.id),
          journalEntryId: Number(existing.journal_entry_id),
        };
      }
      throw new ConflictException('This opening balance history entry already has a journal. Submit a new balance revision instead.');
    }
    if (existing && ['REVERSED', 'CANCELLED'].includes(String(existing.operation_status).toUpperCase())) {
      throw new ConflictException('A reversed or cancelled opening balance entry cannot be posted again.');
    }

    const postedRows: any[] = await manager.query(
      `SELECT opening_debit, opening_credit
         FROM party_opening_balance_history
        WHERE company_key = ? AND party_type = ? AND party_id = ?
          AND coa_account_id = ? AND fiscal_period_id = ?
          AND operation_status = 'POSTED' AND journal_entry_id IS NOT NULL
        ORDER BY revision_no DESC, id DESC
        LIMIT 1 FOR UPDATE`,
      [companyKey, partyType, partyId, account.id, fiscalPeriodId],
    );
    const postedDebit = Number(postedRows?.[0]?.opening_debit ?? 0);
    const postedCredit = Number(postedRows?.[0]?.opening_credit ?? 0);
    const debitChange = targetDebit - postedDebit;
    const creditChange = targetCredit - postedCredit;
    const adjustmentDebit = Math.round(
      (Math.max(debitChange, 0) + Math.max(-creditChange, 0)) * 100,
    ) / 100;
    const adjustmentCredit = Math.round(
      (Math.max(-debitChange, 0) + Math.max(creditChange, 0)) * 100,
    ) / 100;

    if (adjustmentDebit === 0 && adjustmentCredit === 0) {
      if (existing) {
        await manager.query(
          `UPDATE party_opening_balance_history
              SET opening_debit = ?, opening_credit = ?, effective_date = ?,
                  operation_status = 'CANCELLED'
            WHERE id = ?`,
          [targetDebit, targetCredit, opening.effective_date, existing.id],
        );
      }
      return {
        status: 'NO_CHANGE',
        historyId: existing ? Number(existing.id) : null,
        journalEntryId: null,
      };
    }

    let historyId: number;
    let revisionNo: number;
    if (existing) {
      historyId = Number(existing.id);
      revisionNo = Number(existing.revision_no);
      await manager.query(
        `UPDATE party_opening_balance_history
            SET opening_debit = ?, opening_credit = ?, effective_date = ?,
                operation_status = 'POSTED'
          WHERE id = ?`,
        [targetDebit, targetCredit, opening.effective_date, historyId],
      );
    } else {
      const revisions: any[] = await manager.query(
        `SELECT COALESCE(MAX(revision_no), 0) AS max_revision
           FROM party_opening_balance_history
          WHERE company_key = ? AND party_type = ? AND party_id = ?
            AND coa_account_id = ? AND fiscal_period_id = ?`,
        [companyKey, partyType, partyId, account.id, fiscalPeriodId],
      );
      revisionNo = Number(revisions?.[0]?.max_revision ?? 0) + 1;
      const insertResult: any = await manager.query(
        `INSERT INTO party_opening_balance_history
          (company_key, party_type, party_id, coa_account_id, fiscal_period_id,
           opening_debit, opening_credit, effective_date, operation_status,
           revision_no, created_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'POSTED', ?, ?, NOW())`,
        [
          companyKey,
          partyType,
          Number(partyId),
          account.id,
          fiscalPeriodId,
          targetDebit,
          targetCredit,
          opening.effective_date,
          revisionNo,
          Number(actor?.id) || null,
        ],
      );
      historyId = Number(insertResult?.insertId);
      if (!historyId) throw new BadRequestException('Unable to create party opening balance history.');
    }

    const journal = await this.partyOpening.postOpeningJournal(
      {
        batchId: historyId,
        sessionId: `COA-EDIT-${historyId}-R${revisionNo}`,
        type: partyType === 'CUSTOMER' ? 'CLIENT' : 'SUPPLIER',
        voucherDate: String(opening.effective_date),
        fiscalPeriodId,
        offsetAccountId: opening.offset_account_id,
        companyKey,
        lines: [{
          accountId: account.id,
          accountCode: account.code,
          accountName: account.name,
          debit: adjustmentDebit,
          credit: adjustmentCredit,
          partyKey: Number(partyId),
        }],
      },
      runner,
    );
    if (!journal) throw new BadRequestException('Opening balance adjustment journal was not created.');
    await manager.query(
      `UPDATE party_opening_balance_history
          SET journal_entry_id = ?, operation_status = 'POSTED'
        WHERE id = ?`,
      [journal.journalEntryId, historyId],
    );
    return {
      status: 'POSTED',
      historyId,
      journalEntryId: journal.journalEntryId,
    };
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
