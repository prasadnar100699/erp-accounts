// src/modules/accounting/ar/dto/manual-adjustment.dto.ts
import { IsNotEmpty, IsNumber, IsInt, IsEnum, IsOptional, IsString } from 'class-validator';

export enum AdjustmentFromType {
  ADVANCE = 'ADVANCE',
  ON_ACCOUNT = 'ON_ACCOUNT',
}

export class ManualAdjustmentDto {
  @IsNotEmpty()
  @IsInt()
  client_id: number;

  @IsNotEmpty()
  @IsInt()
  invoice_state_id: number;

  @IsNotEmpty()
  @IsNumber()
  amount: number;

  @IsNotEmpty()
  @IsEnum(AdjustmentFromType)
  from_type: AdjustmentFromType;

  @IsOptional()
  @IsInt()
  source_receipt_id?: number;

  @IsOptional()
  @IsString()
  remarks?: string;

  @IsOptional()
  @IsString()
  company_key?: string;

  @IsOptional()
  @IsString()
  created_by?: string; 

  @IsOptional()
  @IsString()
  auth_token?: string;
}
