// src/modules/accounting/voucher/dto/create-payment-voucher.dto.ts
import { IsNotEmpty, IsDateString, IsArray, ValidateNested, IsOptional, IsNumber, IsString } from 'class-validator';
import { Type } from 'class-transformer';

class PaymentLineDto {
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

export class CreatePaymentVoucherDto {
  @IsDateString()
  @IsNotEmpty()
  date: string;

  @IsNumber()
  @IsNotEmpty()
  fiscal_period_id: number;

  @IsOptional()
  company_key?: string | number;

  @IsOptional()
  @IsString()
  narration?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PaymentLineDto)
  lines: PaymentLineDto[];

  [key: string]: any;
}