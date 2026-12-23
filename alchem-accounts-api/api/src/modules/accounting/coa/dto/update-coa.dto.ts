// src/modules/accounting/coa/dto/update-coa.dto.ts
import {
  IsOptional,
  IsString,
  IsBoolean,
  IsNumber,
  IsIn,
  ValidateIf,
  ValidateNested,
  Min,
  MaxLength,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { CreateCoaOpeningBalanceDto, NORMAL_BALANCES } from './create-coa.dto';

export class UpdateCoaOpeningBalanceDto extends CreateCoaOpeningBalanceDto {
  @IsNumber()
  @Min(1)
  @IsOptional()
  history_id?: number;
}

/** account_type is inherited from the destination primary group during transfer. */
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

  /** Move this account/group directly under a fixed primary group. null is rejected. */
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

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @IsOptional()
  @MaxLength(50)
  company_key?: string;

  /** Edited party opening amounts are posted as a balanced journal revision. */
  @ValidateNested()
  @Type(() => UpdateCoaOpeningBalanceDto)
  @IsOptional()
  opening_balance?: UpdateCoaOpeningBalanceDto;
}
