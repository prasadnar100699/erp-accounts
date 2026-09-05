// src/modules/accounting/coa-import/dto/coa-import-preview.dto.ts
import { CoaImportRowResultDto } from './coa-import-row.dto';

/**
 * Response of POST /accounting/coa/import/validate.
 * Frontend shows rows (red = errors), summary counts, and enables Import
 * only when canProceed is true.
 */
export class CoaImportPreviewDto {
  rows: CoaImportRowResultDto[];
  totalRows: number;
  validRows: number;
  errorRows: number;
  groupCount: number;
  ledgerCount: number;
  /** True only when every row is VALID and there is at least one row. */
  canProceed: boolean;
}
