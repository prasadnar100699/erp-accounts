// src/modules/accounting/voucher/dto/create-contra-voucher.dto.ts
import { IsNotEmpty, IsArray, IsOptional, IsString, IsNumber, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';

class ContraLineDto {
  @IsNotEmpty()
  @IsNumber()
  account_id: number;

  @IsOptional()
  @IsNumber()
  debit?: number;

  @IsOptional()
  @IsNumber()
  credit?: number;

  @IsOptional()
  @IsString()
  line_narration?: string;
}

export class CreateContraVoucherDto {
  @IsNotEmpty()
  @IsString()
  date: string; // YYYY-MM-DD

  @IsNotEmpty()
  @IsNumber()
  fiscal_period_id: number;

  @IsOptional()
  @IsString()
  narration?: string;

  @IsNotEmpty()
  @IsArray()
  @ValidateNested({ each: true }) // Fixed: Removed 'honesty: true' completely
  @Type(() => ContraLineDto)
  lines: ContraLineDto[];
}