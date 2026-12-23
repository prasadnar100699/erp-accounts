// src/modules/accounting/coa-import/repository/coa-import.repository.ts
import { Injectable } from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, QueryRunner, Repository } from 'typeorm';
import { ChartOfAccount } from '../../entities/coa.entity';
import { CoaImportRowResultDto } from '../dto/coa-import-row.dto';
import { ImportCoaOptionsDto } from '../dto/import-coa-options.dto';
import { CoaAuditService } from '../../coa/audit/coa-audit.service';
import { AuditActor } from '../../coa/audit/coa-audit.types';
import { COA_CURRENCY } from '../../coa/constants/coa.constants';

/**
 * Persists validated COA rows in dependency order (parents before children)
 * inside a single transaction.
 *
 * `afterCreate` (optional) runs inside the same transaction just before commit,
 * with a map of UPPERCASE account code -> account id for every row written.
 * Used by the supplier/client import to create party mappings atomically.
 */
@Injectable()
export class CoaImportRepository {
  constructor(
    @InjectRepository(ChartOfAccount)
    private readonly coaRepo: Repository<ChartOfAccount>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly audit: CoaAuditService,
  ) {}

  async postBatch(
    validRows: CoaImportRowResultDto[],
    options: ImportCoaOptionsDto,
    afterCreate?: (qr: QueryRunner, codeToId: Map<string, number>) => Promise<void>,
    actor?: AuditActor,
  ): Promise<{ created: number; updated: number; accountIds: number[] }> {
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // code → id map built as we insert (covers both existing + newly created)
      const codeToId = new Map<string, number>();

      // Seed map with accounts that already exist and are being updated
      for (const row of validRows) {
        if (row.alreadyExists && row.existingAccountId) {
          codeToId.set(row.accountCode.trim().toUpperCase(), row.existingAccountId);
        }
      }

      // Rows whose parent already exists in the DB (not in this sheet) must resolve too
      const pending = [...validRows];
      const accountIds: number[] = [];
      let created = 0;
      let updated = 0;
      let guard = 0;
      const maxPasses = pending.length + 2;

      while (pending.length > 0 && guard < maxPasses) {
        guard++;
        let progress = false;

        for (let i = pending.length - 1; i >= 0; i--) {
          const row = pending[i];
          const codeKey = row.accountCode.trim().toUpperCase();

          // Resolve parent
          let parentId: number | null = null;
          if (row.parentCode) {
            const parentKey = row.parentCode.trim().toUpperCase();
            let resolved = codeToId.get(parentKey);
            if (resolved == null) {
              // Parent may already exist in the COA (not part of this sheet)
              const dbParent = await queryRunner.manager.findOne(ChartOfAccount, {
                where: { code: row.parentCode.trim() },
              });
              if (dbParent) {
                resolved = dbParent.id;
                codeToId.set(parentKey, dbParent.id);
              }
            }
            if (resolved == null) {
              // parent not yet created in this pass — skip for now
              continue;
            }
            parentId = resolved;
          }

          const payload = {
            code: row.accountCode.trim(),
            name: row.accountName.trim(),
            account_type: row.accountType,
            is_group: row.isGroup,
            parent_id: parentId,
            normal_balance: row.normalBalance ?? null,
            currency: COA_CURRENCY, // every account is BIF
            allow_posting: row.allowPosting ?? !row.isGroup,
            description: row.description ?? null,
            is_active: row.isActive !== false,
            is_locked: false,
          };

          if (row.alreadyExists && row.existingAccountId && options.updateExisting) {
            const before = await queryRunner.manager.findOne(ChartOfAccount, {
              where: { id: row.existingAccountId },
            });
            await queryRunner.manager.update(
              ChartOfAccount,
              { id: row.existingAccountId },
              {
                name: payload.name,
                account_type: payload.account_type,
                is_group: payload.is_group,
                parent_id: payload.parent_id,
                normal_balance: payload.normal_balance,
                currency: payload.currency,
                allow_posting: payload.allow_posting,
                description: payload.description,
                is_active: payload.is_active,
              },
            );
            codeToId.set(codeKey, row.existingAccountId);
            accountIds.push(row.existingAccountId);
            updated++;
            await this.audit.record(
              {
                account: { id: row.existingAccountId, code: payload.code, name: payload.name },
                action: 'IMPORT_UPDATE',
                before: (before ?? null) as any,
                after: { ...(before ?? {}), ...payload } as any,
                actor,
                summary: `Updated by import (row ${row.rowNumber})`,
              },
              queryRunner.manager,
            );
          } else {
            const entity = queryRunner.manager.create(ChartOfAccount, payload);
            const saved = await queryRunner.manager.save(ChartOfAccount, entity);
            codeToId.set(codeKey, saved.id);
            accountIds.push(saved.id);
            created++;
            await this.audit.record(
              {
                account: saved,
                action: 'IMPORT_CREATE',
                before: null,
                after: saved as any,
                actor,
                summary: `Created by import (row ${row.rowNumber})`,
              },
              queryRunner.manager,
            );
          }

          pending.splice(i, 1);
          progress = true;
        }

        if (!progress && pending.length > 0) {
          const codes = pending.map((r) => r.accountCode).join(', ');
          throw new Error(
            `Could not resolve parent hierarchy for: ${codes}. Check parent codes.`,
          );
        }
      }

      // Same transaction: accounts and party mappings commit or roll back together
      if (afterCreate) {
        await afterCreate(queryRunner, codeToId);
      }

      await queryRunner.commitTransaction();
      return { created, updated, accountIds };
    } catch (error) {
      await queryRunner.rollbackTransaction();
      throw error;
    } finally {
      await queryRunner.release();
    }
  }
}
