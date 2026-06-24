// src/modules/accounting/voucher/dto/create-receipt-voucher.dto.ts
import { IsNotEmpty, IsDateString, IsArray, ValidateNested, IsOptional, IsNumber, IsString } from 'class-validator';
import { Type } from 'class-transformer';

class ReceiptLineDto {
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

export class CreateReceiptVoucherDto {
  @IsDateString()
  @IsNotEmpty({ message: 'Date is required' })
  date: string;

  @IsNumber()
  @IsNotEmpty({ message: 'Fiscal period is required' })
  fiscal_period_id: number;

  @IsOptional()
  mode?: string;

  @IsOptional()
  instrument_no?: string;

  @IsOptional()
  @IsDateString()
  instrument_date?: string;

  @IsOptional()
  @IsString()
  narration?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiptLineDto)
  lines: ReceiptLineDto[];

  // ✅ Completely bypass company_key validation
  company_key?: any;

  // Allow any extra fields
  [key: string]: any;
}