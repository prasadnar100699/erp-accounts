// src/modules/accounting/coa/services/coa-primary-group.seeder.ts
import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { CoaRepository } from '../repositories/coa.repository';
import { CoaAuditService } from '../audit/coa-audit.service';
import { SYSTEM_ACTOR } from '../audit/coa-audit.types';
import { ChartOfAccount } from '../../entities/coa.entity';
import { COA_CURRENCY, PRIMARY_GROUPS } from '../constants/coa.constants';

const key = (s: string) => (s ?? '').trim().toLowerCase();

/**
 * Idempotent. On every boot makes sure the 7 fixed primary groups exist as
 * locked system groups.
 *  - matches by (case-insensitive) name;
 *  - safely adopts the unambiguous legacy roots (Assets / Liabilities / Equity)
 *    by renaming them;
 *  - creates anything still missing on the preferred code (or next free one);
 *  - NEVER touches other top-level accounts (legacy "Income" / "Expenses" etc.).
 *    These are only reported in the log so they can be re-parented by a human.
 */
@Injectable()
export class CoaPrimaryGroupSeeder implements OnApplicationBootstrap {
  private readonly logger = new Logger(CoaPrimaryGroupSeeder.name);

  constructor(
    private readonly coaRepo: CoaRepository,
    private readonly audit: CoaAuditService,
    private readonly dataSource: DataSource,
  ) {}

  async onApplicationBootstrap() {
    try {
      await this.seed();
    } catch (err) {
      // Never block app start-up over seeding.
      this.logger.error(
        `Primary group seeding failed: ${(err as Error).message}`,
        (err as Error).stack,
      );
    }
  }

  async seed() {
    const roots = await this.coaRepo.findRoots();
    const adopted = new Set<number>();

    for (const pg of PRIMARY_GROUPS) {
      let existing =
        roots.find((r) => !adopted.has(r.id) && key(r.name) === key(pg.name)) ??
        (pg.legacyName
          ? roots.find(
              (r) =>
                !adopted.has(r.id) &&
                !r.system_account &&
                key(r.name) === pg.legacyName,
            )
          : undefined);

      const desired: Partial<ChartOfAccount> = {
        name: pg.name,
        account_type: pg.account_type,
        normal_balance: pg.normal_balance,
        is_group: true,
        allow_posting: false,
        currency: COA_CURRENCY,
        is_active: true,
        is_locked: true,
        system_account: true,
      };

      if (!existing) {
        const code = await this.freeCode(pg.code);
        await this.dataSource.transaction(async (manager) => {
          const created = await this.coaRepo.create(
            { ...desired, code, parent_id: null } as Partial<ChartOfAccount>,
            manager,
          );
          await this.audit.record(
            {
              account: created,
              action: 'CREATE',
              before: null,
              after: created,
              actor: SYSTEM_ACTOR,
              summary: `Seeded primary group "${pg.name}" (${code})`,
            },
            manager,
          );
          adopted.add(created.id);
        });
        this.logger.log(`Created primary group ${pg.name} (${code})`);
        continue;
      }

      adopted.add(existing.id);

      const drift = Object.entries(desired).filter(
        ([k, v]) => (existing as any)[k] !== v,
      );
      if (drift.length === 0) continue;

      const before = { ...existing };
      await this.dataSource.transaction(async (manager) => {
        const updated = await this.coaRepo.update(existing!.id, desired, manager);
        await this.audit.record(
          {
            account: updated ?? existing!,
            action: 'SYSTEM_SYNC',
            before: before as any,
            after: { ...existing, ...desired } as any,
            actor: SYSTEM_ACTOR,
            summary: `Aligned "${before.name}" to primary group "${pg.name}"`,
          },
          manager,
        );
      });
      this.logger.log(`Aligned ${before.name} -> ${pg.name}`);
    }

    const legacy = roots.filter((r) => !adopted.has(r.id));
    if (legacy.length) {
      this.logger.warn(
        `Top-level accounts outside the 7 primary groups (re-parent them, they cannot be edited here): ` +
          legacy.map((r) => `${r.code} ${r.name}`).join(', '),
      );
    }
  }

  private async freeCode(preferred: string): Promise<string> {
    let code = preferred;
    let n = 0;
    while (await this.coaRepo.findByCode(code)) {
      n++;
      code = String(Number(preferred) + n);
      if (n > 99) throw new Error(`No free code near ${preferred}`);
    }
    return code;
  }
}
