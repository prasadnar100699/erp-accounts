// src/modules/accounting/opening-balance/dto/opening-balance-preview.dto.ts
import { OpeningBalanceRowResultDto } from './opening-balance-row.dto';

/**
 * Response of POST /accounting/opening-balance/validate.
 * The frontend renders `rows` as a table (red rows = errors), the totals as
 * a summary strip, and only enables "Post" when `canProceed` is true.
 */
export class OpeningBalancePreviewDto {
  rows: OpeningBalanceRowResultDto[];

  totalRows: number;
  validRows: number;
  errorRows: number;

  totalDebit: number;
  totalCredit: number;
  /** totalDebit - totalCredit, rounded to 2 decimals. Should be ~0. */
  difference: number;
  isBalanced: boolean;

  /** True only when there are no error rows, at least one valid row, and debit == credit. */
  canProceed: boolean;
}