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
import { COA_CURRENCY } from '../constants/coa.constants';

export const ACCOUNT_TYPES = [
  'ASSET',
  'LIABILITY',
  'EQUITY',
  'INCOME',
  'EXPENSE',
] as const;

export const NORMAL_BALANCES = ['DEBIT', 'CREDIT'] as const;

/** Kept for existing imports. All accounts are BIF. */
export const DEFAULT_COA_CURRENCY = COA_CURRENCY;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const upper = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/**
 * New accounts can only be created UNDER an existing group (one of the 7 fixed
 * primary groups or a sub-group below them), so parent_id is required.
 * account_type is inherited from the parent; it is accepted only so that older
 * clients keep working, and must match the parent's type if sent.
 */
export class CreateCoaDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  code: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  name: string;

  @Transform(trim)
  @IsString()
  @IsOptional()
  description?: string;

  @IsNumber()
  parent_id: number;

  @Transform(upper)
  @IsString()
  @IsOptional()
  @IsIn(ACCOUNT_TYPES)
  account_type?: string;

  @Transform(upper)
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

  /** Optional; only BIF is accepted (enforced in CoaService). */
  @Transform(upper)
  @IsString()
  @IsOptional()
  @MaxLength(10)
  currency?: string;

  @IsBoolean()
  @IsOptional()
  is_default_control?: boolean;
}
