// src/modules/accounting/coa-import/dto/import-coa-options.dto.ts
import { IsOptional, IsBoolean, IsString } from 'class-validator';
import { Transform } from 'class-transformer';

const toBool = ({ value }: { value: unknown }) => {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'string') return value.toLowerCase() === 'true';
  return false;
};

/**
 * Multipart form fields sent with /validate and /confirm.
 */
export class ImportCoaOptionsDto {
  /**
   * If true, rows whose account code already exists are UPDATED
   * (name, type, parent, etc.) instead of being marked as errors.
   */
  @IsOptional()
  @IsBoolean()
  @Transform(toBool)
  updateExisting?: boolean = false;

  /** Fallback currency when the sheet cell is blank. Default INR. */
  @IsOptional()
  @IsString()
  defaultCurrency?: string = 'INR';
}
