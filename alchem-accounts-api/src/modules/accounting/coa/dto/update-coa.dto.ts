// src/modules/accounting/coa/dto/update-coa.dto.ts
import {
  IsOptional,
  IsString,
  IsBoolean,
  IsNumber,
  IsIn,
  ValidateIf,
} from 'class-validator';

export class UpdateCoaDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  @IsIn([
    'Asset',
    'Liability',
    'Equity',
    'Income',
    'Expense',
  ])
  account_type?: string;

  @IsString()
  @IsOptional()
  @IsIn(['Debit', 'Credit'])
  normal_balance?: string;

  @IsBoolean()
  @IsOptional()
  allow_posting?: boolean;

  @IsBoolean()
  @IsOptional()
  is_group?: boolean;

  @ValidateIf((o) => o.currency !== null)
  @IsString()
  @IsOptional()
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