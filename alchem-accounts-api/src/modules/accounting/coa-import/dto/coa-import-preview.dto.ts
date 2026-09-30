// src/modules/accounting/coa-import/dto/coa-import-preview.dto.ts
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export type ImportRowStatus = 'VALID' | 'ERROR' | 'WARNING';

export class CoaImportRowDto {
  @ApiProperty()
  rowNumber: number;

  @ApiProperty()
  accountCode: string;

  @ApiProperty()
  accountName: string;

  @ApiPropertyOptional()
  accountType?: string;

  @ApiProperty()
  isGroup: boolean;

  @ApiPropertyOptional()
  parentCode?: string;

  @ApiPropertyOptional()
  normalBalance?: string;

  @ApiPropertyOptional()
  currency?: string;

  @ApiProperty()
  allowPosting: boolean;

  @ApiPropertyOptional()
  description?: string;

  @ApiProperty()
  isActive: boolean;

  @ApiProperty({ enum: ['VALID', 'ERROR', 'WARNING'] })
  status: ImportRowStatus;

  @ApiProperty({ type: [String] })
  errors: string[];

  @ApiPropertyOptional()
  alreadyExists?: boolean;

  @ApiPropertyOptional()
  existingAccountId?: number;

  /** Party-only fields */
  @ApiPropertyOptional()
  partyKey?: number;

  @ApiPropertyOptional()
  openingDebit?: number;

  @ApiPropertyOptional()
  openingCredit?: number;
}

export class CoaImportPreviewDto {
  @ApiProperty({ type: [CoaImportRowDto] })
  rows: CoaImportRowDto[];

  @ApiProperty()
  totalRows: number;

  @ApiProperty()
  validRows: number;

  @ApiProperty()
  errorRows: number;

  @ApiProperty()
  groupCount: number;

  @ApiProperty()
  ledgerCount: number;

  @ApiProperty({
    description: 'True only when every row is VALID and totalRows > 0',
  })
  canProceed: boolean;
}
