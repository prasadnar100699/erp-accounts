// src/modules/accounting/coa-import/dto/import-coa-options.dto.ts
import { IsBoolean, IsOptional, IsString, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

function toBool(value: unknown): boolean {
  if (typeof value === 'boolean') return value;
  if (value == null || value === '') return false;
  const s = String(value).trim().toLowerCase();
  return s === 'true' || s === '1' || s === 'yes' || s === 'y';
}

/**
 * Shared flags for party / COA import validate + confirm.
 * Opening balances are controlled by the session flow, not these flags alone.
 */
export class ImportCoaOptionsDto {
  @ApiPropertyOptional({
    description: 'Update existing COA / mapping when Party Key already linked',
    default: false,
  })
  @IsOptional()
  @Transform(({ value }) => toBool(value))
  @IsBoolean()
  updateExisting?: boolean = false;

  @ApiPropertyOptional({
    description: 'Default currency when row currency is blank',
    example: 'INR',
  })
  @IsOptional()
  @IsString()
  @MaxLength(10)
  defaultCurrency?: string;

  @ApiPropertyOptional({
    description:
      'When true on legacy confirm, post opening balances (prefer session flow)',
    default: false,
  })
  @IsOptional()
  @Transform(({ value }) => toBool(value))
  @IsBoolean()
  postOpeningBalances?: boolean = false;
}
