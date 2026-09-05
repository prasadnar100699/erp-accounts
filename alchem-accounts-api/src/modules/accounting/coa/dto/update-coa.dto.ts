// src/modules/accounting/coa/dto/update-coa.dto.ts
import {
  IsOptional,
  IsString,
  IsBoolean,
  IsNumber,
  IsIn,
  ValidateIf,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ACCOUNT_TYPES, NORMAL_BALANCES } from './create-coa.dto';

export class UpdateCoaDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsOptional()
  @MaxLength(255)
  name?: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsOptional()
  description?: string;

  // ── FIX ──────────────────────────────────────────────────────────────────
  // Was Title-case ('Asset' | 'Liability' | ...), inconsistent with the
  // Master COA data's uppercase representation and with CreateCoaDto (which
  // had no restriction at all). Now shares the same canonical list.
  // ─────────────────────────────────────────────────────────────────────────
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @IsOptional()
  @IsIn(ACCOUNT_TYPES)
  account_type?: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @IsOptional()
  @IsIn(NORMAL_BALANCES)
  normal_balance?: string;

  @IsBoolean()
  @IsOptional()
  allow_posting?: boolean;

  @IsBoolean()
  @IsOptional()
  is_group?: boolean;

  @ValidateIf((o) => o.currency !== null)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @IsOptional()
  @MaxLength(10)
  currency?: string | null;

  @ValidateIf((o) => o.parent_id !== null)
  @IsNumber()
  @IsOptional()
  parent_id?: number | null;

  @IsBoolean()
  @IsOptional()
  is_default_control?: boolean;

  @IsBoolean()
  @IsOptional()
  is_active?: boolean;
}