// src/modules/accounting/opening-balance/dto/import-opening-balance.dto.ts
import {
  IsDateString,
  IsOptional,
  IsNumber,
  IsEnum,
  IsString,
  IsNotEmpty,
  IsBoolean,
  ValidateIf,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';

export enum VoucherNumberMode {
  AUTO = 'AUTO',
  CUSTOM = 'CUSTOM',
}

const toBool = ({ value }: { value: unknown }) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.toLowerCase() === 'true';
  return false;
};

/**
 * Sent alongside the uploaded file on both /validate and /confirm.
 * Arrives as multipart form fields, so numeric/boolean values are transformed
 * from strings the same way GeneralLedgerQueryDto does it.
 */
export class ImportOpeningBalanceOptionsDto {
  // Default posting date applied to any row that didn't specify its own.
  @IsDateString()
  asOfDate: string;

  @IsOptional()
  @IsNumber()
  @Type(() => Number)
  fiscalPeriodId?: number;

  @IsEnum(VoucherNumberMode)
  voucherNumberMode: VoucherNumberMode = VoucherNumberMode.AUTO;

  // Required only when voucherNumberMode === CUSTOM.
  @ValidateIf((o) => o.voucherNumberMode === VoucherNumberMode.CUSTOM)
  @IsString()
  @IsNotEmpty()
  voucherNumber?: string;

  // Batch-level narration fallback, used when a row didn't provide its own.
  @IsOptional()
  @IsString()
  narration?: string;

  // If true, a previously-posted opening balance on an account is reversed
  // and replaced rather than blocking the row with an error.
  @IsOptional()
  @IsBoolean()
  @Transform(toBool)
  overwriteExisting?: boolean = false;
}