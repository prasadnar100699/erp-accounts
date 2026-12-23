// src/modules/accounting/coa-import/services/coa-import.service.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { CoaRepository } from '../../coa/repositories/coa.repository';
import { COA_CURRENCY, PRIMARY_GROUP_NAMES } from '../../coa/constants/coa.constants';
import {
  CoaImportRowInputDto,
  CoaImportRowResultDto,
} from '../dto/coa-import-row.dto';
import { CoaImportPreviewDto } from '../dto/coa-import-preview.dto';
import { ImportCoaOptionsDto } from '../dto/import-coa-options.dto';

/** 0-based column indexes — must match CoaImportTemplateService headers. */
const COL = {
  CODE: 0,
  NAME: 1,
  TYPE: 2,
  IS_GROUP: 3,
  PARENT_CODE: 4,
  NORMAL_BALANCE: 5,
  CURRENCY: 6,
  ALLOW_POSTING: 7,
  DESCRIPTION: 8,
  IS_ACTIVE: 9,
};

const VALID_TYPES = new Set(['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE']);
const VALID_NORMAL = new Set(['DEBIT', 'CREDIT']);

@Injectable()
export class CoaImportService {
  constructor(
    private readonly coaRepo: CoaRepository,
  ) {}

  async parseFile(buffer: Buffer): Promise<CoaImportRowInputDto[]> {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const sheetName =
      workbook.SheetNames.find((n) => n.toLowerCase() !== 'instructions') ??
      workbook.SheetNames[0];

    if (!sheetName) {
      throw new BadRequestException('The uploaded file has no worksheet.');
    }

    const worksheet = workbook.Sheets[sheetName];
    const raw: unknown[][] = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      raw: true,
      defval: '',
    });

    const rows: CoaImportRowInputDto[] = [];

    for (let i = 1; i < raw.length; i++) {
      const row = raw[i];
      if (!row || row.length === 0) continue;

      const accountCode = this.cellText(row[COL.CODE]);
      if (!accountCode) continue; // blank row

      const isGroup = this.cellBool(row[COL.IS_GROUP], false);
      const allowPostingExplicit = this.cellBoolOrUndef(row[COL.ALLOW_POSTING]);
      const isActive = this.cellBool(row[COL.IS_ACTIVE], true);

      rows.push({
        rowNumber: i + 1,
        accountCode,
        accountName: this.cellText(row[COL.NAME]),
        accountType: this.cellText(row[COL.TYPE]).toUpperCase(),
        isGroup,
        parentCode: this.cellText(row[COL.PARENT_CODE]) || undefined,
        normalBalance:
          this.cellText(row[COL.NORMAL_BALANCE]).toUpperCase() || undefined,
        currency: this.cellText(row[COL.CURRENCY]).toUpperCase() || undefined,
        allowPosting:
          allowPostingExplicit !== undefined
            ? allowPostingExplicit
            : !isGroup, // groups cannot post by default; ledgers can
        description: this.cellText(row[COL.DESCRIPTION]) || undefined,
        isActive,
      });
    }

    return rows;
  }

  /**
   * Validate only — no DB writes.
   * Returns a preview; controller confirm path calls CoaImportRepository.postBatch.
   *
   * Currency resolution per row:
   *   row currency  →  options.defaultCurrency  →  company profile default currency
   */
  async validate(
    rows: CoaImportRowInputDto[],
    options: ImportCoaOptionsDto,
  ): Promise<CoaImportPreviewDto> {
    // Every account is BIF; the sheet's Currency column may only be blank or BIF.
    void options;

    const results: CoaImportRowResultDto[] = [];
    const seenCodes = new Set<string>();
    /** code → provisional result (for parent resolution within the sheet) */
    const sheetByCode = new Map<string, CoaImportRowResultDto>();

    for (const row of rows) {
      const errors: string[] = [];
      const codeKey = row.accountCode.trim().toUpperCase();

      // ── Required fields ──────────────────────────────────────────────
      if (!row.accountCode?.trim()) {
        errors.push('Account Code is required.');
      }
      if (!row.accountName?.trim()) {
        errors.push('Account Name is required.');
      }
      if (!row.accountType) {
        errors.push('Account Type is required.');
      } else if (!VALID_TYPES.has(row.accountType)) {
        errors.push(
          `Invalid Account Type "${row.accountType}". Use ASSET, LIABILITY, EQUITY, INCOME, or EXPENSE.`,
        );
      }

      // ── Duplicate in sheet ───────────────────────────────────────────
      if (seenCodes.has(codeKey)) {
        errors.push('Duplicate Account Code in this sheet.');
      }
      seenCodes.add(codeKey);

      // ── Already in DB ────────────────────────────────────────────────
      let alreadyExists = false;
      let existingAccountId: number | undefined;
      const existing = await this.coaRepo.findByCode(row.accountCode);
      if (existing) {
        alreadyExists = true;
        existingAccountId = existing.id;
        if (!options.updateExisting) {
          errors.push(
            `Account code "${row.accountCode}" already exists. Enable "Update existing" to overwrite, or use a new code.`,
          );
        }
      }

      // ── Currency: BIF only ───────────────────────────────────────────
      if (row.currency && row.currency !== COA_CURRENCY) {
        errors.push(`Currency must be ${COA_CURRENCY} (got "${row.currency}").`);
      }

      // ── Top level is fixed to the 7 primary groups ───────────────────
      if (!row.parentCode) {
        errors.push(
          `Parent Code is required. Top-level groups are fixed — put this account under one of: ${PRIMARY_GROUP_NAMES.join(', ')}.`,
        );
      }

      // ── Normal balance ───────────────────────────────────────────────
      let normalBalance = row.normalBalance;
      if (normalBalance && !VALID_NORMAL.has(normalBalance)) {
        errors.push('Normal Balance must be DEBIT or CREDIT.');
      }
      if (
        !normalBalance &&
        row.accountType &&
        VALID_TYPES.has(row.accountType)
      ) {
        normalBalance =
          row.accountType === 'ASSET' || row.accountType === 'EXPENSE'
            ? 'DEBIT'
            : 'CREDIT';
      }

      // ── Parent resolution ────────────────────────────────────────────
      let parentId: number | null | undefined;
      if (row.parentCode) {
        const parentKey = row.parentCode.trim().toUpperCase();

        if (parentKey === codeKey) {
          errors.push('Account cannot be its own parent.');
        } else {
          // Prefer earlier VALID row in this sheet
          const sheetParent = sheetByCode.get(parentKey);
          if (sheetParent && sheetParent.status === 'VALID') {
            // parent will be created/updated in this batch — parentId resolved at confirm time
            parentId = sheetParent.existingAccountId ?? undefined;
            if (!sheetParent.isGroup) {
              errors.push(
                `Parent "${row.parentCode}" is a ledger, not a group. Only group accounts can be parents.`,
              );
            } else if (sheetParent.accountType !== row.accountType) {
              errors.push(
                `Account Type must match its parent "${row.parentCode}" (${sheetParent.accountType}).`,
              );
            }
          } else if (sheetParent && sheetParent.status === 'ERROR') {
            errors.push(
              `Parent code "${row.parentCode}" is on an invalid row in this sheet.`,
            );
          } else {
            // Look up in DB
            const dbParent = await this.coaRepo.findByCode(row.parentCode);
            if (dbParent) {
              parentId = dbParent.id;
              if (!dbParent.is_group) {
                errors.push(
                  `Parent "${row.parentCode}" is a ledger, not a group. Only group accounts can be parents.`,
                );
              } else if (dbParent.account_type !== row.accountType) {
                errors.push(
                  `Account Type must match its parent "${row.parentCode}" (${dbParent.account_type}).`,
                );
              }
            } else {
              // Parent might appear later in the sheet — flag for now
              const appearsLater = rows.some(
                (r) =>
                  r.accountCode.trim().toUpperCase() === parentKey &&
                  r.rowNumber > row.rowNumber,
              );
              if (appearsLater) {
                errors.push(
                  `Parent code "${row.parentCode}" appears later in the sheet. Move the parent row above this one.`,
                );
              } else {
                errors.push(
                  `Parent code "${row.parentCode}" was not found in the sheet or in the Chart of Accounts.`,
                );
              }
            }
          }
        }
      } else {
        parentId = null;
      }

      // ── Group / posting consistency (soft — still VALID) ─────────────
      // if (row.isGroup && row.allowPosting) { /* optional WARNING later */ }

      const result: CoaImportRowResultDto = {
        ...row,
        normalBalance,
        currency: COA_CURRENCY,
        // always set so preview DTO (required boolean) is satisfied
        allowPosting:
          row.allowPosting !== undefined ? row.allowPosting : !row.isGroup,
        isActive: row.isActive !== false,
        status: errors.length > 0 ? 'ERROR' : 'VALID',
        errors,
        parentId: parentId ?? null,
        alreadyExists,
        existingAccountId,
      };

      results.push(result);
      sheetByCode.set(codeKey, result);
    }

    const validRows = results.filter((r) => r.status === 'VALID');
    const groupCount = validRows.filter((r) => r.isGroup).length;
    const ledgerCount = validRows.filter((r) => !r.isGroup).length;

    // CoaImportPreviewDto.rows expects CoaImportRowDto[]; result shape is compatible
    // once allowPosting is always boolean and status is VALID|ERROR (no WARNING yet).
    return {
      rows: results as unknown as CoaImportPreviewDto['rows'],
      totalRows: results.length,
      validRows: validRows.length,
      errorRows: results.length - validRows.length,
      groupCount,
      ledgerCount,
      canProceed: validRows.length === results.length && validRows.length > 0,
    };
  }

  private cellText(v: unknown): string {
    if (v == null) return '';
    return String(v).trim();
  }

  private cellBool(v: unknown, defaultVal: boolean): boolean {
    if (v == null || v === '') return defaultVal;
    if (typeof v === 'boolean') return v;
    const s = String(v).trim().toUpperCase();
    if (['YES', 'Y', 'TRUE', '1'].includes(s)) return true;
    if (['NO', 'N', 'FALSE', '0'].includes(s)) return false;
    return defaultVal;
  }

  private cellBoolOrUndef(v: unknown): boolean | undefined {
    if (v == null || v === '') return undefined;
    if (typeof v === 'boolean') return v;
    const s = String(v).trim().toUpperCase();
    if (['YES', 'Y', 'TRUE', '1'].includes(s)) return true;
    if (['NO', 'N', 'FALSE', '0'].includes(s)) return false;
    return undefined;
  }
}
