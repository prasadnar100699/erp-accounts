// src/modules/accounting/coa-import/services/coa-party-import-session.service.ts
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { randomUUID } from 'crypto';

import { ChartOfAccount } from '../../entities/coa.entity';
import {
  CoaImportBatch,
  CoaImportBatchStatus,
} from '../../entities/coa-import-batch.entity';
import { COA_CURRENCY } from '../../coa/constants/coa.constants';
import { AuditActor } from '../../coa/audit/coa-audit.types';
import { ImportCoaOptionsDto } from '../dto/import-coa-options.dto';
import {
  CreatePartyImportSessionDto,
  PartyImportConfirmResultDto,
  PartyImportRowEditDto,
  PartyImportSessionSummaryDto,
  PartyParentOptionDto,
} from '../dto/party-import-session.dto';
import { CoaImportPreviewDto } from '../dto/coa-import-preview.dto';
import { PARTY_CONFIG, PartyType } from '../config/party-ledger.config';
import {
  CoaPartyImportService,
  PartyImportRow,
} from './coa-party-import.service';
import { CoaPartyOpeningService } from './coa-party-opening.service';
import { CoaPartyTemplateService } from './coa-party-template.service';

const SESSION_TTL_HOURS = 24;

/**
 * Party-import flow:
 * upload → validate → parent select → editable preview → post
 * (ledgers + optional opening journal).
 * Opening Balance Equity is optional — missing offset only skips the journal.
 *
 * Currency rules:
 *  - Party ledgers: row currency → session default currency → company default currency.
 *  - Opening journal header: ALWAYS the company default currency, because journal
 *    amounts are stored in local currency.
 */
@Injectable()
export class CoaPartyImportSessionService {
  private readonly logger = new Logger(CoaPartyImportSessionService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(CoaImportBatch)
    private readonly batchRepo: Repository<CoaImportBatch>,
    @InjectRepository(ChartOfAccount)
    private readonly coaRepo: Repository<ChartOfAccount>,
    private readonly partyImportService: CoaPartyImportService,
    private readonly openingService: CoaPartyOpeningService,
    private readonly templateService: CoaPartyTemplateService,
  ) {}

  /* ───────────── parent picker ───────────── */

  async listParentOptions(type: PartyType): Promise<PartyParentOptionDto[]> {
    const expectedType = PARTY_CONFIG[type].parentAccountType;
    const groups = await this.coaRepo.find({
      where: {
        is_group: true,
        is_active: true,
        account_type: expectedType,
      } as any,
      order: { code: 'ASC' },
    });

    const byId = new Map(groups.map((g) => [g.id, g]));
    const depth = (id: number | null | undefined, guard = 0): number => {
      if (!id || guard > 20) return 0;
      const n = byId.get(id);
      if (!n?.parent_id) return 0;
      return 1 + depth(n.parent_id, guard + 1);
    };

    return groups.map((g) => {
      const level = depth(g.parent_id);
      const parent = g.parent_id ? byId.get(g.parent_id) : null;
      const pathLabel = parent
        ? `${parent.code} › ${g.code} – ${g.name}`
        : `${g.code} – ${g.name}`;
      return {
        id: g.id,
        code: g.code,
        name: g.name,
        accountType: String(g.account_type),
        parentId: g.parent_id ?? null,
        level,
        pathLabel,
      };
    });
  }

  /* ───────────── create session ───────────── */

  async createSession(
    type: PartyType,
    buffer: Buffer,
    dto: CreatePartyImportSessionDto,
    createdBy?: string,
  ): Promise<PartyImportSessionSummaryDto> {
    const parent = await this.openingService.validateParent(
      dto.parentAccountId,
      type,
    );

    // Soft resolve — null if Opening Balance Equity is not configured
    const offset = await this.openingService.resolveOffsetAccount(
      dto.offsetAccountId,
    );

    // Session default currency: explicit value from the UI, else the company
    // profile currency. Stored on the batch so later edits/confirm use the
    // same value the user saw in the preview.
    const sessionCurrency = COA_CURRENCY; // every account is BIF

    const options: ImportCoaOptionsDto = {
      updateExisting: !!dto.updateExisting,
      defaultCurrency: sessionCurrency,
    };

    const { preview, partyRows } = await this.partyImportService.validate(
      type,
      buffer,
      options,
    );

    if (!preview.canProceed) {
      this.logger.warn(
        `Session created with ${preview.errorRows} error row(s); cannot confirm until fixed.`,
      );
    }

    const sessionId = randomUUID();
    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + SESSION_TTL_HOURS);

