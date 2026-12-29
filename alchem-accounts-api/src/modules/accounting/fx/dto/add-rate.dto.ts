// src/modules/accounting/fx/dto/add-rate.dto.ts
import {
  IsInt,
  IsOptional,
  IsPositive,
  IsString,
  IsNumber,
  IsIn,
  IsDateString,
  MaxLength,
} from 'class-validator';

const RATE_TYPES = ['INVOICE', 'PAYMENT', 'REVALUATION'] as const;

export class AddRateDto {
  @IsOptional()
  @IsInt()
  @IsPositive()
  invoice_id?: number;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsNumber()
  @IsPositive()
  rate: number;

  @IsOptional()
  @IsIn(RATE_TYPES)
  rate_type?: (typeof RATE_TYPES)[number] = 'INVOICE';

  @IsOptional()
  @IsDateString()
  payment_date?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;

  @IsOptional()
  @IsInt()
  company_key?: number;

  @IsOptional()
  @IsInt()
  changed_by?: number;
}
