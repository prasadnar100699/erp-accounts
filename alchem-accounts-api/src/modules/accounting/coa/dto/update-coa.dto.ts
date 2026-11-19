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
import { NORMAL_BALANCES } from './create-coa.dto';

/**
 * account_type is intentionally NOT updatable: it is inherited from the parent
 * chain (primary group). Moving an account is only allowed within the same type.
 */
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

  /** Only BIF (or empty => BIF) is accepted; enforced in CoaService. */
  @ValidateIf((o) => o.currency !== null)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @IsOptional()
  @MaxLength(10)
  currency?: string | null;

  /** Re-parenting within the same account type. null is rejected by the service. */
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
