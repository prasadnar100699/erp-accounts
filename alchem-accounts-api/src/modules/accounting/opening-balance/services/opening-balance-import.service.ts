// src/modules/accounting/opening-balance/services/opening-balance-import.service.ts
import { BadRequestException, Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';

import { formatDatabaseDateOnly } from '../../../../common/date/date-only.util';
import { CoaRepository } from '../../coa/repositories/coa.repository';
import { OpeningBalanceRepository } from '../repositories/opening-balance.repository';
import { OpeningBalanceRowInputDto, OpeningBalanceRowResultDto } from '../dto/opening-balance-row.dto';
import { OpeningBalancePreviewDto } from '../dto/opening-balance-preview.dto';
import { ImportOpeningBalanceOptionsDto } from '../dto/import-opening-balance.dto';

// Column positions must match OpeningBalanceTemplateService's HEADERS order
// (0-indexed, since sheet_to_json({ header: 1 }) returns plain arrays).
const COL = {
  CODE: 0,
  DEBIT: 5,
  CREDIT: 6,
  AS_OF_DATE: 7,
  NARRATION: 8,
  REFERENCE_NO: 9,
  FOREIGN_AMOUNT: 10,
  EXCHANGE_RATE: 11,
};

@Injectable()
export class OpeningBalanceImportService {
  constructor(
    private readonly coaRepo: CoaRepository,
    private readonly openingBalanceRepo: OpeningBalanceRepository,
  ) {}

  async parseFile(buffer: Buffer): Promise<OpeningBalanceRowInputDto[]> {
    const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) {
      throw new BadRequestException('The uploaded file has no worksheet.');
    }

    const worksheet = workbook.Sheets[sheetName];

    // header: 1 => rows come back as plain arrays, indexed like the sheet.
    const raw: unknown[][] = XLSX.utils.sheet_to_json(worksheet, {
      header: 1,
      raw: true,
      defval: '',
    });

    const rows: OpeningBalanceRowInputDto[] = [];

    for (let i = 1; i < raw.length; i++) {
      // i = 0 is the header row
      const row = raw[i];
      if (!row || row.length === 0) continue;

      const accountCode = this.cellText(row[COL.CODE]);
      if (!accountCode) continue; // fully blank row — skip silently

      rows.push({
        rowNumber: i + 1, // 1-based, matches the row number as seen in Excel
        accountCode,
        debit: this.cellNumber(row[COL.DEBIT]),
        credit: this.cellNumber(row[COL.CREDIT]),
        asOfDate: this.cellDate(row[COL.AS_OF_DATE]),
        narration: this.cellText(row[COL.NARRATION]) || undefined,
        referenceNumber: this.cellText(row[COL.REFERENCE_NO]) || undefined,
        foreignAmount: this.cellNumber(row[COL.FOREIGN_AMOUNT]),
        exchangeRate: this.cellNumber(row[COL.EXCHANGE_RATE]),
      });
    }

    return rows;
  }

  async validate(
    rows: OpeningBalanceRowInputDto[],
    options: ImportOpeningBalanceOptionsDto,
  ): Promise<OpeningBalancePreviewDto> {
    const results: OpeningBalanceRowResultDto[] = [];
    const seenCodes = new Set<string>();

    for (const row of rows) {
      const errors: string[] = [];
      const account = await this.coaRepo.findByCode(row.accountCode);

      if (!account) {
        errors.push(`Account code "${row.accountCode}" was not found.`);
      } else {
        if (account.is_group) {
          errors.push('This is a group account and cannot carry a balance.');
        }
        if (!account.allow_posting) {
          errors.push('This account does not allow direct posting.');
        }
        if (!account.is_active) {
          errors.push('This account is inactive.');
        }
      }

      if (seenCodes.has(row.accountCode)) {
        errors.push('Duplicate row for this account code in the sheet.');
      }
      seenCodes.add(row.accountCode);

      const hasDebit = row.debit != null && row.debit > 0;
      const hasCredit = row.credit != null && row.credit > 0;

      if (!hasDebit && !hasCredit) {
        errors.push('Enter either a debit or a credit amount.');
      } else if (hasDebit && hasCredit) {
        errors.push('Enter either debit or credit, not both.');
      }

      if (account) {
        const alreadyPosted = await this.openingBalanceRepo.hasExistingOpeningBalance(account.id);
        if (alreadyPosted && !options.overwriteExisting) {
          errors.push(
            'This account already has an opening balance posted. Enable "overwrite" to replace it.',
          );
        }
      }

      const asOfDate = row.asOfDate || options.asOfDate;
      if (!asOfDate || Number.isNaN(Date.parse(asOfDate))) {
        errors.push('Missing or invalid as-of date.');
      }

      results.push({
        ...row,
        accountId: account?.id,
        accountName: account?.name,
        currency: account?.currency ?? null,
        normalBalance: account?.normal_balance ?? null,
        status: errors.length > 0 ? 'ERROR' : 'VALID',
        errors,
      });
    }

    const validRows = results.filter((r) => r.status === 'VALID');
    const totalDebit = this.round(validRows.reduce((sum, r) => sum + (r.debit || 0), 0));
    const totalCredit = this.round(validRows.reduce((sum, r) => sum + (r.credit || 0), 0));
    const difference = this.round(totalDebit - totalCredit);
    const isBalanced = Math.abs(difference) < 0.01;

    return {
      rows: results,
      totalRows: results.length,
      validRows: validRows.length,
      errorRows: results.length - validRows.length,
      totalDebit,
      totalCredit,
      difference,
      isBalanced,
      canProceed: isBalanced && validRows.length === results.length && validRows.length > 0,
    };
  }

  private round(n: number): number {
    return Math.round(n * 100) / 100;
  }

  private cellText(v: unknown): string {
    if (v == null) return '';
    return String(v).trim();
  }

  private cellNumber(v: unknown): number | undefined {
    if (v == null || v === '') return undefined;
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : undefined;
  }

  private cellDate(v: unknown): string | undefined {
    if (v == null || v === '') return undefined;
    if (v instanceof Date) return formatDatabaseDateOnly(v) ?? undefined;
    return String(v).trim();
  }
}