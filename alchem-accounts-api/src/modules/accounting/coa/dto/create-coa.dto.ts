// src/modules/accounting/coa/dto/create-coa.dto.ts
import {
  IsString,
  IsNotEmpty,
  IsBoolean,
  IsOptional,
  IsNumber,
  IsIn,
  MaxLength,
} from 'class-validator';
import { Transform } from 'class-transformer';

// ── CANONICAL ENUMS ─────────────────────────────────────────────────────────
// NOTE: chosen to match the casing described in the current Master COA data
// (ASSET / LIABILITY / EQUITY / INCOME / EXPENSE, DEBIT / CREDIT).
// This was previously inconsistent between CreateCoaDto (unrestricted string)
// and UpdateCoaDto (Title-case enum, which would have rejected real rows).
// CONFIRM against production data before deploying — see report.
// ─────────────────────────────────────────────────────────────────────────────
export const ACCOUNT_TYPES = [
  'ASSET',
  'LIABILITY',
  'EQUITY',
  'INCOME',
  'EXPENSE',
] as const;

export const NORMAL_BALANCES = ['DEBIT', 'CREDIT'] as const;

export class CreateCoaDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsOptional()
  description?: string;

  // ── FIX ──────────────────────────────────────────────────────────────────
  // Restored validation (was removed to "allow any text format/case"), but
  // aligned to the same canonical enum UpdateCoaDto uses, instead of the old
  // Title-case list. CREATE and UPDATE must never diverge on this.
  // ─────────────────────────────────────────────────────────────────────────
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @IsNotEmpty()
  @IsIn(ACCOUNT_TYPES)
  account_type: string;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @IsString()
  @IsOptional()
  @IsIn(NORMAL_BALANCES)
  normal_balance?: string;

  @IsBoolean()
  @IsOptional()
  allow_posting?: boolean = false;

  @IsBoolean()
  @IsOptional()
  is_group?: boolean = false;

  // Currency is intentionally left free-form here (not restricted to INR) —
  // business rule (group → currency must be NULL) is enforced in CoaService,
  // not at the DTO layer, per the stabilization brief.
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @IsOptional()
  @MaxLength(10)
  currency?: string;

  @IsNumber()
  @IsOptional()
  parent_id?: number | null;

  @IsBoolean()
  @IsOptional()
  is_default_control?: boolean = false;
}