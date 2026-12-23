// src/modules/accounting/coa/audit/coa-audit.service.ts
import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { CoaAuditLog } from '../../entities/coa-audit-log.entity';
import {
  AuditActor,
  CoaAuditAction,
  SYSTEM_ACTOR,
  diffTracked,
} from './coa-audit.types';

export interface RecordAuditParams {
  account: { id: number; code: string; name: string };
  action: CoaAuditAction;
  /** Snapshot before the change. null for creation. */
  before: Record<string, any> | null;
  /** Full snapshot after the change. */
  after: Record<string, any>;
  actor?: AuditActor;
  summary?: string;
}

export interface AuditSearch {
  accountId?: number;
  action?: string;
  userId?: string;
  from?: string;
  to?: string;
  page?: number;
  pageSize?: number;
}

@Injectable()
export class CoaAuditService {
  constructor(
    @InjectRepository(CoaAuditLog)
    private readonly repo: Repository<CoaAuditLog>,
  ) {}

  /**
   * Append one audit row. Pass the same EntityManager used for the business
   * write so the change and its audit row commit or roll back together.
   */
  async record(p: RecordAuditParams, manager?: EntityManager): Promise<void> {
    const actor = p.actor ?? SYSTEM_ACTOR;
    const { oldValues, newValues, changed } = diffTracked(p.before, p.after);
    const repo = manager ? manager.getRepository(CoaAuditLog) : this.repo;

    await repo.save(
      repo.create({
        account_id: p.account.id,
        account_code: p.account.code,
        account_name: p.account.name,
        action: p.action,
        old_values: oldValues,
        new_values: newValues,
        changed_fields: changed,
        summary: p.summary?.slice(0, 500) ?? null,
        performed_by_id: actor.id ?? null,
        performed_by_name: actor.name ?? null,
        source: actor.source ?? 'UI',
        ip_address: actor.ip ?? null,
        user_agent: actor.userAgent?.slice(0, 255) ?? null,
        batch_id: actor.batchId ?? null,
      }),
    );
  }

  /** Full history of one account plus created / last-modified headline info. */
  async getHistory(accountId: number) {
    const entries = await this.repo.find({
      where: { account_id: accountId },
      order: { created_at: 'DESC', id: 'DESC' },
    });

    const createdRow =
      [...entries]
        .reverse()
        .find((e) => e.action === 'CREATE' || e.action === 'IMPORT_CREATE') ??
      null;
    const lastRow = entries[0] ?? null;

    const who = (e: CoaAuditLog | null) =>
      e
        ? {
            at: e.created_at,
            by_id: e.performed_by_id,
            by_name: e.performed_by_name,
            source: e.source,
          }
        : null;

    return {
      account_id: accountId,
      // null => account pre-dates audit logging
      created: who(createdRow),
      last_modified: who(lastRow),
      total: entries.length,
      entries,
    };
  }

  /** Global, filterable, paged audit search. */
  async search(q: AuditSearch) {
    const page = Math.max(1, Number(q.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(q.pageSize) || 50));

    const qb = this.repo.createQueryBuilder('a');
    if (q.accountId) qb.andWhere('a.account_id = :aid', { aid: q.accountId });
    if (q.action) qb.andWhere('a.action = :act', { act: q.action });
    if (q.userId) qb.andWhere('a.performed_by_id = :uid', { uid: q.userId });
    if (q.from) qb.andWhere('a.created_at >= :from', { from: q.from });
    if (q.to) qb.andWhere('a.created_at <= :to', { to: q.to });

    const [data, total] = await qb
      .orderBy('a.created_at', 'DESC')
      .addOrderBy('a.id', 'DESC')
      .skip((page - 1) * pageSize)
      .take(pageSize)
      .getManyAndCount();

    return { data, total, page, pageSize };
  }
}
