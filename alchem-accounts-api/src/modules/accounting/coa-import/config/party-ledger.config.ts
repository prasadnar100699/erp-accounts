// src/modules/accounting/coa-import/config/party-ledger.config.ts
export type PartyType = 'SUPPLIER' | 'CLIENT';

/**
 * Mirrors what the AP / AR modules auto-create.
 * Column layout for party templates is intentionally minimal;
 * fixed COA fields (type / group / parent / normal balance / allow posting)
 * are applied in CoaPartyImportService, not read from the sheet.
 */
export const PARTY_CONFIG = {
  SUPPLIER: {
    label: 'Supplier',
    codePrefix: '2100',
    namePrefix: 'Creditors - ',
    accountType: 'LIABILITY',
    normalBalance: 'CREDIT',
    description: 'Auto-created payable ledger',
    parentName: 'Accounts Payable (Creditors)',
    parentFallbackCode: '2100',
    fileName: 'coa-suppliers-import-template.xlsx',
  },
  CLIENT: {
    label: 'Client',
    codePrefix: '1100',
    namePrefix: 'Debtors - ',
    accountType: 'ASSET',
    normalBalance: 'DEBIT',
    description: 'Auto-created customer receivable ledger',
    parentName: 'Sundry Debtors',
    parentFallbackCode: '1200',
    fileName: 'coa-clients-import-template.xlsx',
  },
} as const;

export const buildPartyLedgerCode = (type: PartyType, key: number): string =>
  `${PARTY_CONFIG[type].codePrefix}-${String(key).padStart(4, '0')}`;

/** Minimal party-template headers (0-based indexes used by the parser). */
export const PARTY_TEMPLATE_HEADERS = [
  'Account Code',       // 0
  'Account Name',       // 1
  'Currency',           // 2
  'Opening Debit',      // 3
  'Opening Credit',     // 4
  'Description',        // 5
  'Is Active (YES/NO)', // 6
  'Party Key',          // 7
] as const;

export const PARTY_COL = {
  CODE: 0,
  NAME: 1,
  CURRENCY: 2,
  OPENING_DEBIT: 3,
  OPENING_CREDIT: 4,
  DESCRIPTION: 5,
  IS_ACTIVE: 6,
  PARTY_KEY: 7,
} as const;