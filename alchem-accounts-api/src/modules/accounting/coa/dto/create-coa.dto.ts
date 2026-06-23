// src/modules/accounting/coa/dto/create-coa.dto.ts
import {
  IsString,
  IsNotEmpty,
  IsBoolean,
  IsOptional,
  IsNumber,
} from 'class-validator';

export class CreateCoaDto {
  @IsString()
  @IsNotEmpty()
  code: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  // ── REMOVED @IsIn VALIDATION ──────────────────────────────────────────────
  // Removed strict whitelist constraint to allow any text format/case
  // ──────────────────────────────────────────────────────────────────────────
  @IsString()
  @IsNotEmpty()
  account_type: string;

  @IsString()
  @IsOptional()
  normal_balance?: string;

  @IsBoolean()
  @IsOptional()
  allow_posting?: boolean = false;

  @IsBoolean()
  @IsOptional()
  is_group?: boolean = false;

  @IsString()
  @IsOptional()
  currency?: string;

  @IsNumber()
  @IsOptional()
  parent_id?: number | null;

  @IsBoolean()
  @IsOptional()
  is_default_control?: boolean = false;
}