// src/modules/accounting/coa-import/config/party-ledger.config.ts
/**
 * Party ledger import configuration.
 * Opening balances are posted under a dedicated event and never touch
 * AP invoice state, AR invoice state, or sync queues.
 */

export type PartyType = 'SUPPLIER' | 'CLIENT';

export interface PartyLedgerConfig {
  label: string;
  namePrefix: string;
  description: string;
  /** Preferred COA parent group name (is_group = true). */
  parentName: string;
  /** Fallback parent code if name lookup fails. */
  parentFallbackCode: string;
  accountType: 'LIABILITY' | 'ASSET';
  normalBalance: 'CREDIT' | 'DEBIT';
  /** Account type filter for parent picker UI. */
  parentAccountType: 'LIABILITY' | 'ASSET';
  /** Download filename for the Excel template. */
  fileName: string;
}

export const PARTY_CONFIG: Record<PartyType, PartyLedgerConfig> = {
  SUPPLIER: {
    label: 'Supplier',
    namePrefix: 'Creditors - ',
    description: 'Auto-imported supplier payable ledger',
    parentName: 'Accounts Payable (Creditors)',
    parentFallbackCode: '2100',
    accountType: 'LIABILITY',
    normalBalance: 'CREDIT',
    parentAccountType: 'LIABILITY',
    fileName: 'supplier-ledgers-import-template.xlsx',
  },
  CLIENT: {
    label: 'Client',
    namePrefix: 'Debtors - ',
    description: 'Auto-imported customer receivable ledger',
    parentName: 'Accounts Receivable (Debtors)',
    parentFallbackCode: '1100',
    accountType: 'ASSET',
    normalBalance: 'DEBIT',
    parentAccountType: 'ASSET',
    fileName: 'client-ledgers-import-template.xlsx',
  },
};

/** Excel headers for party template (order matters). */
export const PARTY_TEMPLATE_HEADERS = [
  'Account Code',
  'Account Name',
  'Currency',
  'Opening Debit',
  'Opening Credit',
  'Description',
  'Is Active (YES/NO)',
  'Party Key',
] as const;

/**
 * System event code for opening-balance journals created by party import.
 * Must NOT reuse PURCHASE_INVOICE / SALES_INVOICE / SUPPLIER_PAYMENT / CUSTOMER_PAYMENT.
 */
export const PARTY_OPENING_EVENT_CODE = 'PARTY_OPENING_BALANCE';

/** Journal reference_type stored on journal_entries for this import. */
export const PARTY_OPENING_REFERENCE_TYPE = 'PARTY_OPENING_IMPORT';

/** Preferred name for the offset control account (Equity). */
export const OPENING_BALANCE_EQUITY_NAME = 'Opening Balance Equity';

/** Fallback code for Opening Balance Equity if name lookup fails. */
export const OPENING_BALANCE_EQUITY_CODE = '3900';

/**
 * Build a deterministic ledger code when the user leaves Account Code blank
 * and the service is allowed to auto-generate (optional path).
 */
export function buildPartyLedgerCode(
  type: PartyType,
  partyKey: number,
  parentCode?: string,
): string {
  const prefix = (parentCode || PARTY_CONFIG[type].parentFallbackCode).replace(
    /[^0-9A-Za-z-]/g,
    '',
  );
  const normalizedKey = String(partyKey).padStart(4, '0');
  return `${prefix}-${normalizedKey}`;
}