    const batch = this.batchRepo.create({
      session_id: sessionId,
      type,
      status: preview.canProceed ? 'READY' : 'DRAFT',
      parent_account_id: parent.id,
      offset_account_id: offset?.id ?? null,
      voucher_date: dto.voucherDate,
      fiscal_period_id: dto.fiscalPeriodId,
      update_existing: !!dto.updateExisting,
      default_currency: sessionCurrency,
      company_key: dto.companyKey || null,
      rows_json: JSON.stringify(partyRows),
      created_by: createdBy || null,
      expires_at: expiresAt,
    });

    await this.batchRepo.save(batch);

    return this.toSummary(batch, partyRows, parent, offset);
  }

  /* ───────────── get / patch ───────────── */

  async getSession(
    type: PartyType,
    sessionId: string,
  ): Promise<PartyImportSessionSummaryDto> {
    const batch = await this.loadBatch(type, sessionId);
    const rows = this.readRows(batch);
    const parent = await this.coaRepo.findOne({
      where: { id: batch.parent_account_id },
    });
    const offset = batch.offset_account_id
      ? await this.coaRepo.findOne({ where: { id: batch.offset_account_id } })
      : null;
    return this.toSummary(batch, rows, parent, offset);
  }

  async patchRows(
    type: PartyType,
    sessionId: string,
    edits: PartyImportRowEditDto[],
  ): Promise<PartyImportSessionSummaryDto> {
    const batch = await this.loadBatch(type, sessionId, true);
    if (batch.status === 'COMPLETED') {
      throw new BadRequestException('Session is already completed.');
    }

    const rows = this.readRows(batch);
    const byNum = new Map(rows.map((r) => [r.rowNumber, r]));

    for (const edit of edits) {
      const row = byNum.get(edit.rowNumber);
      if (!row) {
        throw new BadRequestException(
          `Row ${edit.rowNumber} is not part of this session.`,
        );
      }
      if (edit.accountCode !== undefined) row.accountCode = edit.accountCode;
      if (edit.accountName !== undefined) row.accountName = edit.accountName;
      // A cleared currency is stored as empty so validateRows re-applies the default.
      if (edit.currency !== undefined) {
        row.currency = edit.currency.trim().toUpperCase() || undefined;
      }
      if (edit.openingDebit !== undefined) {
        row.openingDebit = Number(edit.openingDebit) || 0;
      }
      if (edit.openingCredit !== undefined) {
        row.openingCredit = Number(edit.openingCredit) || 0;
      }
      if (edit.description !== undefined) row.description = edit.description;
      if (edit.isActive !== undefined) row.isActive = edit.isActive;
      // Party Key is immutable
    }

    const options: ImportCoaOptionsDto = {
      updateExisting: batch.update_existing,
      defaultCurrency: batch.default_currency || undefined,
    };

    const revalidated = await this.partyImportService.validateRows(
      type,
      rows,
      options,
    );

    batch.rows_json = JSON.stringify(revalidated);
    const preview = this.partyImportService.recount({
      rows: revalidated,
      totalRows: revalidated.length,
      validRows: 0,
      errorRows: 0,
      groupCount: 0,
      ledgerCount: 0,
      canProceed: false,
    });
    batch.status = preview.canProceed ? 'READY' : 'DRAFT';
    await this.batchRepo.save(batch);

    const parent = await this.coaRepo.findOne({
      where: { id: batch.parent_account_id },
    });
    const offset = batch.offset_account_id
      ? await this.coaRepo.findOne({ where: { id: batch.offset_account_id } })
      : null;
    return this.toSummary(batch, revalidated, parent, offset);
  }

  /* ───────────── export ───────────── */

  async exportSession(type: PartyType, sessionId: string): Promise<Buffer> {
    const batch = await this.loadBatch(type, sessionId);
    const rows = this.readRows(batch);
    return this.templateService.exportSessionRows(type, rows);
  }

  /* ───────────── confirm (atomic) ───────────── */

  async confirm(
    type: PartyType,
    sessionId: string,
    actor?: AuditActor,
  ): Promise<PartyImportConfirmResultDto> {
    const batch = await this.loadBatch(type, sessionId, true);

    if (batch.status === 'COMPLETED') {
      throw new BadRequestException({
        message: 'Session already completed.',
        journalEntryId: batch.journal_entry_id,
        voucherNumber: batch.voucher_number,
      });
    }

    const rows = this.readRows(batch);

    // Company currency is the journal currency (amounts are stored in local
    // currency). Ledger rows still use row → session default → company default.
    const companyCurrency = COA_CURRENCY;

    const options: ImportCoaOptionsDto = {
      updateExisting: batch.update_existing,
      defaultCurrency: batch.default_currency || companyCurrency,
    };

    const revalidated = await this.partyImportService.validateRows(
      type,
      rows,
      options,
    );
    const preview = this.partyImportService.recount({
      rows: revalidated,
      totalRows: revalidated.length,
      validRows: 0,
      errorRows: 0,
      groupCount: 0,
      ledgerCount: 0,
      canProceed: false,
    });

    if (!preview.canProceed) {
      batch.rows_json = JSON.stringify(revalidated);
      batch.status = 'DRAFT';
      await this.batchRepo.save(batch);
      throw new BadRequestException({
        message:
          'Cannot import: the session has errors. Fix them and try again.',
        preview,
      });
    }

    // Parent must still be valid
    await this.openingService.validateParent(batch.parent_account_id, type);

    // Soft offset: batch value, else try system default, else skip openings
    let offsetId: number | undefined = batch.offset_account_id
      ? Number(batch.offset_account_id)
      : undefined;
    if (!offsetId) {
      const resolved = await this.openingService.resolveOffsetAccount();
      offsetId = resolved?.id;
    }

    const validRows = revalidated.filter((r) => r.status === 'VALID');
    const queryRunner = this.dataSource.createQueryRunner();
    await queryRunner.connect();
    await queryRunner.startTransaction();

    try {
      // 1) Ledgers + party mappings under selected parent
      const ledgerResult = await this.partyImportService.postLedgersUnderParent(
        type,
        validRows,
        batch.parent_account_id,
        options,
        queryRunner,
        { ...actor, source: 'IMPORT', batchId: batch.session_id },
      );

      // 2) Opening lines from non-zero balances
      const openingLines = validRows
        .filter((r) => (r.openingDebit || 0) > 0 || (r.openingCredit || 0) > 0)
        .map((r) => {
          const code = r.accountCode.trim().toUpperCase();
          const accountId = ledgerResult.codeToId.get(code);
          if (!accountId) {
            throw new BadRequestException(
              `Internal error: no account id for code ${code}`,
            );
          }
          return {
            accountId,
            accountCode: code,
            accountName: r.accountName,
            debit: Number(r.openingDebit || 0),
            credit: Number(r.openingCredit || 0),
            partyKey: r.partyKey,
          };
        });

      // 3) Opening journal only when offset exists; otherwise ledgers-only
      const openingResult = await this.openingService.postOpeningJournal(
        {
          batchId: Number(batch.id),
          sessionId: batch.session_id,
          type,
          voucherDate: batch.voucher_date,
          fiscalPeriodId: Number(batch.fiscal_period_id),
          // offset not required
          companyKey: batch.company_key || undefined,
          lines: openingLines,
          // Journal header is always in company (local) currency.
          currency: companyCurrency,
        },
        queryRunner,
      );

      // 4) Persist batch outcome
      batch.status = 'COMPLETED';
      batch.created_count = ledgerResult.created;
      batch.updated_count = ledgerResult.updated;
      batch.opening_line_count = openingResult?.lineCount ?? 0;
      batch.journal_entry_id = openingResult?.journalEntryId ?? null;
      batch.voucher_number = openingResult?.voucherNumber ?? null;
      batch.completed_at = new Date();
      batch.rows_json = JSON.stringify(revalidated);
      await queryRunner.manager.save(CoaImportBatch, batch);

      await queryRunner.commitTransaction();

      this.logger.log(
        `Session ${sessionId} completed: created=${ledgerResult.created} ` +
          `updated=${ledgerResult.updated} openingVoucher=${openingResult?.voucherNumber ?? 'none'}`,
      );

      return {
        success: true,
        sessionId: batch.session_id,
        created: ledgerResult.created,
        updated: ledgerResult.updated,
        total: validRows.length,
        partiesLinked: ledgerResult.created + ledgerResult.updated,
        partiesSkipped: 0,
        journalEntryId: openingResult?.journalEntryId,
        voucherNumber: openingResult?.voucherNumber,
        openingLinesPosted: openingResult?.lineCount ?? 0,
        accountIds: ledgerResult.accountIds,
      };
    } catch (err) {
      await queryRunner.rollbackTransaction();
      this.logger.error(
        `Session ${sessionId} confirm failed: ${(err as Error).message}`,
        (err as Error).stack,
      );
      throw err;
    } finally {
      await queryRunner.release();
    }
  }

  /* ───────────── private helpers ───────────── */

  private async loadBatch(
    type: PartyType,
    sessionId: string,
    _requireWritable = false,
  ): Promise<CoaImportBatch> {
    const batch = await this.batchRepo.findOne({
      where: { session_id: sessionId, type } as any,
    });
    if (!batch) {
      throw new NotFoundException(`Import session ${sessionId} not found.`);
    }
    if (batch.expires_at && batch.expires_at < new Date()) {
      if (batch.status !== 'COMPLETED') {
        batch.status = 'EXPIRED';
        await this.batchRepo.save(batch);
      }
      throw new BadRequestException(
        'Import session has expired. Upload again and create a new session.',
      );
    }
    return batch;
  }

  private readRows(batch: CoaImportBatch): PartyImportRow[] {
    if (!batch.rows_json) return [];
    try {
      return JSON.parse(batch.rows_json) as PartyImportRow[];
    } catch {
      throw new BadRequestException('Corrupt session row data.');
    }
  }

  private toSummary(
    batch: CoaImportBatch,
    rows: PartyImportRow[],
    parent: ChartOfAccount | null | undefined,
    offset: ChartOfAccount | null | undefined,
  ): PartyImportSessionSummaryDto {
    const preview: CoaImportPreviewDto = this.partyImportService.recount({
      rows,
      totalRows: rows.length,
      validRows: 0,
      errorRows: 0,
      groupCount: 0,
      ledgerCount: 0,
      canProceed: false,
    });

    let totalOpeningDebit = 0;
    let totalOpeningCredit = 0;
    let openingLineCount = 0;
    for (const r of rows) {
      const d = Number(r.openingDebit || 0);
      const c = Number(r.openingCredit || 0);
      if (d > 0 || c > 0) {
        openingLineCount++;
        totalOpeningDebit += d;
        totalOpeningCredit += c;
      }
    }

    return {
      sessionId: batch.session_id,
      type: batch.type,
      status: batch.status as CoaImportBatchStatus,
      parentAccountId: Number(batch.parent_account_id),
      parentAccountCode: parent?.code,
      parentAccountName: parent?.name,
      voucherDate: batch.voucher_date,
      fiscalPeriodId: Number(batch.fiscal_period_id),
      offsetAccountId: batch.offset_account_id
        ? Number(batch.offset_account_id)
        : 0,
      offsetAccountCode: offset?.code,
      offsetAccountName: offset?.name,
      updateExisting: !!batch.update_existing,
      defaultCurrency: batch.default_currency || undefined,
      preview,
      totalOpeningDebit: round2(totalOpeningDebit),
      totalOpeningCredit: round2(totalOpeningCredit),
      openingLineCount,
      journalEntryId: batch.journal_entry_id
        ? Number(batch.journal_entry_id)
        : undefined,
      voucherNumber: batch.voucher_number || undefined,
      createdAt: batch.created_at?.toISOString?.() || String(batch.created_at),
      expiresAt: batch.expires_at?.toISOString?.(),
    };
  }
}

function round2(n: number): number {
  return Math.round(Number(n) * 100) / 100;
}
