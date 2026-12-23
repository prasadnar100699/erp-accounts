// src/modules/accounting/coa-import/dto/coa-import-row.dto.ts

/**
 * One row as parsed from the uploaded Excel sheet, before validation.
 */
export class CoaImportRowInputDto {
  /** 1-based Excel row number (row 1 = header). */
  rowNumber: number;
  accountCode: string;
  accountName: string;
  accountType: string;
  isGroup: boolean;
  parentCode?: string;
  normalBalance?: string;
  currency?: string;
  allowPosting?: boolean;
  description?: string;
  isActive?: boolean;
}

export type CoaRowStatus = 'VALID' | 'ERROR' | 'WARNING';

/**
 * Same row after COA lookup + validation. Rendered in the preview table.
 */
export class CoaImportRowResultDto extends CoaImportRowInputDto {
  status: CoaRowStatus;
  errors: string[];
  /** Resolved parent account id (from DB or from an earlier VALID row in this sheet). */
  parentId?: number | null;
  /** True when this code already exists in the database. */
  alreadyExists?: boolean;
  existingAccountId?: number;
  /** Always set after validation (overrides optional input). */
  declare allowPosting: boolean;
}