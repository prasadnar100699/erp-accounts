// src/modules/accounting/opening-balance/dto/opening-balance-row.dto.ts

/**
 * One row as parsed straight out of the uploaded Excel sheet, before any
 * validation against the Chart of Accounts has happened.
 */
export class OpeningBalanceRowInputDto {
  /** 1-based row number in the sheet (row 1 is the header), used for error messages. */
  rowNumber: number;

  accountCode: string;

  debit?: number;
  credit?: number;

  /** ISO date string (YYYY-MM-DD). Falls back to the batch-level as-of date if omitted. */
  asOfDate?: string;

  narration?: string;

  /** Optional free-text reference back to the old system (e.g. a Tally ledger/voucher no). */
  referenceNumber?: string;

  /** Only meaningful when the account carries a non-INR currency. */
  foreignAmount?: number;
  exchangeRate?: number;
}

export type OpeningBalanceRowStatus = 'VALID' | 'ERROR';

/**
 * Same row, annotated with the account lookup and validation outcome.
 * This is what the preview screen renders — one line per sheet row.
 */
export class OpeningBalanceRowResultDto extends OpeningBalanceRowInputDto {
  accountId?: number;
  accountName?: string;
  currency?: string | null;
  normalBalance?: string | null;

  status: OpeningBalanceRowStatus;
  errors: string[];
}