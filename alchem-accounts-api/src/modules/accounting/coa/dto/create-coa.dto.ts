// src/modules/accounting/coa/dto/create-coa.dto.ts
import {
  IsString,
  IsNotEmpty,
  IsBoolean,
  IsOptional,
  IsNumber,
  IsIn,
  MaxLength,
  Min,
  ValidateNested,
  IsDateString,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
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


/** Optional opening balance submitted with a party-linked COA creation. */
export class CreateCoaOpeningBalanceDto {
  @IsBoolean()
  enabled: boolean;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  debit?: number = 0;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @IsOptional()
  credit?: number = 0;

  @IsDateString()
  @IsOptional()
  effective_date?: string;

  @IsNumber()
  @Min(1)
  @IsOptional()
  fiscal_period_id?: number;

  @IsNumber()
  @Min(1)
  @IsOptional()
  offset_account_id?: number;
}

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


  /** Company context is required when creating a party-linked COA ledger. */
  @Transform(trim)
  @IsString()
  @IsOptional()
  @MaxLength(50)
  company_key?: string;

  /** Optional party association. Both fields must be supplied together. */
  @Transform(upper)
  @IsString()
  @IsOptional()
  @IsIn(['CUSTOMER', 'SUPPLIER'])
  party_type?: 'CUSTOMER' | 'SUPPLIER';

  @IsNumber()
  @IsOptional()
  @Min(1)
  party_id?: number;

  @IsBoolean()
  @IsOptional()
  is_default_control?: boolean;

  /** Optional party opening balance; only valid with party_type/party_id. */
  @ValidateNested()
  @Type(() => CreateCoaOpeningBalanceDto)
  @IsOptional()
  opening_balance?: CreateCoaOpeningBalanceDto;
}
