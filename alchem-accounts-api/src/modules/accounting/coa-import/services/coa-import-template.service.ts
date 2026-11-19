// src/modules/accounting/coa-import/services/coa-import-template.service.ts
import { Injectable } from '@nestjs/common';
import * as XLSX from 'xlsx';
import {
  COA_CURRENCY,
  PRIMARY_GROUPS,
} from '../../coa/constants/coa.constants';

const HEADERS = [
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
] as const;

const C = COA_CURRENCY;

// Sample rows. Every row hangs under one of the 7 fixed primary groups
// (1000 / 2000 / 3000 / 4000 / 4500 / 5000 / 5500). The primary groups
// themselves are NOT in the sheet — they already exist and cannot be imported.
const SAMPLE_ROWS: (string | number)[][] = [
  ['1100', 'Cash & Bank', 'ASSET', 'YES', '1000', 'DEBIT', C, 'NO', '', 'YES'],
  ['1110', 'Cash-in-Hand', 'ASSET', 'NO', '1100', 'DEBIT', C, 'YES', '', 'YES'],
  ['1120', 'Bank Accounts', 'ASSET', 'YES', '1100', 'DEBIT', C, 'NO', '', 'YES'],
  ['1121', 'Main Bank A/c', 'ASSET', 'NO', '1120', 'DEBIT', C, 'YES', '', 'YES'],
  ['2100', 'Sundry Creditors', 'LIABILITY', 'YES', '2000', 'CREDIT', C, 'NO', '', 'YES'],
  ['2110', 'Trade Creditors', 'LIABILITY', 'NO', '2100', 'CREDIT', C, 'YES', '', 'YES'],
  ['3100', 'Share Capital', 'EQUITY', 'NO', '3000', 'CREDIT', C, 'YES', '', 'YES'],
  ['4100', 'Product Sales', 'INCOME', 'NO', '4000', 'CREDIT', C, 'YES', '', 'YES'],
  ['4600', 'Interest Received', 'INCOME', 'NO', '4500', 'CREDIT', C, 'YES', '', 'YES'],
  ['5100', 'Purchases', 'EXPENSE', 'NO', '5000', 'DEBIT', C, 'YES', '', 'YES'],
  ['5600', 'Office Expenses', 'EXPENSE', 'NO', '5500', 'DEBIT', C, 'YES', '', 'YES'],
];

@Injectable()
export class CoaImportTemplateService {
  async generate(): Promise<Buffer> {
    const rows: (string | number)[][] = [[...HEADERS], ...SAMPLE_ROWS];
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = [16, 28, 14, 16, 14, 14, 10, 18, 32, 16].map((wch) => ({
      wch,
    }));

    const primaryList = PRIMARY_GROUPS.map(
      (g) => `${g.code} ${g.name} (${g.account_type})`,
    );

    const instr = XLSX.utils.aoa_to_sheet([
      ['Chart of Accounts — Import Instructions'],
      [''],
      ['1. Account Code and Account Name are required.'],
      ['2. Parent Code is REQUIRED. Top-level groups are fixed — every account must sit under one of these primary groups (or a sub-group below them):'],
      ...primaryList.map((l) => [`      • ${l}`]),
      ['3. Account Type must be one of ASSET, LIABILITY, EQUITY, INCOME, EXPENSE and must match the parent\'s type.'],
      ['4. Is Group: YES for sub-groups (folders), NO for postable ledgers.'],
      ['5. Parents must appear ABOVE their children in the sheet (or already exist in the database). A parent must be a group.'],
      ['6. Normal Balance: DEBIT or CREDIT. If blank, defaults from type (Asset/Expense → DEBIT, others → CREDIT).'],
      ['7. Allow Posting: defaults to NO for groups, YES for ledgers.'],
      [`8. Currency is ${C} for every account. Leave it blank or enter ${C}; any other currency is rejected.`],
      ['9. Delete the sample rows and paste your real accounts before uploading.'],
      ['10. Codes must be unique within the sheet and (unless "Update existing" is on) must not already exist in COA.'],
    ]);
    instr['!cols'] = [{ wch: 120 }];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Chart of Accounts');
    XLSX.utils.book_append_sheet(wb, instr, 'Instructions');
    return XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
  }
}
