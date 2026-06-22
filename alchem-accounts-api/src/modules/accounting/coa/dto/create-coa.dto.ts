// src/modules/accounting/coa/dto/create-coa.dto.ts
import { IsString, IsNotEmpty, IsBoolean, IsOptional, IsNumber } from 'class-validator';

export class CreateCoaDto {
  @IsString()
  @IsOptional()
  code?: string;

  @IsString()
  @IsNotEmpty()
  name: string;

  @IsString()
  @IsOptional()
  description?: string;

  @IsString()
  @IsOptional()
  account_type?: string;

  @IsBoolean()
  @IsOptional()
  is_group?: boolean = true;

  @IsString()
  @IsOptional()
  currency?: string;

  @IsNumber()
  @IsOptional()
  parent_id?: number | null;
}