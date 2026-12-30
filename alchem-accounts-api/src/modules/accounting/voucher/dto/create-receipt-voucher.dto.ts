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
  @IsNotEmpty()
  date: string;

  @IsNumber()
  @IsNotEmpty()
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

  /** Source cashier receipt; used to atomically link the posted voucher. */
  @IsOptional()
  @IsNumber()
  other_cash_received_id?: number;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ReceiptLineDto)
  lines: ReceiptLineDto[];

  // Allow anything else (company_key, etc.)
  [key: string]: any;
}