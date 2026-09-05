// src/modules/accounting/coa-import/services/coa-import-template.service.ts
import { Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';

/**
 * Column order MUST match CoaImportService.COL indexes.
 */
export const COA_IMPORT_HEADERS = [
  'Account Code',
  'Account Name',
  'Account Type',
  'Is Group (YES/NO)',
  'Parent Code',
  'Normal Balance',
  'Currency',
  'Allow Posting (YES/NO)',
  'Description',
  'Is Active (YES/NO)',
];

const COLUMN_WIDTHS = [16, 28, 14, 16, 14, 14, 10, 18, 32, 16];

/** Sample rows so the user sees the expected shape. */
const SAMPLE_ROWS: (string | null)[][] = [
  ['1000', 'Assets', 'ASSET', 'YES', '', 'DEBIT', 'INR', 'NO', 'Root assets group', 'YES'],
  ['1100', 'Current Assets', 'ASSET', 'YES', '1000', 'DEBIT', 'INR', 'NO', '', 'YES'],
  ['1110', 'Cash-in-Hand', 'ASSET', 'NO', '1100', 'DEBIT', 'INR', 'YES', '', 'YES'],
  ['1120', 'Bank Accounts', 'ASSET', 'YES', '1100', 'DEBIT', 'INR', 'NO', '', 'YES'],
  ['1121', 'HDFC Current A/c', 'ASSET', 'NO', '1120', 'DEBIT', 'INR', 'YES', '', 'YES'],
  ['2000', 'Liabilities', 'LIABILITY', 'YES', '', 'CREDIT', 'INR', 'NO', 'Root liabilities', 'YES'],
  ['2100', 'Current Liabilities', 'LIABILITY', 'YES', '2000', 'CREDIT', 'INR', 'NO', '', 'YES'],
  ['2110', 'Sundry Creditors', 'LIABILITY', 'NO', '2100', 'CREDIT', 'INR', 'YES', '', 'YES'],
  ['3000', 'Equity', 'EQUITY', 'YES', '', 'CREDIT', 'INR', 'NO', '', 'YES'],
  ['3100', 'Capital Account', 'EQUITY', 'NO', '3000', 'CREDIT', 'INR', 'YES', '', 'YES'],
  ['4000', 'Income', 'INCOME', 'YES', '', 'CREDIT', 'INR', 'NO', '', 'YES'],
  ['4100', 'Sales', 'INCOME', 'NO', '4000', 'CREDIT', 'INR', 'YES', '', 'YES'],
  ['5000', 'Expenses', 'EXPENSE', 'YES', '', 'DEBIT', 'INR', 'NO', '', 'YES'],
  ['5100', 'Office Expenses', 'EXPENSE', 'NO', '5000', 'DEBIT', 'INR', 'YES', '', 'YES'],
];

@Injectable()
export class CoaImportTemplateService {
  /**
   * Builds a blank-ish template with sample hierarchy so the user knows
   * the expected format. Replace sample rows with real data before upload.
   */
  async generate(): Promise<Buffer> {
    const rows: (string | null)[][] = [COA_IMPORT_HEADERS, ...SAMPLE_ROWS];

    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet['!cols'] = COLUMN_WIDTHS.map((wch) => ({ wch }));

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Chart of Accounts');

    // Instructions sheet
    const instr = XLSX.utils.aoa_to_sheet([
      ['Chart of Accounts — Import Instructions'],
      [''],
      ['1. Account Code and Account Name are required.'],
      ['2. Account Type must be one of: ASSET, LIABILITY, EQUITY, INCOME, EXPENSE.'],
      ['3. Is Group: YES for folder/group accounts, NO for postable ledgers.'],
      ['4. Parent Code: leave blank for top-level; otherwise must match another code in this sheet or an existing COA code.'],
      ['5. Parents must appear ABOVE their children in the sheet (or already exist in the database).'],
      ['6. Normal Balance: DEBIT or CREDIT. If blank, defaults from type (Asset/Expense → DEBIT, others → CREDIT).'],
      ['7. Allow Posting: defaults to NO for groups, YES for ledgers.'],
      ['8. Currency defaults to INR when blank.'],
      ['9. Delete the sample rows and paste your real accounts before uploading.'],
      ['10. Codes must be unique within the sheet and (unless "Update existing" is on) must not already exist in COA.'],
    ]);
    instr['!cols'] = [{ wch: 100 }];
    XLSX.utils.book_append_sheet(workbook, instr, 'Instructions');

    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
    return buffer as Buffer;
  }
}
