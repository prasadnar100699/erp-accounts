// src/modules/accounting/coa-import/dto/party-import-session.dto.ts
import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CoaImportRowDto, CoaImportPreviewDto } from './coa-import-preview.dto';

function toBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (value == null || value === '') return false;
  const s = String(value).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' || s === 'y';
}

/** Create a server-side import session after file upload + parent selection. */
export class CreatePartyImportSessionDto {
  @ApiProperty({ description: 'COA group/sub-group id under which ledgers are created' })
  @IsInt()
  @Min(1)
  parentAccountId: number;

  @ApiProperty({ description: 'Voucher date for the single opening journal (YYYY-MM-DD)' })
  @IsDateString()
  voucherDate: string;

  @ApiProperty({ description: 'Fiscal period for the opening journal' })
  @IsInt()
  @Min(1)
  fiscalPeriodId: number;

  @ApiPropertyOptional({ description: 'Offset equity account; resolved from system default if omitted' })
  @IsOptional()
  @IsInt()
  @Min(1)
  offsetAccountId?: number;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => toBool(value))
  @IsBoolean()
  updateExisting?: boolean = false;

  @ApiPropertyOptional({ example: 'INR' })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  defaultCurrency?: string;

  @ApiPropertyOptional({ description: 'Company key for multi-tenant scoping' })
  @IsOptional()
  @IsString()
  companyKey?: string;
}

/** Single editable row in the preview grid. */
export class PartyImportRowEditDto {
  @ApiProperty()
  @IsInt()
  @Min(1)
  rowNumber: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(64)
  accountCode?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(255)
  accountName?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(10)
  currency?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  openingDebit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsNumber()
  @Min(0)
  openingCredit?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(500)
  description?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @Transform(({ value }) => toBool(value))
  @IsBoolean()
  isActive?: boolean;
}

/** Bulk apply UI edits to a session. */
export class PatchPartyImportSessionRowsDto {
  @ApiProperty({ type: [PartyImportRowEditDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PartyImportRowEditDto)
  rows: PartyImportRowEditDto[];
}

export class PartyImportSessionSummaryDto {
  @ApiProperty()
  sessionId: string;

  @ApiProperty({ enum: ['SUPPLIER', 'CLIENT'] })
  type: string;

  @ApiProperty({ enum: ['DRAFT', 'READY', 'COMPLETED', 'CANCELLED', 'EXPIRED'] })
  status: string;

  @ApiProperty()
  parentAccountId: number;

  @ApiPropertyOptional()
  parentAccountCode?: string;

  @ApiPropertyOptional()
  parentAccountName?: string;

  @ApiProperty()
  voucherDate: string;

  @ApiProperty()
  fiscalPeriodId: number;

  @ApiProperty()
  offsetAccountId: number;

  @ApiPropertyOptional()
  offsetAccountCode?: string;

  @ApiPropertyOptional()
  offsetAccountName?: string;

  @ApiProperty()
  updateExisting: boolean;

  @ApiPropertyOptional()
  defaultCurrency?: string;

  @ApiProperty({ type: CoaImportPreviewDto })
  preview: CoaImportPreviewDto;

  /** Opening balance totals for the UI summary bar. */
  @ApiProperty()
  totalOpeningDebit: number;

  @ApiProperty()
  totalOpeningCredit: number;

  @ApiProperty()
  openingLineCount: number;

  @ApiPropertyOptional()
  journalEntryId?: number;

  @ApiPropertyOptional()
  voucherNumber?: string;

  @ApiProperty()
  createdAt: string;

  @ApiPropertyOptional()
  expiresAt?: string;
}

export class PartyImportConfirmResultDto {
  @ApiProperty()
  success: boolean;

  @ApiProperty()
  sessionId: string;

  @ApiProperty()
  created: number;

  @ApiProperty()
  updated: number;

  @ApiProperty()
  total: number;

  @ApiProperty()
  partiesLinked: number;

  @ApiProperty()
  partiesSkipped: number;

  @ApiPropertyOptional()
  journalEntryId?: number;

  @ApiPropertyOptional()
  voucherNumber?: string;

  @ApiProperty()
  openingLinesPosted: number;

  @ApiProperty({ type: [Number] })
  accountIds: number[];
}

export class PartyParentOptionDto {
  @ApiProperty()
  id: number;

  @ApiProperty()
  code: string;

  @ApiProperty()
  name: string;

  @ApiProperty()
  accountType: string;

  @ApiPropertyOptional()
  parentId?: number | null;

  @ApiProperty()
  level: number;

  @ApiProperty()
  pathLabel: string;
}
