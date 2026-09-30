// src/modules/accounting/payables/dto/exoneration/create-exoneration-payment.dto.ts
import {
  IsArray,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class ExonerationPaymentLineDto {
  @IsInt()
  @IsPositive()
  account_id: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  debit?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  credit?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  line_narration?: string;
}

export class CreateExonerationPaymentDto {
  @IsInt()
  @IsPositive()
  exoneration_id: number;

  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  payment_mode: string;

  @IsInt()
  @IsPositive()
  ledger_account_id: number;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  reference_no?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  narration?: string;

  @IsOptional()
  @IsInt()
  @IsPositive()
  fiscal_period_id?: number;

  @IsOptional()
  @IsInt()
  created_by?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExonerationPaymentLineDto)
  lines?: ExonerationPaymentLineDto[];
}
