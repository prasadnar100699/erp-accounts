// src/modules/accounting/coa/dto/update-coa.dto.ts
import { IsOptional, IsString, IsBoolean, IsNumber } from 'class-validator';

export class UpdateCoaDto {
  @IsString()
  @IsOptional()
  name?: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsBoolean()
  @IsOptional()
  is_group?: boolean;

  @IsString()
  @IsOptional()
  currency?: string;

  @IsNumber()
  @IsOptional()
  parent_id?: number | null;
}