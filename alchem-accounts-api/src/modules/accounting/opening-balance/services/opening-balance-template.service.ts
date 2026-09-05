// src/modules/accounting/opening-balance/services/opening-balance-template.service.ts
import { Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import { CoaRepository } from '../../coa/repositories/coa.repository';

const HEADERS = [
  'Account Code',
  'Account Name',
  'Account Type',
  'Normal Balance',
  'Currency',
  'Opening Debit',
  'Opening Credit',
  'As Of Date (YYYY-MM-DD)',
  'Narration',
  'Reference No',
  'Foreign Amount',
  'Exchange Rate',
];

const COLUMN_WIDTHS = [16, 34, 14, 15, 10, 16, 16, 22, 32, 18, 16, 14];

@Injectable()
export class OpeningBalanceTemplateService {
  constructor(private readonly coaRepo: CoaRepository) {}

  /**
   * Builds the opening-balance import template using the `xlsx` package
   * (already a project dependency — no new install needed) — one row per
   * postable (non-group, active) ledger account, account details
   * pre-filled, amount/date/narration columns left blank to fill in.
   *
   * NOTE: the community edition of `xlsx` does not support cell/sheet
   * protection (locking columns), unlike `exceljs`. The Account Code/Name/
   * Type/Normal Balance/Currency columns are therefore NOT technically
   * locked — communicate via the UI/instructions that only columns F
   * onward (Opening Debit onward) should be edited.
   */
  async generate(): Promise<Buffer> {
    const allAccounts = await this.coaRepo.findAll();
    const postable = allAccounts
      .filter((a) => a.allow_posting && a.is_active && !a.is_group)
      .sort((a, b) => a.code.localeCompare(b.code));

    const rows: (string | number | null)[][] = [HEADERS];

    for (const acc of postable) {
      rows.push([
        acc.code,
        acc.name,
        acc.account_type,
        acc.normal_balance ?? '',
        acc.currency ?? '',
        null, // Opening Debit
        null, // Opening Credit
        '', // As Of Date
        '', // Narration
        '', // Reference No
        null, // Foreign Amount
        null, // Exchange Rate
      ]);
    }

    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet['!cols'] = COLUMN_WIDTHS.map((wch) => ({ wch }));

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Opening Balances');

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    return buffer as Buffer;
  }
}